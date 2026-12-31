use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Path as AxumPath, State as AxumState};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;
use futures_util::StreamExt;
use qrcode::render::svg;
use qrcode::QrCode;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use tokio::net::{TcpListener, UdpSocket};
use tokio::sync::oneshot;
use tokio_util::io::ReaderStream;
use uuid::Uuid;

const LOCALSEND_MULTICAST_IP: Ipv4Addr = Ipv4Addr::new(224, 0, 0, 167);
const LOCALSEND_DEFAULT_PORT: u16 = 53317;
const DISCOVERY_TIMEOUT_MS: u64 = 1500;
const QR_SERVER_TTL_SECS: u64 = 600; // 10 minutes auto-shutdown

#[derive(Default)]
pub struct DropZoneState {
    shutdown_tx: Mutex<Option<oneshot::Sender<()>>>,
}

impl DropZoneState {
    pub fn replace_shutdown(&self, tx: oneshot::Sender<()>) {
        if let Ok(mut guard) = self.shutdown_tx.lock() {
            if let Some(prev) = guard.take() {
                let _ = prev.send(());
            }
            *guard = Some(tx);
        }
    }

    pub fn stop(&self) {
        if let Ok(mut guard) = self.shutdown_tx.lock() {
            if let Some(prev) = guard.take() {
                let _ = prev.send(());
            }
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub alias: String,
    pub ip: String,
    pub port: u16,
    pub device_model: String,
    pub protocol: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SharedFileMeta {
    pub id: String,
    pub file_name: String,
    pub size: u64,
    pub file_type: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(tag = "mode", rename_all = "lowercase")]
pub enum TransferMode {
    Link {
        #[serde(rename = "deviceName")]
        device_name: String,
        files: Vec<SharedFileMeta>,
    },
    LocalSend {
        #[serde(rename = "deviceName")]
        device_name: String,
        files: Vec<SharedFileMeta>,
    },
    Qr {
        url: String,
        #[serde(rename = "qrSvg")]
        qr_svg: String,
        files: Vec<SharedFileMeta>,
    },
    #[serde(rename = "qr-direct")]
    QrDirect {
        url: String,
        #[serde(rename = "qrSvg")]
        qr_svg: String,
        preview: String,
    },
    #[serde(rename = "qr-text")]
    QrText {
        url: String,
        #[serde(rename = "qrSvg")]
        qr_svg: String,
        preview: String,
    },
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DropZoneProgress {
    file_name: String,
    percent: u8,
    status: &'static str,    // "sending" | "receiving" | "done" | "error"
    direction: &'static str, // "send" | "receive"
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct QrTransferStatus {
    status: &'static str, // "connected" | "downloading" | "downloaded" | "copied"
    file_name: String,
    percent: u8,
    completed_files: usize,
    total_files: usize,
}

#[derive(Deserialize)]
struct LocalSendAnnouncement {
    alias: Option<String>,
    #[serde(rename = "deviceModel")]
    device_model: Option<String>,
    port: Option<u16>,
    protocol: Option<String>,
    fingerprint: Option<String>,
}

#[derive(Deserialize)]
struct PrepareUploadResponse {
    #[serde(rename = "sessionId")]
    session_id: String,
    files: HashMap<String, String>,
}

#[derive(Clone)]
struct LocalFileEntry {
    meta: SharedFileMeta,
    path: PathBuf,
}

#[derive(Clone)]
struct QrServerContext {
    app: AppHandle,
    token: String,
    files: Arc<Vec<LocalFileEntry>>,
    text_snippet: Option<Arc<String>>,
    completed_indices: Arc<Mutex<std::collections::HashSet<usize>>>,
}

fn emit_qr_status(
    app: &AppHandle,
    status: &'static str,
    file_name: &str,
    percent: u8,
    completed_files: usize,
    total_files: usize,
) {
    let _ = app.emit(
        "dropzone-qr-status",
        QrTransferStatus {
            status,
            file_name: file_name.to_string(),
            percent: percent.min(100),
            completed_files,
            total_files,
        },
    );
}

fn build_localsend_client(
    connect_timeout: Duration,
    read_timeout: Duration,
) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .connect_timeout(connect_timeout)
        .timeout(read_timeout)
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))
}

fn format_bytes(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.2} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.0} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

fn escape_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

fn sanitize_header_filename(name: &str) -> String {
    name.chars()
        .map(|c| {
            if c == '"' || c == '\r' || c == '\n' || c == '\\' {
                '_'
            } else {
                c
            }
        })
        .collect()
}

fn percent_encode_rfc5987(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", byte));
            }
        }
    }
    out
}

fn collect_valid_files(paths: Vec<String>) -> Result<Vec<LocalFileEntry>, String> {
    let mut entries = Vec::new();
    for raw in paths {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let path = PathBuf::from(trimmed);
        let Ok(meta) = std::fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file")
            .to_string();
        let mime = mime_guess::from_path(&path)
            .first_or_octet_stream()
            .essence_str()
            .to_string();
        entries.push(LocalFileEntry {
            meta: SharedFileMeta {
                id: Uuid::new_v4().to_string(),
                file_name,
                size: meta.len(),
                file_type: mime,
            },
            path,
        });
    }

    if entries.is_empty() {
        return Err("No valid files found to send (folders are not supported yet).".to_string());
    }
    Ok(entries)
}

fn emit_progress(
    app: &AppHandle,
    file_name: &str,
    percent: u8,
    status: &'static str,
    direction: &'static str,
) {
    let _ = app.emit(
        "dropzone-progress",
        DropZoneProgress {
            file_name: file_name.to_string(),
            percent: percent.min(100),
            status,
            direction,
        },
    );
}

fn get_lan_ipv4() -> Result<IpAddr, String> {
    if let Ok(ip) = local_ip_address::local_ip() {
        if let IpAddr::V4(v4) = ip {
            if !v4.is_loopback() && !v4.is_link_local() {
                return Ok(IpAddr::V4(v4));
            }
        }
    }
    if let Ok(ifaces) = local_ip_address::list_afinet_netifas() {
        for (_, ip) in ifaces {
            if let IpAddr::V4(v4) = ip {
                if !v4.is_loopback() && !v4.is_link_local() {
                    return Ok(IpAddr::V4(v4));
                }
            }
        }
    }
    Err("Could not determine local LAN IPv4 address.".to_string())
}

fn generate_qr_svg(url: &str) -> Result<String, String> {
    let code = QrCode::new(url.as_bytes()).map_err(|e| format!("QR generation failed: {e}"))?;
    let image = code
        .render::<svg::Color<'_>>()
        .min_dimensions(200, 200)
        .quiet_zone(true)
        .dark_color(svg::Color("#0f172a"))
        .light_color(svg::Color("#ffffff"))
        .build();
    Ok(image)
}

async fn probe_localsend_info(ip: &str, port: u16, fingerprint: &str) -> Option<DeviceInfo> {
    let client =
        build_localsend_client(Duration::from_millis(900), Duration::from_millis(1200)).ok()?;
    for protocol in ["https", "http"] {
        let url =
            format!("{protocol}://{ip}:{port}/api/localsend/v2/info?fingerprint={fingerprint}");
        if let Ok(resp) = client.get(&url).send().await {
            if resp.status().is_success() {
                if let Ok(info) = resp.json::<LocalSendAnnouncement>().await {
                    let alias = info
                        .alias
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| ip.to_string());
                    let model = info
                        .device_model
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| "Phone".to_string());
                    return Some(DeviceInfo {
                        alias,
                        ip: ip.to_string(),
                        port,
                        device_model: model,
                        protocol: protocol.to_string(),
                    });
                }
            }
        }
    }
    None
}

async fn discover_devices_internal(preferred_ip: Option<&str>) -> Result<Vec<DeviceInfo>, String> {
    let my_fingerprint = Uuid::new_v4().to_string();
    let local_ip = get_lan_ipv4().ok().map(|ip| ip.to_string());

    let mut devices: HashMap<String, DeviceInfo> = HashMap::new();

    // Fast HTTP/HTTPS probe for manually saved phone IP (works even when multicast is blocked).
    if let Some(ip_raw) = preferred_ip {
        let ip = ip_raw.trim();
        if !ip.is_empty() {
            if let Some(dev) =
                probe_localsend_info(ip, LOCALSEND_DEFAULT_PORT, &my_fingerprint).await
            {
                devices.insert(dev.ip.clone(), dev);
            }
        }
    }

    // UDP multicast discovery (LocalSend v2 protocol on 224.0.0.167:53317).
    let bind_addr = SocketAddr::from((Ipv4Addr::UNSPECIFIED, 0));
    if let Ok(socket) = UdpSocket::bind(bind_addr).await {
        let _ = socket.set_broadcast(true);
        let _ = socket.join_multicast_v4(LOCALSEND_MULTICAST_IP, Ipv4Addr::UNSPECIFIED);

        let payload = serde_json::json!({
            "alias": "Auralis PC",
            "version": "2.1",
            "deviceModel": "Windows",
            "deviceType": "desktop",
            "fingerprint": my_fingerprint,
            "port": LOCALSEND_DEFAULT_PORT,
            "protocol": "https",
            "download": false,
            "announce": true
        });
        let bytes = payload.to_string().into_bytes();
        let target = SocketAddr::from((LOCALSEND_MULTICAST_IP, LOCALSEND_DEFAULT_PORT));
        let _ = socket.send_to(&bytes, target).await;

        let deadline = tokio::time::Instant::now() + Duration::from_millis(DISCOVERY_TIMEOUT_MS);
        let mut buf = vec![0u8; 4096];

        loop {
            let now = tokio::time::Instant::now();
            if now >= deadline {
                break;
            }
            let remaining = deadline - now;
            match tokio::time::timeout(remaining, socket.recv_from(&mut buf)).await {
                Ok(Ok((len, addr))) => {
                    let sender_ip = addr.ip().to_string();
                    if local_ip.as_deref() == Some(sender_ip.as_str()) {
                        continue;
                    }
                    let Ok(msg) = serde_json::from_slice::<LocalSendAnnouncement>(&buf[..len])
                    else {
                        continue;
                    };
                    if msg.fingerprint.as_deref() == Some(my_fingerprint.as_str()) {
                        continue;
                    }
                    let port = msg.port.unwrap_or(LOCALSEND_DEFAULT_PORT);
                    let protocol = msg
                        .protocol
                        .filter(|p| p == "http" || p == "https")
                        .unwrap_or_else(|| "https".to_string());
                    let alias = msg
                        .alias
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| sender_ip.clone());
                    let device_model = msg
                        .device_model
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| "Device".to_string());

                    devices.entry(sender_ip.clone()).or_insert(DeviceInfo {
                        alias,
                        ip: sender_ip,
                        port,
                        device_model,
                        protocol,
                    });
                }
                Ok(Err(_)) => break,
                Err(_) => break,
            }
        }
    }

    let mut list: Vec<DeviceInfo> = devices.into_values().collect();
    list.sort_by(|a, b| a.alias.to_lowercase().cmp(&b.alias.to_lowercase()));
    Ok(list)
}

#[tauri::command]
pub async fn discover_localsend_devices(
    preferred_ip: Option<String>,
) -> Result<Vec<DeviceInfo>, String> {
    discover_devices_internal(preferred_ip.as_deref()).await
}

async fn try_send_via_localsend(
    app: &AppHandle,
    device: &DeviceInfo,
    entries: &[LocalFileEntry],
) -> Result<String, String> {
    // Short connect timeout (~2s) so unreachable receivers fall back to QR quickly;
    // longer read timeout so the user has time to tap "Accept" on their phone.
    let prepare_client =
        build_localsend_client(Duration::from_millis(2000), Duration::from_secs(30))?;
    let upload_client =
        build_localsend_client(Duration::from_millis(2500), Duration::from_secs(300))?;

    let mut files_map = serde_json::Map::new();
    for entry in entries {
        files_map.insert(
            entry.meta.id.clone(),
            serde_json::json!({
                "id": entry.meta.id,
                "fileName": entry.meta.file_name,
                "size": entry.meta.size,
                "fileType": entry.meta.file_type
            }),
        );
    }

    let fingerprint = Uuid::new_v4().to_string();
    let prepare_body = serde_json::json!({
        "info": {
            "alias": "Auralis PC",
            "version": "2.1",
            "deviceModel": "Windows",
            "deviceType": "desktop",
            "fingerprint": fingerprint,
            "port": LOCALSEND_DEFAULT_PORT,
            "protocol": "https",
            "download": false
        },
        "files": files_map
    });

    let prepare_url = format!(
        "{}://{}:{}/api/localsend/v2/prepare-upload",
        device.protocol, device.ip, device.port
    );

    let resp = prepare_client
        .post(&prepare_url)
        .json(&prepare_body)
        .send()
        .await
        .map_err(|e| format!("Could not reach LocalSend receiver: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Receiver declined or returned HTTP {}.",
            resp.status().as_u16()
        ));
    }

    let prepared: PrepareUploadResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid prepare-upload response: {e}"))?;

    for entry in entries {
        let Some(token) = prepared.files.get(&entry.meta.id) else {
            continue;
        };
        let file_name = entry.meta.file_name.clone();
        let total_size = entry.meta.size;

        emit_progress(app, &file_name, 0, "sending", "send");

        let file = tokio::fs::File::open(&entry.path).await.map_err(|e| {
            emit_progress(app, &file_name, 0, "error", "send");
            format!("Failed to read {file_name}: {e}")
        })?;

        let app_clone = app.clone();
        let progress_name = file_name.clone();
        let mut sent_bytes: u64 = 0;
        let mut last_pct: u8 = 0;

        let stream = ReaderStream::with_capacity(file, 64 * 1024).map(move |chunk| {
            if let Ok(ref bytes) = chunk {
                sent_bytes = sent_bytes.saturating_add(bytes.len() as u64);
                let pct = if total_size > 0 {
                    ((sent_bytes as f64 / total_size as f64) * 100.0).min(99.0) as u8
                } else {
                    99
                };
                if pct >= last_pct.saturating_add(2) || sent_bytes >= total_size {
                    last_pct = pct;
                    emit_progress(&app_clone, &progress_name, pct, "sending", "send");
                }
            }
            chunk
        });

        let upload_url = format!(
            "{}://{}:{}/api/localsend/v2/upload?sessionId={}&fileId={}&token={}",
            device.protocol,
            device.ip,
            device.port,
            percent_encode_rfc5987(&prepared.session_id),
            percent_encode_rfc5987(&entry.meta.id),
            percent_encode_rfc5987(token)
        );

        let upload_resp = upload_client
            .post(&upload_url)
            .header(reqwest::header::CONTENT_TYPE, "application/octet-stream")
            .header(reqwest::header::CONTENT_LENGTH, total_size.to_string())
            .body(reqwest::Body::wrap_stream(stream))
            .send()
            .await
            .map_err(|e| {
                emit_progress(app, &file_name, last_pct, "error", "send");
                format!("Upload failed for {file_name}: {e}")
            })?;

        if !upload_resp.status().is_success() {
            emit_progress(app, &file_name, last_pct, "error", "send");
            return Err(format!(
                "Upload rejected for {file_name} (HTTP {}).",
                upload_resp.status().as_u16()
            ));
        }

        emit_progress(app, &file_name, 100, "done", "send");
    }

    Ok(device.alias.clone())
}

async fn stream_file_response(
    ctx: &QrServerContext,
    file_index: usize,
    entry: &LocalFileEntry,
) -> Response {
    let Ok(file) = tokio::fs::File::open(&entry.path).await else {
        return (StatusCode::NOT_FOUND, "File no longer available").into_response();
    };
    let size = file
        .metadata()
        .await
        .map(|m| m.len())
        .unwrap_or(entry.meta.size);

    let total_files = ctx.files.len().max(1);
    let file_name = entry.meta.file_name.clone();
    let app_clone = ctx.app.clone();
    let completed_set = ctx.completed_indices.clone();
    let mut sent_bytes: u64 = 0;
    let mut last_pct: u8 = 0;
    let mut finished_emitted = false;

    let initial_done = completed_set.lock().map(|s| s.len()).unwrap_or(0);
    emit_qr_status(
        &app_clone,
        "downloading",
        &file_name,
        0,
        initial_done,
        total_files,
    );

    let stream = ReaderStream::with_capacity(file, 64 * 1024).map(move |chunk| {
        if let Ok(ref bytes) = chunk {
            sent_bytes = sent_bytes.saturating_add(bytes.len() as u64);
            let pct = if size > 0 {
                ((sent_bytes as f64 / size as f64) * 100.0).min(100.0) as u8
            } else {
                100
            };

            if sent_bytes >= size && !finished_emitted {
                finished_emitted = true;
                let completed_count = if let Ok(mut set) = completed_set.lock() {
                    set.insert(file_index);
                    set.len()
                } else {
                    1
                };
                emit_qr_status(
                    &app_clone,
                    "downloaded",
                    &file_name,
                    100,
                    completed_count,
                    total_files,
                );
            } else if pct >= last_pct.saturating_add(5) && pct < 100 {
                last_pct = pct;
                let done_now = completed_set.lock().map(|s| s.len()).unwrap_or(0);
                emit_qr_status(
                    &app_clone,
                    "downloading",
                    &file_name,
                    pct,
                    done_now,
                    total_files,
                );
            }
        }
        chunk
    });
    let body = Body::from_stream(stream);

    let safe_ascii = sanitize_header_filename(&entry.meta.file_name);
    let encoded_utf8 = percent_encode_rfc5987(&entry.meta.file_name);
    let disposition =
        format!("attachment; filename=\"{safe_ascii}\"; filename*=UTF-8''{encoded_utf8}");

    let mut resp = Response::new(body);
    *resp.status_mut() = StatusCode::OK;
    let headers = resp.headers_mut();
    if let Ok(ct) = HeaderValue::from_str(&entry.meta.file_type) {
        headers.insert(header::CONTENT_TYPE, ct);
    }
    if let Ok(cl) = HeaderValue::from_str(&size.to_string()) {
        headers.insert(header::CONTENT_LENGTH, cl);
    }
    if let Ok(cd) = HeaderValue::from_str(&disposition) {
        headers.insert(header::CONTENT_DISPOSITION, cd);
    }
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, no-cache, must-revalidate"),
    );
    resp
}

async fn handle_qr_root(
    AxumState(ctx): AxumState<QrServerContext>,
    AxumPath(token): AxumPath<String>,
) -> Response {
    if token != ctx.token {
        return (StatusCode::NOT_FOUND, "Link expired or invalid").into_response();
    }

    if ctx.files.len() == 1 {
        return stream_file_response(&ctx, 0, &ctx.files[0]).await;
    }

    let done_now = ctx.completed_indices.lock().map(|s| s.len()).unwrap_or(0);
    emit_qr_status(
        &ctx.app,
        "connected",
        &format!("{} files", ctx.files.len()),
        0,
        done_now,
        ctx.files.len(),
    );

    let mut rows = String::new();
    for (idx, entry) in ctx.files.iter().enumerate() {
        let name = escape_html(&entry.meta.file_name);
        let size = escape_html(&format_bytes(entry.meta.size));
        rows.push_str(&format!(
            r#"<a class="file-card" href="/download/{}/{idx}" download>
  <div class="file-meta">
    <span class="file-name">{name}</span>
    <span class="file-size">{size}</span>
  </div>
  <span class="file-btn">Download</span>
</a>"#,
            ctx.token
        ));
    }

    let count = ctx.files.len();
    let html = format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Auralis Drop Zone ({count} files)</title>
<style>
  :root {{ color-scheme: light dark; }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    padding: 24px 18px 40px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #0f1419;
    color: #f1f5f9;
    min-height: 100vh;
  }}
  .wrap {{ max-width: 480px; margin: 0 auto; }}
  .brand {{
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(122, 216, 150, 0.16);
    color: #7ad896;
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 14px;
  }}
  h1 {{ margin: 0 0 6px; font-size: 22px; letter-spacing: -0.02em; }}
  p {{ margin: 0 0 20px; font-size: 14px; color: #94a3b8; }}
  .list {{ display: flex; flex-direction: column; gap: 10px; }}
  .file-card {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 18px;
    text-decoration: none;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: inherit;
  }}
  .file-card:active {{ transform: scale(0.99); }}
  .file-meta {{ min-width: 0; display: flex; flex-direction: column; gap: 2px; }}
  .file-name {{
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }}
  .file-size {{ font-size: 12px; color: #94a3b8; }}
  .file-btn {{
    flex-shrink: 0;
    padding: 7px 14px;
    border-radius: 999px;
    background: #7ad896;
    color: #072711;
    font-size: 12.5px;
    font-weight: 700;
  }}
</style>
</head>
<body>
  <div class="wrap">
    <div class="brand">Auralis Drop Zone</div>
    <h1>{count} files ready</h1>
    <p>Tap any file below to download over local Wi-Fi.</p>
    <div class="list">{rows}</div>
  </div>
</body>
</html>"#
    );

    Html(html).into_response()
}

async fn handle_qr_item(
    AxumState(ctx): AxumState<QrServerContext>,
    AxumPath((token, index)): AxumPath<(String, usize)>,
) -> Response {
    if token != ctx.token {
        return (StatusCode::NOT_FOUND, "Link expired or invalid").into_response();
    }
    let Some(entry) = ctx.files.get(index) else {
        return (StatusCode::NOT_FOUND, "File not found").into_response();
    };
    stream_file_response(&ctx, index, entry).await
}

async fn start_qr_fallback_server(
    app: &AppHandle,
    state: &DropZoneState,
    entries: Vec<LocalFileEntry>,
) -> Result<TransferMode, String> {
    let lan_ip = get_lan_ipv4()?;
    let listener = TcpListener::bind("0.0.0.0:0")
        .await
        .map_err(|e| format!("Failed to start temporary download server: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed reading server port: {e}"))?
        .port();

    let token = Uuid::new_v4().to_string();
    let files_meta: Vec<SharedFileMeta> = entries.iter().map(|e| e.meta.clone()).collect();
    let ctx = QrServerContext {
        app: app.clone(),
        token: token.clone(),
        files: Arc::new(entries),
        text_snippet: None,
        completed_indices: Arc::new(Mutex::new(std::collections::HashSet::new())),
    };

    let router = Router::new()
        .route("/download/{token}", get(handle_qr_root))
        .route("/download/{token}/{index}", get(handle_qr_item))
        .with_state(ctx);

    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    state.replace_shutdown(shutdown_tx);

    tokio::spawn(async move {
        let server = axum::serve(listener, router).with_graceful_shutdown(async move {
            tokio::select! {
                _ = shutdown_rx => {}
                _ = tokio::time::sleep(Duration::from_secs(QR_SERVER_TTL_SECS)) => {}
            }
        });
        let _ = server.await;
    });

    let url = format!("http://{lan_ip}:{port}/download/{token}");
    let qr_svg = generate_qr_svg(&url)?;

    Ok(TransferMode::Qr {
        url,
        qr_svg,
        files: files_meta,
    })
}

#[tauri::command]
pub async fn send_files_to_phone(
    app: AppHandle,
    state: State<'_, DropZoneState>,
    link_state: State<'_, crate::link_server::LinkServerState>,
    paths: Vec<String>,
    target_ip: Option<String>,
    target_port: Option<u16>,
    force_qr: Option<bool>,
) -> Result<TransferMode, String> {
    let entries = collect_valid_files(paths)?;
    let files_meta: Vec<SharedFileMeta> = entries.iter().map(|e| e.meta.clone()).collect();

    if force_qr.unwrap_or(false) {
        return start_qr_fallback_server(&app, &state, entries).await;
    }

    // 0. Priority path: live paired Auralis Link WebSocket companion app.
    if link_state.is_connected() {
        let mut pushed_any = false;
        for entry in &entries {
            if link_state
                .push_file_to_phone(
                    &entry.meta.id,
                    &entry.meta.file_name,
                    entry.meta.size,
                    entry.path.clone(),
                )
                .is_ok()
            {
                pushed_any = true;
                emit_progress(&app, &entry.meta.file_name, 10, "sending", "send");
            }
        }
        if pushed_any {
            state.stop();
            return Ok(TransferMode::Link {
                device_name: "Auralis Link".to_string(),
                files: files_meta,
            });
        }
    }

    let port = target_port.unwrap_or(LOCALSEND_DEFAULT_PORT);
    let cleaned_ip = target_ip
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    // 1. Primary path: LocalSend Protocol v2.
    let candidate_device: Option<DeviceInfo> = if let Some(ref ip) = cleaned_ip {
        let fp = Uuid::new_v4().to_string();
        if let Some(info) = probe_localsend_info(ip, port, &fp).await {
            Some(info)
        } else {
            Some(DeviceInfo {
                alias: ip.clone(),
                ip: ip.clone(),
                port,
                device_model: "Phone".to_string(),
                protocol: "https".to_string(),
            })
        }
    } else {
        discover_devices_internal(None)
            .await
            .ok()
            .and_then(|list| list.into_iter().next())
    };

    if let Some(device) = candidate_device {
        if let Ok(device_name) = try_send_via_localsend(&app, &device, &entries).await {
            // Stop any previously lingering QR server on direct LAN success.
            state.stop();
            return Ok(TransferMode::LocalSend {
                device_name,
                files: files_meta,
            });
        }
    }

    // 2. Fallback path: temporary local HTTP server + QR code.
    start_qr_fallback_server(&app, &state, entries).await
}

pub(crate) fn is_http_url(text: &str) -> bool {
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.chars().any(char::is_whitespace) {
        return false;
    }
    let lower = trimmed.to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://")
}

fn truncate_preview(text: &str, max_chars: usize) -> String {
    let single_line = text
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let mut chars = single_line.chars();
    let collected: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{collected}…")
    } else {
        collected
    }
}

async fn handle_qr_text(
    AxumState(ctx): AxumState<QrServerContext>,
    AxumPath(token): AxumPath<String>,
) -> Response {
    if token != ctx.token {
        return (StatusCode::NOT_FOUND, "Link expired or invalid").into_response();
    }
    let Some(snippet) = ctx.text_snippet.as_ref() else {
        return (StatusCode::NOT_FOUND, "Text not found").into_response();
    };

    emit_qr_status(&ctx.app, "connected", "Text snippet", 0, 0, 1);

    let escaped = escape_html(snippet);
    let token_for_js = ctx.token.clone();
    let html = format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Auralis Text Drop</title>
<style>
  :root {{ color-scheme: light dark; }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    padding: 24px 18px 40px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #0f1419;
    color: #f1f5f9;
    min-height: 100vh;
  }}
  .wrap {{ max-width: 500px; margin: 0 auto; }}
  .brand {{
    display: inline-flex;
    align-items: center;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(122, 216, 150, 0.16);
    color: #7ad896;
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 14px;
  }}
  h1 {{ margin: 0 0 14px; font-size: 22px; letter-spacing: -0.02em; }}
  .card {{
    padding: 16px;
    border-radius: 18px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 15px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    margin-bottom: 16px;
  }}
  .copy-btn {{
    width: 100%;
    height: 48px;
    border: none;
    border-radius: 999px;
    background: #7ad896;
    color: #072711;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
  }}
  .copy-btn:active {{ transform: scale(0.985); }}
</style>
</head>
<body>
  <div class="wrap">
    <div class="brand">Auralis Drop Zone</div>
    <h1>Text snippet</h1>
    <div class="card" id="snippet">{escaped}</div>
    <button class="copy-btn" id="copyBtn" type="button">Copy Text</button>
  </div>
  <script>
    const btn = document.getElementById('copyBtn');
    const text = document.getElementById('snippet').innerText;
    async function copySnippet() {{
      try {{
        if (navigator.clipboard && window.isSecureContext) {{
          await navigator.clipboard.writeText(text);
        }} else {{
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }}
        btn.textContent = 'Copied!';
        fetch('/text/{token_for_js}/copied', {{ method: 'POST' }}).catch(() => {{}});
        setTimeout(() => btn.textContent = 'Copy Text', 2000);
      }} catch (e) {{
        btn.textContent = 'Select text above to copy';
      }}
    }}
    btn.addEventListener('click', copySnippet);
  </script>
</body>
</html>"#
    );

    Html(html).into_response()
}

async fn handle_qr_text_copied(
    AxumState(ctx): AxumState<QrServerContext>,
    AxumPath(token): AxumPath<String>,
) -> StatusCode {
    if token != ctx.token {
        return StatusCode::NOT_FOUND;
    }
    emit_qr_status(&ctx.app, "copied", "Text snippet", 100, 1, 1);
    StatusCode::NO_CONTENT
}

async fn start_qr_text_server(
    app: &AppHandle,
    state: &DropZoneState,
    content: String,
    preview: String,
) -> Result<TransferMode, String> {
    let lan_ip = match get_lan_ipv4() {
        Ok(ip) => ip,
        Err(_) if content.len() < 1024 => {
            // Short snippet offline fallback: encode the raw text directly in the QR code.
            let qr_svg = generate_qr_svg(&content)?;
            return Ok(TransferMode::QrText {
                url: content,
                qr_svg,
                preview,
            });
        }
        Err(e) => return Err(e),
    };

    let listener = TcpListener::bind("0.0.0.0:0")
        .await
        .map_err(|e| format!("Failed to start temporary text server: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed reading server port: {e}"))?
        .port();

    let token = Uuid::new_v4().to_string();
    let ctx = QrServerContext {
        app: app.clone(),
        token: token.clone(),
        files: Arc::new(Vec::new()),
        text_snippet: Some(Arc::new(content)),
        completed_indices: Arc::new(Mutex::new(std::collections::HashSet::new())),
    };

    let router = Router::new()
        .route("/text/{token}", get(handle_qr_text))
        .route("/text/{token}/copied", post(handle_qr_text_copied))
        .with_state(ctx);

    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    state.replace_shutdown(shutdown_tx);

    tokio::spawn(async move {
        let server = axum::serve(listener, router).with_graceful_shutdown(async move {
            tokio::select! {
                _ = shutdown_rx => {}
                _ = tokio::time::sleep(Duration::from_secs(QR_SERVER_TTL_SECS)) => {}
            }
        });
        let _ = server.await;
    });

    let url = format!("http://{lan_ip}:{port}/text/{token}");
    let qr_svg = generate_qr_svg(&url)?;

    Ok(TransferMode::QrText {
        url,
        qr_svg,
        preview,
    })
}

async fn try_send_text_via_localsend(
    app: &AppHandle,
    device: &DeviceInfo,
    content: &str,
    is_url: bool,
) -> Result<(String, SharedFileMeta), String> {
    let prepare_client =
        build_localsend_client(Duration::from_millis(2000), Duration::from_secs(30))?;
    let upload_client =
        build_localsend_client(Duration::from_millis(2500), Duration::from_secs(30))?;

    let file_id = Uuid::new_v4().to_string();
    let file_name = format!("{}.txt", &file_id[..8]);
    let bytes = content.as_bytes().to_vec();
    let total_size = bytes.len() as u64;

    let mut files_map = serde_json::Map::new();
    files_map.insert(
        file_id.clone(),
        serde_json::json!({
            "id": file_id,
            "fileName": file_name,
            "size": total_size,
            "fileType": "text/plain",
            "preview": content
        }),
    );

    let fingerprint = Uuid::new_v4().to_string();
    let prepare_body = serde_json::json!({
        "info": {
            "alias": "Auralis PC",
            "version": "2.1",
            "deviceModel": "Windows",
            "deviceType": "desktop",
            "fingerprint": fingerprint,
            "port": LOCALSEND_DEFAULT_PORT,
            "protocol": "https",
            "download": false
        },
        "files": files_map
    });

    let prepare_url = format!(
        "{}://{}:{}/api/localsend/v2/prepare-upload",
        device.protocol, device.ip, device.port
    );

    let resp = prepare_client
        .post(&prepare_url)
        .json(&prepare_body)
        .send()
        .await
        .map_err(|e| format!("Could not reach LocalSend receiver: {e}"))?;

    // LocalSend v2 may return 204 if it already displayed/handled the text message preview directly.
    if resp.status() == reqwest::StatusCode::NO_CONTENT {
        emit_progress(
            app,
            if is_url { "Link" } else { "Text snippet" },
            100,
            "done",
            "send",
        );
        return Ok((
            device.alias.clone(),
            SharedFileMeta {
                id: file_id,
                file_name,
                size: total_size,
                file_type: "text/plain".to_string(),
            },
        ));
    }

    if !resp.status().is_success() {
        return Err(format!(
            "Receiver declined or returned HTTP {}.",
            resp.status().as_u16()
        ));
    }

    let prepared: PrepareUploadResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid prepare-upload response: {e}"))?;

    if let Some(token) = prepared.files.get(&file_id) {
        let upload_url = format!(
            "{}://{}:{}/api/localsend/v2/upload?sessionId={}&fileId={}&token={}",
            device.protocol,
            device.ip,
            device.port,
            percent_encode_rfc5987(&prepared.session_id),
            percent_encode_rfc5987(&file_id),
            percent_encode_rfc5987(token)
        );

        let upload_resp = upload_client
            .post(&upload_url)
            .header(reqwest::header::CONTENT_TYPE, "text/plain; charset=utf-8")
            .header(reqwest::header::CONTENT_LENGTH, total_size.to_string())
            .body(bytes)
            .send()
            .await
            .map_err(|e| format!("Text upload failed: {e}"))?;

        if !upload_resp.status().is_success() {
            return Err(format!(
                "Text upload rejected (HTTP {}).",
                upload_resp.status().as_u16()
            ));
        }
    }

    emit_progress(
        app,
        if is_url { "Link" } else { "Text snippet" },
        100,
        "done",
        "send",
    );
    Ok((
        device.alias.clone(),
        SharedFileMeta {
            id: file_id,
            file_name,
            size: total_size,
            file_type: "text/plain".to_string(),
        },
    ))
}

#[tauri::command]
pub async fn send_text_to_phone(
    app: AppHandle,
    state: State<'_, DropZoneState>,
    link_state: State<'_, crate::link_server::LinkServerState>,
    content: String,
    target_ip: Option<String>,
    target_port: Option<u16>,
    force_qr: Option<bool>,
) -> Result<TransferMode, String> {
    let trimmed = content.trim().to_string();
    if trimmed.is_empty() {
        return Err("Clipboard is empty or does not contain text.".to_string());
    }

    let is_url = is_http_url(&trimmed);
    let preview = truncate_preview(&trimmed, 72);

    if !force_qr.unwrap_or(false) {
        // 0. Priority path: live paired Auralis Link WebSocket companion app.
        if link_state.is_connected() {
            let msg_id = Uuid::new_v4().to_string();
            if link_state.push_text_to_phone(&msg_id, &trimmed, is_url).is_ok() {
                state.stop();
                emit_progress(
                    &app,
                    if is_url { "Link" } else { "Text snippet" },
                    50,
                    "sending",
                    "send",
                );
                return Ok(TransferMode::Link {
                    device_name: "Auralis Link".to_string(),
                    files: vec![SharedFileMeta {
                        id: msg_id,
                        file_name: if is_url {
                            "Link".to_string()
                        } else {
                            "Text snippet".to_string()
                        },
                        size: trimmed.len() as u64,
                        file_type: "text/plain".to_string(),
                    }],
                });
            }
        }

        let port = target_port.unwrap_or(LOCALSEND_DEFAULT_PORT);
        let cleaned_ip = target_ip
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let candidate_device: Option<DeviceInfo> = if let Some(ref ip) = cleaned_ip {
            let fp = Uuid::new_v4().to_string();
            if let Some(info) = probe_localsend_info(ip, port, &fp).await {
                Some(info)
            } else {
                Some(DeviceInfo {
                    alias: ip.clone(),
                    ip: ip.clone(),
                    port,
                    device_model: "Phone".to_string(),
                    protocol: "https".to_string(),
                })
            }
        } else {
            discover_devices_internal(None)
                .await
                .ok()
                .and_then(|list| list.into_iter().next())
        };

        if let Some(device) = candidate_device {
            if let Ok((device_name, meta)) =
                try_send_text_via_localsend(&app, &device, &trimmed, is_url).await
            {
                state.stop();
                return Ok(TransferMode::LocalSend {
                    device_name,
                    files: vec![meta],
                });
            }
        }
    }

    // Fallback path: instant QR code.
    if is_url {
        // Zero server needed for URLs — phone camera opens the link directly even on mobile data.
        state.stop();
        let qr_svg = generate_qr_svg(&trimmed)?;
        return Ok(TransferMode::QrDirect {
            url: trimmed,
            qr_svg,
            preview,
        });
    }

    start_qr_text_server(&app, &state, trimmed, preview).await
}

#[tauri::command]
pub async fn check_paired_phone(
    ip: String,
    port: Option<u16>,
) -> Result<Option<DeviceInfo>, String> {
    let trimmed = ip.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let fp = Uuid::new_v4().to_string();
    Ok(probe_localsend_info(trimmed, port.unwrap_or(LOCALSEND_DEFAULT_PORT), &fp).await)
}

#[tauri::command]
pub fn stop_qr_server(state: State<'_, DropZoneState>) -> Result<(), String> {
    state.stop();
    Ok(())
}

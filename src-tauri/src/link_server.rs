use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{DefaultBodyLimit, Multipart, Path as AxumPath, Query, State as AxumState};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::Engine as _;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio::net::TcpListener;
use tokio::sync::mpsc;
use tokio_util::io::ReaderStream;
use uuid::Uuid;

pub const DEFAULT_LINK_PORT: u16 = 53318;
pub const MOBILE_APP_DOWNLOAD_URL: &str = "https://abinandes.vercel.app/";
const PAIRING_OBFUSCATION_KEY: &[u8] = b"AuralisLinkPairingV1!";
const TOKEN_FILE_NAME: &str = "auralis-link-token.txt";

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PairingInfo {
    pub pc_name: String,
    pub host: String,
    pub port: u16,
    pub token: String,
    pub qr_payload: String,
    pub qr_svg: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LinkStatus {
    pub connected: bool,
    pub device_name: String,
    pub host: String,
    pub port: u16,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PhoneLinkStatusPayload {
    connected: bool,
    device_name: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PhoneReceivedFilePayload {
    file_name: String,
    path: String,
    size: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PhoneReceivedTextPayload {
    kind: String, // "url" | "text"
    content: String,
    auto_opened: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DropZoneProgressEvent {
    file_name: String,
    percent: u8,
    status: &'static str,    // "sending" | "receiving" | "done" | "error"
    direction: &'static str, // "send" | "receive"
}

fn emit_link_progress(
    app: &AppHandle,
    file_name: &str,
    percent: u8,
    status: &'static str,
    direction: &'static str,
) {
    let _ = app.emit(
        "dropzone-progress",
        DropZoneProgressEvent {
            file_name: file_name.to_string(),
            percent: percent.min(100),
            status,
            direction,
        },
    );
}

#[derive(Deserialize)]
struct TokenQuery {
    token: Option<String>,
}

#[derive(Deserialize)]
struct IncomingTextBody {
    #[serde(rename = "type")]
    kind: Option<String>,
    content: String,
}

#[derive(Deserialize)]
struct WsClientMessage {
    #[serde(rename = "type")]
    msg_type: Option<String>,
    id: Option<String>,
    status: Option<String>,
    text: Option<String>,
    content: Option<String>,
    action: Option<String>,
    value: Option<i32>,
    code: Option<String>,
    dx: Option<f64>,
    dy: Option<f64>,
    items: Option<serde_json::Value>,
    pct: Option<u8>,
    charging: Option<bool>,
}

#[derive(Clone)]
pub struct LinkServerState {
    inner: Arc<LinkServerInner>,
}

struct LinkServerInner {
    app: Mutex<Option<AppHandle>>,
    pc_name: String,
    port: Mutex<u16>,
    token: Mutex<String>,
    token_file: Mutex<Option<PathBuf>>,
    active_senders: Mutex<HashMap<usize, mpsc::UnboundedSender<String>>>,
    next_conn_id: AtomicUsize,
    shared_files: Mutex<HashMap<String, PathBuf>>,
    pending_acks: Mutex<HashMap<String, String>>,
    receive_dir: Mutex<Option<PathBuf>>,
    auto_open_urls: AtomicBool,
    todos_json: Mutex<Option<serde_json::Value>>,
}

impl LinkServerState {
    pub fn new() -> Self {
        let pc_name = std::env::var("COMPUTERNAME")
            .or_else(|_| std::env::var("HOSTNAME"))
            .unwrap_or_else(|_| "Windows-PC".to_string());

        Self {
            inner: Arc::new(LinkServerInner {
                app: Mutex::new(None),
                pc_name,
                port: Mutex::new(DEFAULT_LINK_PORT),
                token: Mutex::new(Uuid::new_v4().to_string()),
                token_file: Mutex::new(None),
                active_senders: Mutex::new(HashMap::new()),
                next_conn_id: AtomicUsize::new(1),
                shared_files: Mutex::new(HashMap::new()),
                pending_acks: Mutex::new(HashMap::new()),
                receive_dir: Mutex::new(None),
                auto_open_urls: AtomicBool::new(false),
                todos_json: Mutex::new(None),
            }),
        }
    }

    pub fn resolve_receive_dir(&self) -> Result<PathBuf, String> {
        if let Ok(guard) = self.inner.receive_dir.lock() {
            if let Some(ref custom) = *guard {
                std::fs::create_dir_all(custom)
                    .map_err(|e| format!("Failed to create receive folder: {e}"))?;
                return Ok(custom.clone());
            }
        }
        resolve_downloads_auralis_dir()
    }

    pub fn is_connected(&self) -> bool {
        self.inner
            .active_senders
            .lock()
            .map(|m| !m.is_empty())
            .unwrap_or(false)
    }

    pub fn current_token(&self) -> String {
        self.inner
            .token
            .lock()
            .map(|t| t.clone())
            .unwrap_or_default()
    }

    pub fn current_port(&self) -> u16 {
        self.inner
            .port
            .lock()
            .map(|p| *p)
            .unwrap_or(DEFAULT_LINK_PORT)
    }

    pub fn push_file_to_phone(
        &self,
        id: &str,
        file_name: &str,
        size: u64,
        path: PathBuf,
    ) -> Result<(), String> {
        if !self.is_connected() {
            return Err("No Auralis Link phone connected.".to_string());
        }
        if let Ok(mut map) = self.inner.shared_files.lock() {
            map.insert(id.to_string(), path);
        }
        if let Ok(mut acks) = self.inner.pending_acks.lock() {
            acks.insert(id.to_string(), file_name.to_string());
        }
        let msg = serde_json::json!({
            "type": "file",
            "id": id,
            "fileId": id,
            "fileName": file_name,
            "size": size,
        })
        .to_string();
        self.broadcast_ws(&msg)
    }

    pub fn push_text_to_phone(&self, id: &str, content: &str, is_url: bool) -> Result<(), String> {
        if !self.is_connected() {
            return Err("No Auralis Link phone connected.".to_string());
        }
        let label = if is_url { "Link" } else { "Text snippet" };
        if let Ok(mut acks) = self.inner.pending_acks.lock() {
            acks.insert(id.to_string(), label.to_string());
        }
        let msg = serde_json::json!({
            "type": if is_url { "url" } else { "text" },
            "id": id,
            "content": content,
        })
        .to_string();
        self.broadcast_ws(&msg)
    }

    fn broadcast_ws(&self, payload: &str) -> Result<(), String> {
        let mut delivered = false;
        if let Ok(mut senders) = self.inner.active_senders.lock() {
            senders.retain(|_, tx| {
                let ok = tx.send(payload.to_string()).is_ok();
                if ok {
                    delivered = true;
                }
                ok
            });
        }
        if delivered {
            Ok(())
        } else {
            Err("Paired phone disconnected.".to_string())
        }
    }

    fn emit_status(&self) {
        let connected = self.is_connected();
        if let Some(app) = self.inner.app.lock().ok().and_then(|g| g.clone()) {
            let _ = app.emit(
                "phone-link-status",
                PhoneLinkStatusPayload {
                    connected,
                    device_name: "Auralis Link".to_string(),
                },
            );
        }
    }

    fn token_matches(&self, candidate: Option<&str>) -> bool {
        let expected = self.current_token();
        match candidate {
            Some(tok) if !expected.is_empty() => tok.trim() == expected,
            _ => expected.is_empty(),
        }
    }

    pub fn build_pairing_info(&self) -> Result<PairingInfo, String> {
        let host = get_lan_ipv4_string()?;
        let port = self.current_port();
        let token = self.current_token();
        let pc_name = self.inner.pc_name.clone();

        // Obfuscate pairing metadata behind an opaque base64url code so generic
        // camera apps or third-party scanners cannot read raw IP / hostname text.
        let raw_json = serde_json::json!({
            "pcName": pc_name,
            "host": host,
            "port": port,
            "token": token,
        })
        .to_string();

        let encoded = encode_opaque_pairing_code(raw_json.as_bytes());
        let qr_payload = format!("auralis://pair?c={encoded}");
        let qr_svg = generate_pairing_qr_svg(&qr_payload)?;

        Ok(PairingInfo {
            pc_name: String::new(),
            host: String::new(),
            port,
            token,
            qr_payload,
            qr_svg,
        })
    }
}

fn encode_opaque_pairing_code(bytes: &[u8]) -> String {
    let xored: Vec<u8> = bytes
        .iter()
        .enumerate()
        .map(|(i, b)| b ^ PAIRING_OBFUSCATION_KEY[i % PAIRING_OBFUSCATION_KEY.len()])
        .collect();
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(xored)
}

fn get_lan_ipv4_string() -> Result<String, String> {
    if let Ok(ip) = local_ip_address::local_ip() {
        if let std::net::IpAddr::V4(v4) = ip {
            if !v4.is_loopback() && !v4.is_link_local() {
                return Ok(v4.to_string());
            }
        }
    }
    if let Ok(ifaces) = local_ip_address::list_afinet_netifas() {
        for (_, ip) in ifaces {
            if let std::net::IpAddr::V4(v4) = ip {
                if !v4.is_loopback() && !v4.is_link_local() {
                    return Ok(v4.to_string());
                }
            }
        }
    }
    Err("Could not determine local LAN IPv4 address.".to_string())
}

fn generate_pairing_qr_svg(payload: &str) -> Result<String, String> {
    use qrcode::render::svg;
    use qrcode::QrCode;
    let code =
        QrCode::new(payload.as_bytes()).map_err(|e| format!("QR generation failed: {e}"))?;
    Ok(code
        .render::<svg::Color<'_>>()
        .min_dimensions(220, 220)
        .quiet_zone(true)
        .dark_color(svg::Color("#0f172a"))
        .light_color(svg::Color("#ffffff"))
        .build())
}

fn load_or_create_token(app: &AppHandle) -> (String, Option<PathBuf>) {
    let dir = app.path().app_data_dir().ok();
    if let Some(ref d) = dir {
        let _ = std::fs::create_dir_all(d);
        let path = d.join(TOKEN_FILE_NAME);
        if let Ok(existing) = std::fs::read_to_string(&path) {
            let trimmed = existing.trim();
            if !trimmed.is_empty() {
                return (trimmed.to_string(), Some(path));
            }
        }
        let fresh = Uuid::new_v4().simple().to_string();
        let _ = std::fs::write(&path, &fresh);
        return (fresh, Some(path));
    }
    (Uuid::new_v4().simple().to_string(), None)
}

fn resolve_downloads_auralis_dir() -> Result<PathBuf, String> {
    let base = std::env::var("USERPROFILE")
        .map(PathBuf::from)
        .map(|p| p.join("Downloads"))
        .map_err(|_| "Could not locate Downloads folder.".to_string())?;
    let target = base.join("Auralis");
    std::fs::create_dir_all(&target)
        .map_err(|e| format!("Could not create Downloads/Auralis folder: {e}"))?;
    Ok(target)
}

fn sanitize_file_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\r' | '\n' => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        format!("received_{}", Uuid::new_v4().simple())
    } else {
        trimmed.to_string()
    }
}

fn unique_save_path(dir: &std::path::Path, file_name: &str) -> PathBuf {
    let safe = sanitize_file_name(file_name);
    let candidate = dir.join(&safe);
    if !candidate.exists() {
        return candidate;
    }
    let path = PathBuf::from(&safe);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("file");
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|e| format!(".{e}"))
        .unwrap_or_default();

    for i in 1..1000 {
        let next = dir.join(format!("{stem}_{i}{ext}"));
        if !next.exists() {
            return next;
        }
    }
    dir.join(format!("{}_{}", Uuid::new_v4().simple(), safe))
}

fn percent_encode_rfc5987(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => out.push_str(&format!("%{:02X}", byte)),
        }
    }
    out
}

fn open_url_in_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer.exe")
            .arg(url)
            .creation_flags(0x0800_0000)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to open URL: {e}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to open URL: {e}"))
    }
}

async fn handle_ping(
    AxumState(state): AxumState<LinkServerState>,
    Query(query): Query<TokenQuery>,
) -> Response {
    if !state.token_matches(query.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, "Invalid token").into_response();
    }
    Json(serde_json::json!({
        "ok": true,
        "pcName": state.inner.pc_name,
        "port": state.current_port(),
    }))
    .into_response()
}

async fn handle_ws_upgrade(
    AxumState(state): AxumState<LinkServerState>,
    Query(query): Query<TokenQuery>,
    ws: WebSocketUpgrade,
) -> Response {
    if !state.token_matches(query.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, "Invalid token").into_response();
    }
    ws.on_upgrade(move |socket| handle_ws_socket(state, socket))
}

async fn handle_ws_socket(state: LinkServerState, socket: WebSocket) {
    let conn_id = state.inner.next_conn_id.fetch_add(1, Ordering::SeqCst);
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    if let Ok(mut senders) = state.inner.active_senders.lock() {
        senders.insert(conn_id, tx);
    }
    state.emit_status();

    // Immediately send a welcome frame with the real PC name once token is verified.
    let welcome = serde_json::json!({
        "type": "welcome",
        "pcName": state.inner.pc_name,
        "port": state.current_port(),
    })
    .to_string();
    if let Ok(senders) = state.inner.active_senders.lock() {
        if let Some(conn_tx) = senders.get(&conn_id) {
            let _ = conn_tx.send(welcome);
            if let Ok((level, muted)) = crate::get_volume_status_internal() {
                let vol_msg = serde_json::json!({
                    "type": "volume_status",
                    "level": level,
                    "muted": muted,
                })
                .to_string();
                let _ = conn_tx.send(vol_msg);
            }
            if let Ok(todos_guard) = state.inner.todos_json.lock() {
                if let Some(ref items) = *todos_guard {
                    let todos_msg = serde_json::json!({
                        "type": "todos_sync",
                        "items": items,
                    })
                    .to_string();
                    let _ = conn_tx.send(todos_msg);
                }
            }
        }
    }

    let (mut ws_tx, mut ws_rx) = socket.split();

    let writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_tx.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(message)) = ws_rx.next().await {
        match message {
            Message::Text(raw) => {
                if let Ok(parsed) = serde_json::from_str::<WsClientMessage>(&raw) {
                    let msg_type = parsed.msg_type.as_deref().unwrap_or("");
                    match msg_type {
                        "ack" => {
                            let ack_id = parsed.id.unwrap_or_default();
                            let ack_status = parsed.status.unwrap_or_else(|| "done".to_string());
                            let file_name = state
                                .inner
                                .pending_acks
                                .lock()
                                .ok()
                                .and_then(|mut m| m.remove(&ack_id))
                                .unwrap_or_else(|| "File".to_string());
                            if ack_status == "done" {
                                if let Ok(mut files) = state.inner.shared_files.lock() {
                                    files.remove(&ack_id);
                                }
                            }
                            if let Some(app) = state.inner.app.lock().ok().and_then(|g| g.clone()) {
                                emit_link_progress(
                                    &app,
                                    &file_name,
                                    if ack_status == "done" { 100 } else { 0 },
                                    if ack_status == "done" {
                                        "done"
                                    } else {
                                        "error"
                                    },
                                    "send",
                                );
                            }
                        }
                        "clipboard" => {
                            let text = parsed
                                .text
                                .or(parsed.content)
                                .unwrap_or_default()
                                .trim()
                                .to_string();
                            if !text.is_empty() {
                                if let Some(app) =
                                    state.inner.app.lock().ok().and_then(|g| g.clone())
                                {
                                    let _ = app.clipboard().write_text(text.clone());
                                    let is_url = crate::dropzone::is_http_url(&text);
                                    let auto_opened = is_url
                                        && state.inner.auto_open_urls.load(Ordering::SeqCst)
                                        && open_url_in_browser(&text).is_ok();
                                    let _ = app.emit(
                                        "phone-link-received-text",
                                        PhoneReceivedTextPayload {
                                            kind: if is_url { "url" } else { "text" }.to_string(),
                                            content: text,
                                            auto_opened,
                                        },
                                    );
                                }
                            }
                        }
                        "media" => {
                            let action = parsed.action.unwrap_or_default();
                            if action == "set_volume" {
                                if let Some(val) = parsed.value {
                                    let clamped = val.clamp(0, 100) as u32;
                                    if let Ok((level, muted)) =
                                        crate::set_volume_level_internal(clamped)
                                    {
                                        if let Some(app) =
                                            state.inner.app.lock().ok().and_then(|g| g.clone())
                                        {
                                            let _ = app.emit(
                                                "phone-link-volume",
                                                serde_json::json!({
                                                    "level": level,
                                                    "muted": muted,
                                                }),
                                            );
                                        }
                                        let vol_msg = serde_json::json!({
                                            "type": "volume_status",
                                            "level": level,
                                            "muted": muted,
                                        })
                                        .to_string();
                                        let _ = state.broadcast_ws(&vol_msg);
                                    }
                                }
                            } else if matches!(action.as_str(), "play_pause" | "next" | "prev") {
                                #[cfg(target_os = "windows")]
                                let _ = crate::send_media_key_fallback(&action);
                            }
                        }
                        "pc_action" => {
                            let action = parsed.action.unwrap_or_default();
                            match crate::pc_action_handler(&action) {
                                Ok(Some((level, muted))) => {
                                    if let Some(app) =
                                        state.inner.app.lock().ok().and_then(|g| g.clone())
                                    {
                                        let _ = app.emit(
                                            "phone-link-volume",
                                            serde_json::json!({
                                                "level": level,
                                                "muted": muted,
                                            }),
                                        );
                                    }
                                    let vol_msg = serde_json::json!({
                                        "type": "volume_status",
                                        "level": level,
                                        "muted": muted,
                                    })
                                    .to_string();
                                    let _ = state.broadcast_ws(&vol_msg);
                                }
                                Ok(None) => {
                                    if action == "ping" {
                                        if let Some(app) =
                                            state.inner.app.lock().ok().and_then(|g| g.clone())
                                        {
                                            let _ = app.emit("phone-link-ping", true);
                                        }
                                    }
                                }
                                Err(_) => {}
                            }
                        }
                        "todos_sync" => {
                            if let Some(items) = parsed.items {
                                if items.is_array() {
                                    if let Ok(mut guard) = state.inner.todos_json.lock() {
                                        *guard = Some(items.clone());
                                    }
                                    if let Some(app) =
                                        state.inner.app.lock().ok().and_then(|g| g.clone())
                                    {
                                        let _ = app.emit("phone-link-todos-sync", &items);
                                    }
                                    let sync_msg = serde_json::json!({
                                        "type": "todos_sync",
                                        "items": items,
                                    })
                                    .to_string();
                                    let _ = state.broadcast_ws(&sync_msg);
                                }
                            }
                        }
                        "key" => {
                            if let Some(code) = parsed.code {
                                let _ = crate::send_key_action(&code);
                            }
                        }
                        "mouse_move" => {
                            let dx = parsed.dx.unwrap_or(0.0).round().clamp(-250.0, 250.0) as i32;
                            let dy = parsed.dy.unwrap_or(0.0).round().clamp(-250.0, 250.0) as i32;
                            if dx != 0 || dy != 0 {
                                let _ = crate::move_mouse_relative(dx, dy);
                            }
                        }
                        "mouse_click" => {
                            let _ = crate::mouse_left_click();
                        }
                        "notes_sync" => {
                            let note_text = parsed
                                .text
                                .or(parsed.content)
                                .unwrap_or_default()
                                .trim()
                                .to_string();
                            if !note_text.is_empty() {
                                if let Some(app) =
                                    state.inner.app.lock().ok().and_then(|g| g.clone())
                                {
                                    let _ = app.emit("phone-link-note", note_text);
                                }
                            }
                        }
                        "battery" => {
                            if let Some(pct) = parsed.pct {
                                if let Some(app) =
                                    state.inner.app.lock().ok().and_then(|g| g.clone())
                                {
                                    let _ = app.emit(
                                        "phone-link-battery",
                                        serde_json::json!({
                                            "pct": pct.min(100),
                                            "charging": parsed.charging.unwrap_or(false),
                                        }),
                                    );
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    writer.abort();
    if let Ok(mut senders) = state.inner.active_senders.lock() {
        senders.remove(&conn_id);
    }
    state.emit_status();
}

async fn handle_upload(
    AxumState(state): AxumState<LinkServerState>,
    Query(query): Query<TokenQuery>,
    headers: axum::http::HeaderMap,
    mut multipart: Multipart,
) -> Response {
    let header_token = headers
        .get("x-auralis-token")
        .and_then(|v| v.to_str().ok());
    if !state.token_matches(query.token.as_deref().or(header_token)) {
        return (StatusCode::UNAUTHORIZED, "Invalid token").into_response();
    }

    let dir = match state.resolve_receive_dir() {
        Ok(d) => d,
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, e).into_response(),
    };

    let content_length: u64 = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let app_handle = state.inner.app.lock().ok().and_then(|g| g.clone());
    let mut total_received_all: u64 = 0;

    let mut saved_count = 0usize;
    while let Ok(Some(mut field)) = multipart.next_field().await {
        let original_name = field
            .file_name()
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("upload_{}", Uuid::new_v4().simple()));
        let safe_name = sanitize_file_name(&original_name);
        let dest_path = unique_save_path(&dir, &safe_name);

        let display_name = dest_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&safe_name)
            .to_string();

        if let Some(ref app) = app_handle {
            emit_link_progress(app, &display_name, 0, "receiving", "receive");
        }

        let raw_file = match tokio::fs::File::create(&dest_path).await {
            Ok(f) => f,
            Err(e) => {
                if let Some(ref app) = app_handle {
                    emit_link_progress(app, &display_name, 0, "error", "receive");
                }
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    format!("Failed to create file: {e}"),
                )
                    .into_response();
            }
        };
        let mut writer = BufWriter::with_capacity(256 * 1024, raw_file);

        let mut total_size: u64 = 0;
        let mut last_pct: u8 = 0;
        let mut chunk_count: u64 = 0;
        loop {
            let chunk = match field.chunk().await {
                Ok(Some(c)) => c,
                Ok(None) => break,
                Err(e) => {
                    drop(writer);
                    let _ = tokio::fs::remove_file(&dest_path).await;
                    if let Some(ref app) = app_handle {
                        emit_link_progress(app, &display_name, last_pct, "error", "receive");
                    }
                    return (
                        StatusCode::BAD_REQUEST,
                        format!("Upload stream interrupted: {e}"),
                    )
                        .into_response();
                }
            };
            let chunk_len = chunk.len() as u64;
            total_size = total_size.saturating_add(chunk_len);
            total_received_all = total_received_all.saturating_add(chunk_len);
            chunk_count = chunk_count.saturating_add(1);
            if let Err(e) = writer.write_all(&chunk).await {
                drop(writer);
                let _ = tokio::fs::remove_file(&dest_path).await;
                if let Some(ref app) = app_handle {
                    emit_link_progress(app, &display_name, last_pct, "error", "receive");
                }
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    format!("Write error: {e}"),
                )
                    .into_response();
            }
            if let Some(ref app) = app_handle {
                let pct = if content_length > 0 {
                    ((total_received_all as f64 / content_length as f64) * 100.0).min(99.0) as u8
                } else {
                    (chunk_count.saturating_mul(4)).min(92) as u8
                };
                if pct >= last_pct.saturating_add(2) {
                    last_pct = pct;
                    emit_link_progress(app, &display_name, pct, "receiving", "receive");
                }
            }
        }
        if let Err(e) = writer.flush().await {
            drop(writer);
            let _ = tokio::fs::remove_file(&dest_path).await;
            if let Some(ref app) = app_handle {
                emit_link_progress(app, &display_name, last_pct, "error", "receive");
            }
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("Flush error: {e}"),
            )
                .into_response();
        }
        drop(writer);
        saved_count += 1;

        let path_str = dest_path.to_string_lossy().to_string();

        if let Some(ref app) = app_handle {
            emit_link_progress(app, &display_name, 100, "done", "receive");
            let _ = app.emit(
                "phone-link-received",
                PhoneReceivedFilePayload {
                    file_name: display_name.clone(),
                    path: path_str.clone(),
                    size: total_size,
                },
            );
            let _ = app.emit(
                "phone-link-history-event",
                serde_json::json!({
                    "id": Uuid::new_v4().to_string(),
                    "fileName": display_name,
                    "fileSize": total_size,
                    "direction": "received",
                    "status": "completed",
                    "timestamp": chrono::Utc::now().to_rfc3339(),
                    "localPath": path_str,
                }),
            );
        }
    }

    if saved_count == 0 {
        return (StatusCode::BAD_REQUEST, "No file uploaded").into_response();
    }

    Json(serde_json::json!({ "ok": true, "saved": saved_count })).into_response()
}

async fn handle_text(
    AxumState(state): AxumState<LinkServerState>,
    Query(query): Query<TokenQuery>,
    Json(body): Json<IncomingTextBody>,
) -> Response {
    if !state.token_matches(query.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, "Invalid token").into_response();
    }

    let content = body.content.trim().to_string();
    if content.is_empty() {
        return (StatusCode::BAD_REQUEST, "Empty content").into_response();
    }

    let lower = content.to_ascii_lowercase();
    let is_url = body.kind.as_deref() == Some("url")
        || ((lower.starts_with("http://") || lower.starts_with("https://"))
            && !content.chars().any(char::is_whitespace));

    let auto_open = is_url && state.inner.auto_open_urls.load(Ordering::Relaxed);
    if auto_open {
        let _ = open_url_in_browser(&content);
    }

    if let Some(app) = state.inner.app.lock().ok().and_then(|g| g.clone()) {
        if !is_url {
            let _ = app.clipboard().write_text(content.clone());
        }
        let _ = app.emit(
            "phone-link-received-text",
            PhoneReceivedTextPayload {
                kind: if is_url {
                    "url".to_string()
                } else {
                    "text".to_string()
                },
                content,
                auto_opened: auto_open,
            },
        );
    }

    Json(serde_json::json!({ "ok": true, "autoOpened": auto_open })).into_response()
}

async fn handle_download(
    AxumState(state): AxumState<LinkServerState>,
    AxumPath(file_id): AxumPath<String>,
    Query(query): Query<TokenQuery>,
    headers: axum::http::HeaderMap,
) -> Response {
    let header_token = headers
        .get("x-auralis-token")
        .and_then(|v| v.to_str().ok());
    if !state.token_matches(query.token.as_deref().or(header_token)) {
        return (StatusCode::UNAUTHORIZED, "Invalid token").into_response();
    }

    let Some(path) = state
        .inner
        .shared_files
        .lock()
        .ok()
        .and_then(|m| m.get(&file_id).cloned())
    else {
        return (StatusCode::NOT_FOUND, "File expired or not found").into_response();
    };

    let Ok(file) = tokio::fs::File::open(&path).await else {
        return (StatusCode::NOT_FOUND, "File no longer available").into_response();
    };
    let size = file.metadata().await.map(|m| m.len()).unwrap_or(0);
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();

    let safe_ascii: String = file_name
        .chars()
        .map(|c| {
            if c == '"' || c == '\r' || c == '\n' || c == '\\' {
                '_'
            } else {
                c
            }
        })
        .collect();
    let encoded_utf8 = percent_encode_rfc5987(&file_name);
    let disposition =
        format!("attachment; filename=\"{safe_ascii}\"; filename*=UTF-8''{encoded_utf8}");

    let stream_app = state.inner.app.lock().ok().and_then(|g| g.clone());
    let stream_name = file_name.clone();
    let stream_path = path.to_string_lossy().to_string();
    let stream_id = file_id.clone();
    let total_size = size;
    let mut sent_bytes: u64 = 0;
    let mut last_pct: u8 = 0;
    let mut finished_emitted = false;

    if let Some(ref app) = stream_app {
        emit_link_progress(app, &stream_name, 0, "sending", "send");
    }

    let stream = ReaderStream::with_capacity(file, 64 * 1024).map(move |chunk| {
        if let Ok(ref bytes) = chunk {
            sent_bytes = sent_bytes.saturating_add(bytes.len() as u64);
            if let Some(ref app) = stream_app {
                let pct = if total_size > 0 {
                    ((sent_bytes as f64 / total_size as f64) * 100.0).min(100.0) as u8
                } else {
                    99
                };
                if total_size > 0 && sent_bytes >= total_size && !finished_emitted {
                    finished_emitted = true;
                    last_pct = 100;
                    emit_link_progress(app, &stream_name, 100, "done", "send");
                    let _ = app.emit(
                        "phone-link-history-event",
                        serde_json::json!({
                            "id": stream_id,
                            "fileName": stream_name,
                            "fileSize": total_size,
                            "direction": "sent",
                            "status": "completed",
                            "timestamp": chrono::Utc::now().to_rfc3339(),
                            "localPath": stream_path,
                        }),
                    );
                } else if pct >= last_pct.saturating_add(2) {
                    last_pct = pct.min(99);
                    emit_link_progress(app, &stream_name, last_pct, "sending", "send");
                }
            }
        }
        chunk
    });
    let mut resp = Response::new(Body::from_stream(stream));
    *resp.status_mut() = StatusCode::OK;
    let resp_headers = resp.headers_mut();
    resp_headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/octet-stream"),
    );
    if let Ok(cl) = HeaderValue::from_str(&size.to_string()) {
        resp_headers.insert(header::CONTENT_LENGTH, cl);
    }
    if let Ok(cd) = HeaderValue::from_str(&disposition) {
        resp_headers.insert(header::CONTENT_DISPOSITION, cd);
    }
    // Prevent HTTP keep-alive hangs on certain Android Wi-Fi stacks.
    resp_headers.insert(header::CONNECTION, HeaderValue::from_static("close"));
    resp
}

pub fn start_link_server(app: AppHandle, state: LinkServerState) {
    let (token, token_file) = load_or_create_token(&app);
    if let Ok(mut g) = state.inner.app.lock() {
        *g = Some(app);
    }
    if let Ok(mut t) = state.inner.token.lock() {
        *t = token;
    }
    if let Ok(mut f) = state.inner.token_file.lock() {
        *f = token_file;
    }

    let router = Router::new()
        .route("/ping", get(handle_ping))
        .route("/ws", get(handle_ws_upgrade))
        .route(
            "/upload",
            post(handle_upload).layer(DefaultBodyLimit::disable()),
        )
        .route("/text", post(handle_text))
        .route("/download/{file_id}", get(handle_download))
        .with_state(state.clone());

    tauri::async_runtime::spawn(async move {
        let primary = SocketAddr::from(([0, 0, 0, 0], DEFAULT_LINK_PORT));
        let listener = match TcpListener::bind(primary).await {
            Ok(l) => l,
            Err(_) => match TcpListener::bind("0.0.0.0:0").await {
                Ok(l) => l,
                Err(err) => {
                    eprintln!("[Auralis Link] Failed to bind server: {err}");
                    return;
                }
            },
        };

        if let Ok(addr) = listener.local_addr() {
            if let Ok(mut p) = state.inner.port.lock() {
                *p = addr.port();
            }
            println!("[Auralis Link] Listening on 0.0.0.0:{}", addr.port());
        }

        if let Err(err) = axum::serve(listener, router).await {
            eprintln!("[Auralis Link] Server error: {err}");
        }
    });
}

#[tauri::command]
pub fn get_link_pairing_info(state: State<'_, LinkServerState>) -> Result<PairingInfo, String> {
    state.build_pairing_info()
}

#[tauri::command]
pub fn get_link_status(state: State<'_, LinkServerState>) -> LinkStatus {
    LinkStatus {
        connected: state.is_connected(),
        device_name: "Auralis Link".to_string(),
        host: get_lan_ipv4_string().unwrap_or_default(),
        port: state.current_port(),
    }
}

#[tauri::command]
pub fn regenerate_link_token(state: State<'_, LinkServerState>) -> Result<PairingInfo, String> {
    let fresh = Uuid::new_v4().simple().to_string();
    if let Ok(mut t) = state.inner.token.lock() {
        *t = fresh.clone();
    }
    if let Ok(guard) = state.inner.token_file.lock() {
        if let Some(ref path) = *guard {
            let _ = std::fs::write(path, &fresh);
        }
    }
    // Drop existing WebSocket sessions so old phones must re-pair with the new QR.
    if let Ok(mut senders) = state.inner.active_senders.lock() {
        senders.clear();
    }
    state.emit_status();
    state.build_pairing_info()
}

#[tauri::command]
pub fn set_link_auto_open_urls(
    state: State<'_, LinkServerState>,
    enabled: bool,
) -> Result<(), String> {
    state.inner.auto_open_urls.store(enabled, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub fn set_receive_dir(
    state: State<'_, LinkServerState>,
    path: String,
) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        if let Ok(mut guard) = state.inner.receive_dir.lock() {
            *guard = None;
        }
        let default_dir = resolve_downloads_auralis_dir()?;
        return Ok(default_dir.to_string_lossy().to_string());
    }

    let custom = PathBuf::from(trimmed);
    std::fs::create_dir_all(&custom)
        .map_err(|e| format!("Could not access folder: {e}"))?;
    if let Ok(mut guard) = state.inner.receive_dir.lock() {
        *guard = Some(custom.clone());
    }
    Ok(custom.to_string_lossy().to_string())
}

#[tauri::command]
pub fn get_default_receive_dir() -> Result<String, String> {
    let dir = resolve_downloads_auralis_dir()?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn get_download_app_qr() -> Result<String, String> {
    generate_pairing_qr_svg(MOBILE_APP_DOWNLOAD_URL)
}

#[tauri::command]
pub fn open_received_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return Err("Only http/https URLs are supported.".to_string());
    }
    open_url_in_browser(trimmed)
}

#[tauri::command]
pub fn sync_todos_to_phone(
    state: State<'_, LinkServerState>,
    items: serde_json::Value,
) -> Result<(), String> {
    if !items.is_array() {
        return Err("Todos payload must be an array.".to_string());
    }
    if let Ok(mut guard) = state.inner.todos_json.lock() {
        *guard = Some(items.clone());
    }
    let msg = serde_json::json!({
        "type": "todos_sync",
        "items": items,
    })
    .to_string();
    let _ = state.broadcast_ws(&msg);
    Ok(())
}

#[tauri::command]
pub fn sync_volume_to_phone(
    state: State<'_, LinkServerState>,
    level: u32,
    muted: bool,
) -> Result<(), String> {
    let msg = serde_json::json!({
        "type": "volume_status",
        "level": level.min(100),
        "muted": muted,
    })
    .to_string();
    let _ = state.broadcast_ws(&msg);
    Ok(())
}

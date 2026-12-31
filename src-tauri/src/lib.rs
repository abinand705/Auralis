use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

mod dropzone;
mod link_server;

use serde::{Deserialize, Serialize};
use sysinfo::{Disks, System};
use tauri::{Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewWindow};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const VK_MEDIA_NEXT_TRACK: u8 = 0xB0;
#[cfg(target_os = "windows")]
const VK_MEDIA_PREV_TRACK: u8 = 0xB1;
#[cfg(target_os = "windows")]
const VK_MEDIA_PLAY_PAUSE: u8 = 0xB3;
#[cfg(target_os = "windows")]
const VK_LBUTTON: i32 = 0x01;
#[cfg(target_os = "windows")]
const CF_UNICODETEXT: u32 = 13;
#[cfg(target_os = "windows")]
const KEYEVENTF_KEYUP: u32 = 0x0002;

#[cfg(target_os = "windows")]
const GWL_EXSTYLE: i32 = -20;
#[cfg(target_os = "windows")]
const GWLP_HWNDPARENT: i32 = -8;
#[cfg(target_os = "windows")]
const GWLP_WNDPROC: i32 = -4;
#[cfg(target_os = "windows")]
const WS_EX_TOOLWINDOW: isize = 0x0000_0080;
#[cfg(target_os = "windows")]
const WS_EX_TRANSPARENT: isize = 0x0000_0020;
#[cfg(target_os = "windows")]
const WS_EX_LAYERED: isize = 0x0008_0000;
#[cfg(target_os = "windows")]
const WS_EX_APPWINDOW: isize = 0x0004_0000;
#[cfg(target_os = "windows")]
const WM_WINDOWPOSCHANGING: u32 = 0x0046;
#[cfg(target_os = "windows")]
const WM_SYSCOMMAND: u32 = 0x0112;
#[cfg(target_os = "windows")]
const SC_MINIMIZE: usize = 0xF020;
#[cfg(target_os = "windows")]
const SW_SHOW: i32 = 5;
#[cfg(target_os = "windows")]
const SW_SHOWNOACTIVATE: i32 = 4;
#[cfg(target_os = "windows")]
const SW_MINIMIZE: i32 = 6;
#[cfg(target_os = "windows")]
const SW_RESTORE: i32 = 9;
#[cfg(target_os = "windows")]
const HWND_BOTTOM: isize = 1;
#[cfg(target_os = "windows")]
const SWP_NOSIZE: u32 = 0x0001;
#[cfg(target_os = "windows")]
const SWP_NOMOVE: u32 = 0x0002;
#[cfg(target_os = "windows")]
const SWP_NOACTIVATE: u32 = 0x0010;
#[cfg(target_os = "windows")]
const SWP_HIDEWINDOW: u32 = 0x0080;
#[cfg(target_os = "windows")]
const SWP_FRAMECHANGED: u32 = 0x0020;
#[cfg(target_os = "windows")]
const GW_OWNER: u32 = 4;
#[cfg(target_os = "windows")]
const MONITOR_DEFAULTTONEAREST: u32 = 2;

#[cfg(target_os = "windows")]
static ORIG_WIDGETS_WNDPROC: AtomicIsize = AtomicIsize::new(0);

#[cfg(target_os = "windows")]
#[repr(C)]
struct WindowPos {
    hwnd: isize,
    hwnd_insert_after: isize,
    x: i32,
    y: i32,
    cx: i32,
    cy: i32,
    flags: u32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
#[derive(Default, Copy, Clone)]
struct WinRect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct MonitorInfo {
    cb_size: u32,
    rc_monitor: WinRect,
    rc_work: WinRect,
    dw_flags: u32,
}

#[cfg(target_os = "windows")]
#[repr(C)]
#[derive(Default, Copy, Clone)]
struct RemoteCursorPoint {
    x: i32,
    y: i32,
}

#[cfg(target_os = "windows")]
#[link(name = "user32")]
extern "system" {
    fn keybd_event(b_vk: u8, b_scan: u8, dw_flags: u32, dw_extra_info: usize);
    fn mouse_event(dw_flags: u32, dx: u32, dy: u32, dw_data: u32, dw_extra_info: usize);
    fn GetCursorPos(lp_point: *mut RemoteCursorPoint) -> i32;
    fn SetCursorPos(x: i32, y: i32) -> i32;
    fn SendMessageW(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize;
    fn MessageBeep(u_type: u32) -> i32;
    fn GetAsyncKeyState(v_key: i32) -> i16;
    fn OpenClipboard(hwnd_new_owner: isize) -> i32;
    fn CloseClipboard() -> i32;
    fn GetClipboardData(u_format: u32) -> isize;
    fn LockWorkStation() -> i32;
    fn EnumWindows(
        lp_enum_func: extern "system" fn(hwnd: isize, lparam: isize) -> i32,
        lparam: isize,
    ) -> i32;
    fn FindWindowW(lp_class_name: *const u16, lp_window_name: *const u16) -> isize;
    fn FindWindowExW(
        hwnd_parent: isize,
        hwnd_child_after: isize,
        lpsz_class: *const u16,
        lpsz_window: *const u16,
    ) -> isize;
    fn GetForegroundWindow() -> isize;
    fn GetWindowRect(hwnd: isize, lp_rect: *mut WinRect) -> i32;
    fn MonitorFromWindow(hwnd: isize, dw_flags: u32) -> isize;
    fn GetMonitorInfoW(h_monitor: isize, lpmi: *mut MonitorInfo) -> i32;
    fn IsWindow(hwnd: isize) -> i32;
    fn IsWindowVisible(hwnd: isize) -> i32;
    fn IsIconic(hwnd: isize) -> i32;
    fn GetWindowTextLengthW(hwnd: isize) -> i32;
    fn GetWindowLongPtrW(hwnd: isize, n_index: i32) -> isize;
    fn SetWindowLongPtrW(hwnd: isize, n_index: i32, dw_new_long: isize) -> isize;
    fn CallWindowProcW(
        lp_prev_wnd_func: isize,
        hwnd: isize,
        msg: u32,
        wparam: usize,
        lparam: isize,
    ) -> isize;
    fn SetWindowPos(
        hwnd: isize,
        hwnd_insert_after: isize,
        x: i32,
        y: i32,
        cx: i32,
        cy: i32,
        u_flags: u32,
    ) -> i32;
    fn GetWindowThreadProcessId(hwnd: isize, lpdw_process_id: *mut u32) -> u32;
    fn GetClassNameW(hwnd: isize, lp_class_name: *mut u16, n_max_count: i32) -> i32;
    fn GetWindow(hwnd: isize, u_cmd: u32) -> isize;
    fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
}

#[cfg(target_os = "windows")]
#[link(name = "shell32")]
extern "system" {
    fn ShellExecuteW(
        hwnd: isize,
        lp_operation: *const u16,
        lp_file: *const u16,
        lp_parameters: *const u16,
        lp_directory: *const u16,
        n_show_cmd: i32,
    ) -> isize;
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct SystemPowerStatus {
    ac_line_status: u8,
    battery_flag: u8,
    battery_life_percent: u8,
    system_status_flag: u8,
    battery_life_time: u32,
    battery_full_life_time: u32,
}

#[cfg(target_os = "windows")]
#[link(name = "kernel32")]
extern "system" {
    fn GetSystemPowerStatus(lp_system_power_status: *mut SystemPowerStatus) -> i32;
    fn GlobalLock(h_mem: isize) -> *const u16;
    fn GlobalUnlock(h_mem: isize) -> i32;
}

const TOP_BAR_HEIGHT: f64 = 64.0;
const TOP_BAR_POPOVER_HEIGHT: f64 = 520.0; // safely fits 6-row calendar months + bottom shadow
const TOP_BAR_SEARCH_HEIGHT: f64 = 460.0;
const TOP_BAR_DROPZONE_HEIGHT: f64 = 400.0;
const TOP_BAR_TRANSFER_ROW_HEIGHT: f64 = 116.0;
const SEARCH_HIT_HALF_WIDTH: f64 = 248.0;
const DROPZONE_HIT_HALF_WIDTH: f64 = 200.0;
const TRANSFER_ROW_HIT_HALF_WIDTH: f64 = 248.0;
const DROPZONE_MAGNET_HALF_WIDTH: f64 = 165.0;
const DROPZONE_MAGNET_HEIGHT: f64 = 46.0;
const POPOVER_HIT_WIDTH: f64 = 640.0; // covers Calendar, Volume, Wi-Fi, Bluetooth, and Media popovers
const WIDGETS_TOP_OFFSET: f64 = 68.0;
const WIDGETS_VERTICAL_INSET: f64 = 168.0;

// Logical CSS pixel bounds for DPI-aware cursor hit-testing
const NOTCH_HALF_WIDTH: f64 = 118.0; // exact centered notch width + concave ears
const NOTCH_TRANSFER_HALF_WIDTH: f64 = 178.0; // widened notch width during active transfer
const NOTCH_HEIGHT: f64 = 34.0;
const TOP_BAR_BUFFER_Y: f64 = 10.0;

const HOVER_POLL_INTERVAL_MS: u64 = 50; // ~20 GetCursorPos calls/sec
const FULLSCREEN_POLL_INTERVAL_MS: u64 = 250; // ~4 checks/sec

struct SystemMonitorState(Mutex<System>);
struct ProfileCacheState(Mutex<Option<UserProfile>>);
struct MinimizedWindows(Mutex<Vec<isize>>);
struct AppIndexCache(Mutex<Option<Vec<SearchResult>>>);

#[derive(Serialize, Clone)]
struct SearchResult {
    id: String,
    title: String,
    subtitle: String,
    path: String,
    kind: String, // "app" | "file" | "folder"
}

#[derive(Serialize, Clone)]
struct LocationResult {
    city: String,
    latitude: f64,
    longitude: f64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SystemAboutInfo {
    app_version: String,
    os_name: String,
    arch: String,
    hostname: String,
    cpu_name: String,
    total_ram_gb: f64,
    webview_version: String,
    link_server_running: bool,
    link_server_port: u16,
}

#[derive(Serialize, Clone)]
struct RealLocationResult {
    lat: f64,
    lon: f64,
    city: String,
    source: &'static str, // "gps" | "ip"
}

#[derive(Deserialize, Clone, Debug)]
struct WidgetHitRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Default)]
struct ThumbnailCache {
    key: Option<(String, String)>,
    data_url: Option<String>,
}

struct MediaThumbnailCache(Mutex<ThumbnailCache>);

#[derive(Serialize, Clone)]
struct UserProfile {
    display_name: String,
    username: String,
    email: Option<String>,
    account_type: String,
    avatar_base64: Option<String>,
}

#[derive(Clone)]
struct OverlayState {
    topbar_expanded: Arc<AtomicBool>,
    topbar_ignore_cursor: Arc<AtomicBool>,
    topbar_popover_open: Arc<AtomicBool>,
    topbar_search_open: Arc<AtomicBool>,
    topbar_dropzone_enabled: Arc<AtomicBool>,
    topbar_dropzone_active: Arc<AtomicBool>,
    topbar_transfer_active: Arc<AtomicBool>,
    widgets_ignore_cursor: Arc<AtomicBool>,
    widgets_edit_mode: Arc<AtomicBool>,
    widgets_rects: Arc<Mutex<Vec<WidgetHitRect>>>,
    hide_in_fullscreen: Arc<AtomicBool>,
    is_fullscreen_hidden: Arc<AtomicBool>,
}

impl OverlayState {
    fn new() -> Self {
        Self {
            topbar_expanded: Arc::new(AtomicBool::new(false)),
            topbar_ignore_cursor: Arc::new(AtomicBool::new(true)),
            topbar_popover_open: Arc::new(AtomicBool::new(false)),
            topbar_search_open: Arc::new(AtomicBool::new(false)),
            topbar_dropzone_enabled: Arc::new(AtomicBool::new(true)),
            topbar_dropzone_active: Arc::new(AtomicBool::new(false)),
            topbar_transfer_active: Arc::new(AtomicBool::new(false)),
            widgets_ignore_cursor: Arc::new(AtomicBool::new(true)),
            widgets_edit_mode: Arc::new(AtomicBool::new(false)),
            widgets_rects: Arc::new(Mutex::new(Vec::new())),
            hide_in_fullscreen: Arc::new(AtomicBool::new(true)),
            is_fullscreen_hidden: Arc::new(AtomicBool::new(false)),
        }
    }
}

fn apply_fullscreen_visibility(app: &tauri::AppHandle, state: &OverlayState, hidden: bool) {
    let previous = state.is_fullscreen_hidden.swap(hidden, Ordering::SeqCst);
    if previous == hidden {
        return;
    }

    if let Some(top_bar) = app.get_webview_window("main") {
        if hidden {
            state.topbar_expanded.store(false, Ordering::SeqCst);
            state.topbar_popover_open.store(false, Ordering::SeqCst);
            state.topbar_search_open.store(false, Ordering::SeqCst);
            let _ = apply_ignore_cursor_if_changed(&top_bar, &state.topbar_ignore_cursor, true);
            let _ = top_bar.hide();
        } else {
            let _ = apply_ignore_cursor_if_changed(
                &top_bar,
                &state.topbar_ignore_cursor,
                !state.topbar_expanded.load(Ordering::Relaxed),
            );
            let _ = top_bar.show();
            let _ = top_bar.set_always_on_top(true);
        }
    }

    let _ = app.emit("fullscreen-changed", hidden);
}

#[tauri::command]
fn set_hide_in_fullscreen(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    enabled: bool,
) -> Result<(), String> {
    state.hide_in_fullscreen.store(enabled, Ordering::SeqCst);
    if !enabled {
        apply_fullscreen_visibility(&app, &state, false);
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn is_foreground_fullscreen() -> bool {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd == 0 || IsIconic(hwnd) != 0 {
            return false;
        }

        // Skip Auralis's own windows.
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == std::process::id() {
            return false;
        }

        // Skip Windows shell / desktop host classes.
        let mut class_buf = [0u16; 256];
        let len = GetClassNameW(hwnd, class_buf.as_mut_ptr(), class_buf.len() as i32);
        if len > 0 {
            let class_name = String::from_utf16_lossy(&class_buf[..len as usize]);
            if matches!(
                class_name.as_str(),
                "Progman"
                    | "WorkerW"
                    | "Shell_TrayWnd"
                    | "Shell_SecondaryTrayWnd"
                    | "Windows.UI.Core.CoreWindow"
            ) {
                return false;
            }
        }

        let mut rect = WinRect::default();
        if GetWindowRect(hwnd, &mut rect) == 0 {
            return false;
        }

        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if monitor == 0 {
            return false;
        }

        let mut info = MonitorInfo {
            cb_size: std::mem::size_of::<MonitorInfo>() as u32,
            rc_monitor: WinRect::default(),
            rc_work: WinRect::default(),
            dw_flags: 0,
        };
        if GetMonitorInfoW(monitor, &mut info) == 0 {
            return false;
        }

        let mon = info.rc_monitor;
        rect.left <= mon.left
            && rect.top <= mon.top
            && rect.right >= mon.right
            && rect.bottom >= mon.bottom
    }
}

fn spawn_fullscreen_monitor(app_handle: tauri::AppHandle, overlay_state: OverlayState) {
    thread::spawn(move || {
        #[cfg(target_os = "windows")]
        loop {
            thread::sleep(Duration::from_millis(FULLSCREEN_POLL_INTERVAL_MS));

            if !overlay_state.hide_in_fullscreen.load(Ordering::Relaxed) {
                if overlay_state.is_fullscreen_hidden.load(Ordering::Relaxed) {
                    apply_fullscreen_visibility(&app_handle, &overlay_state, false);
                }
                continue;
            }

            let fullscreen = is_foreground_fullscreen();
            apply_fullscreen_visibility(&app_handle, &overlay_state, fullscreen);
        }
    });
}

/// Applies `set_ignore_cursor_events` only when the desired value differs from the cached state,
/// avoiding redundant Win32 calls on every polling tick.
fn apply_ignore_cursor_if_changed(
    window: &WebviewWindow,
    cached: &AtomicBool,
    ignore: bool,
) -> Result<(), String> {
    let previous = cached.load(Ordering::Relaxed);
    if previous == ignore {
        return Ok(());
    }
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| format!("Failed to update cursor ignore mode: {e}"))?;
    cached.store(ignore, Ordering::SeqCst);
    Ok(())
}

#[derive(Serialize)]
struct SystemStats {
    cpu: f32,
    ram: f32,
    storage: f32,
}

#[derive(Serialize, Clone)]
pub struct AppNotification {
    id: String,
    app_name: String,
    title: String,
    body: String,
    timestamp: String,
}

#[derive(Serialize, Clone)]
pub struct CalendarTask {
    id: String,
    title: String,
    time_label: String,
    start_iso: String,
    is_all_day: bool,
}

fn unfold_ics_lines(raw: &str) -> Vec<String> {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    let mut lines: Vec<String> = Vec::new();
    for line in normalized.split('\n') {
        if (line.starts_with(' ') || line.starts_with('\t')) && !lines.is_empty() {
            if let Some(last) = lines.last_mut() {
                last.push_str(&line[1..]);
            }
        } else {
            lines.push(line.to_string());
        }
    }
    lines
}

fn unescape_ics_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            match chars.next() {
                Some('n') | Some('N') => out.push(' '),
                Some(',') => out.push(','),
                Some(';') => out.push(';'),
                Some('\\') => out.push('\\'),
                Some(other) => out.push(other),
                None => {}
            }
        } else {
            out.push(ch);
        }
    }
    out.trim().to_string()
}

fn parse_ics_datetime(
    params: &str,
    value: &str,
) -> Option<(chrono::DateTime<chrono::Local>, bool)> {
    use chrono::{Local, NaiveDate, NaiveDateTime, TimeZone, Utc};

    let v = value.trim();
    let is_date_only = params.to_uppercase().contains("VALUE=DATE") || v.len() == 8;

    if is_date_only && v.len() >= 8 {
        let date = NaiveDate::parse_from_str(&v[..8], "%Y%m%d").ok()?;
        let naive = date.and_hms_opt(0, 0, 0)?;
        let local_dt = Local
            .from_local_datetime(&naive)
            .single()
            .or_else(|| Local.from_local_datetime(&naive).earliest())?;
        return Some((local_dt, true));
    }

    if let Some(stripped) = v.strip_suffix('Z') {
        let naive = NaiveDateTime::parse_from_str(stripped, "%Y%m%dT%H%M%S")
            .or_else(|_| NaiveDateTime::parse_from_str(stripped, "%Y%m%dT%H%M"))
            .ok()?;
        let utc_dt = Utc.from_utc_datetime(&naive);
        return Some((utc_dt.with_timezone(&Local), false));
    }

    let naive = NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M%S")
        .or_else(|_| NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M"))
        .ok()?;
    let local_dt = Local
        .from_local_datetime(&naive)
        .single()
        .or_else(|| Local.from_local_datetime(&naive).earliest())?;
    Some((local_dt, false))
}

fn format_calendar_time_label(
    dt: &chrono::DateTime<chrono::Local>,
    now: &chrono::DateTime<chrono::Local>,
    is_all_day: bool,
) -> String {
    let today = now.date_naive();
    let event_date = dt.date_naive();
    let day_diff = (event_date - today).num_days();

    let day_part = if day_diff == 0 {
        "Today".to_string()
    } else if day_diff == 1 {
        "Tomorrow".to_string()
    } else {
        dt.format("%a, %-d %b").to_string()
    };

    if is_all_day {
        format!("{day_part} • All day")
    } else {
        format!("{day_part} • {}", dt.format("%-I:%M %p"))
    }
}

#[tauri::command]
async fn fetch_calendar_events(
    ics_url: String,
    max_events: usize,
) -> Result<Vec<CalendarTask>, String> {
    use chrono::{Duration as ChronoDuration, Local};

    let trimmed = ics_url.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Please enter a valid https:// .ics calendar URL.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Network client error: {e}"))?;

    let response = client
        .get(trimmed)
        .send()
        .await
        .map_err(|e| format!("Could not reach calendar feed: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "Calendar feed returned HTTP {}. Check your secret .ics URL.",
            response.status().as_u16()
        ));
    }

    let body = response
        .text()
        .await
        .map_err(|e| format!("Failed reading calendar feed: {e}"))?;

    if !body.contains("BEGIN:VCALENDAR") {
        return Err("The URL did not return a valid .ics calendar file.".to_string());
    }

    let lines = unfold_ics_lines(&body);
    let now = Local::now();
    let limit = max_events.clamp(1, 20);

    let mut parsed: Vec<(chrono::DateTime<chrono::Local>, CalendarTask)> = Vec::new();
    let mut in_event = false;
    let mut uid = String::new();
    let mut summary = String::new();
    let mut dt_start: Option<(chrono::DateTime<chrono::Local>, bool)> = None;
    let mut dt_end: Option<chrono::DateTime<chrono::Local>> = None;

    for line in lines {
        let trimmed_line = line.trim();
        if trimmed_line.eq_ignore_ascii_case("BEGIN:VEVENT") {
            in_event = true;
            uid.clear();
            summary.clear();
            dt_start = None;
            dt_end = None;
            continue;
        }
        if trimmed_line.eq_ignore_ascii_case("END:VEVENT") {
            if in_event {
                if let Some((start_dt, is_all_day)) = dt_start {
                    let effective_end = dt_end.unwrap_or_else(|| {
                        if is_all_day {
                            start_dt + ChronoDuration::days(1)
                        } else {
                            start_dt + ChronoDuration::hours(1)
                        }
                    });

                    if effective_end > now {
                        let title = if summary.is_empty() {
                            "(No title)".to_string()
                        } else {
                            summary.clone()
                        };
                        let id = if uid.is_empty() {
                            format!("{}-{}", start_dt.timestamp(), title)
                        } else {
                            format!("{}-{}", uid, start_dt.format("%Y%m%dT%H%M"))
                        };
                        let task = CalendarTask {
                            id,
                            title,
                            time_label: format_calendar_time_label(&start_dt, &now, is_all_day),
                            start_iso: start_dt.to_rfc3339(),
                            is_all_day,
                        };
                        parsed.push((start_dt, task));
                    }
                }
            }
            in_event = false;
            continue;
        }

        if !in_event {
            continue;
        }

        if let Some((left, value)) = trimmed_line.split_once(':') {
            let (prop_name, params) = match left.split_once(';') {
                Some((p, r)) => (p.to_uppercase(), r),
                None => (left.to_uppercase(), ""),
            };
            match prop_name.as_str() {
                "UID" => uid = value.trim().to_string(),
                "SUMMARY" => summary = unescape_ics_text(value),
                "DTSTART" => dt_start = parse_ics_datetime(params, value),
                "DTEND" => dt_end = parse_ics_datetime(params, value).map(|(dt, _)| dt),
                _ => {}
            }
        }
    }

    parsed.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(parsed
        .into_iter()
        .take(limit)
        .map(|(_, task)| task)
        .collect())
}

#[cfg(target_os = "windows")]
fn format_winrt_relative_time(filetime_100ns: i64) -> String {
    use std::time::{SystemTime, UNIX_EPOCH};

    const WINDOWS_TO_UNIX_EPOCH_SECS: i64 = 11_644_473_600;
    let unix_secs = (filetime_100ns / 10_000_000) - WINDOWS_TO_UNIX_EPOCH_SECS;
    if unix_secs <= 0 {
        return "Now".to_string();
    }

    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(unix_secs);

    let diff = (now_secs - unix_secs).max(0);
    if diff < 60 {
        "Just now".to_string()
    } else if diff < 3600 {
        format!("{}m ago", diff / 60)
    } else if diff < 86_400 {
        format!("{}h ago", diff / 3600)
    } else {
        format!("{}d ago", diff / 86_400)
    }
}

#[tauri::command]
async fn get_notifications() -> Result<Vec<AppNotification>, String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::S_OK;
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        use windows::UI::Notifications::Management::{
            UserNotificationListener, UserNotificationListenerAccessStatus,
        };
        use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds};

        unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _guard = ComGuard(hr == S_OK || hr.0 == 1);

            let listener = UserNotificationListener::Current()
                .map_err(|e| format!("Notification listener unavailable: {e}"))?;

            let access = match listener.GetAccessStatus() {
                Ok(UserNotificationListenerAccessStatus::Allowed) => {
                    UserNotificationListenerAccessStatus::Allowed
                }
                _ => listener
                    .RequestAccessAsync()
                    .map_err(|e| format!("Windows notification access requires permission ({e})."))?
                    .get()
                    .map_err(|e| format!("Windows notification access denied ({e})."))?,
            };

            if access != UserNotificationListenerAccessStatus::Allowed {
                return Err(
                    "Enable notification access in Windows Privacy & security settings."
                        .to_string(),
                );
            }

            let toast_list = listener
                .GetNotificationsAsync(NotificationKinds::Toast)
                .map_err(|e| format!("Failed to query notifications: {e}"))?
                .get()
                .map_err(|e| format!("Failed to read notifications: {e}"))?;

            let toast_generic = KnownNotificationBindings::ToastGeneric()
                .map_err(|e| format!("Toast binding error: {e}"))?;

            let mut results: Vec<AppNotification> = Vec::new();

            for notif in toast_list {
                let id = notif.Id().map(|v| v.to_string()).unwrap_or_default();

                let app_name = notif
                    .AppInfo()
                    .and_then(|info| info.DisplayInfo())
                    .and_then(|disp| disp.DisplayName())
                    .map(|s| s.to_string())
                    .ok()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "System".to_string());

                let timestamp = notif
                    .CreationTime()
                    .map(|dt| format_winrt_relative_time(dt.UniversalTime))
                    .unwrap_or_else(|_| "Now".to_string());

                let mut title = String::new();
                let mut body_parts: Vec<String> = Vec::new();

                if let Ok(notification) = notif.Notification() {
                    if let Ok(visual) = notification.Visual() {
                        if let Ok(binding) = visual.GetBinding(&toast_generic) {
                            if let Ok(texts) = binding.GetTextElements() {
                                let count = texts.Size().unwrap_or(0);
                                for idx in 0..count {
                                    if let Ok(el) = texts.GetAt(idx) {
                                        if let Ok(text) = el.Text() {
                                            let s = text.to_string();
                                            let trimmed = s.trim();
                                            if trimmed.is_empty() {
                                                continue;
                                            }
                                            if title.is_empty() {
                                                title = trimmed.to_string();
                                            } else {
                                                body_parts.push(trimmed.to_string());
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if title.is_empty() && body_parts.is_empty() {
                    continue;
                }

                results.push(AppNotification {
                    id,
                    app_name,
                    title,
                    body: body_parts.join(" "),
                    timestamp,
                });
            }

            // Show newest notifications first.
            results.reverse();
            Ok(results)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

#[derive(Serialize)]
struct BatteryStatus {
    percentage: u8,
    is_charging: bool,
    has_battery: bool,
}

#[derive(Serialize)]
struct VolumeStatus {
    level: u32,
    muted: bool,
}

#[derive(Serialize, Clone)]
struct WifiNetwork {
    ssid: String,
    signal: u32,
    secured: bool,
}

#[derive(Serialize)]
struct WifiState {
    enabled: bool,
    connected_ssid: Option<String>,
    networks: Vec<WifiNetwork>,
}

#[derive(Serialize, Clone)]
struct BluetoothDevice {
    name: String,
    connected: bool,
    device_type: String,
}

#[derive(Serialize)]
struct BluetoothStatus {
    enabled: bool,
    devices: Vec<BluetoothDevice>,
}

#[derive(Serialize, Clone)]
struct MediaStatus {
    title: String,
    artist: String,
    source_app: String,
    is_playing: bool,
    position_secs: u64,
    duration_secs: u64,
    thumbnail_base64: Option<String>,
}

#[cfg(target_os = "windows")]
fn read_media_thumbnail_base64(
    props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
) -> Option<String> {
    use base64::Engine;
    use windows::core::Interface;
    use windows::Storage::Streams::{DataReader, IInputStream};

    let thumb_ref = props.Thumbnail().ok()?;
    let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > 4 * 1024 * 1024 {
        return None;
    }

    let raw_ct = stream
        .ContentType()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let mime = if raw_ct.to_lowercase().starts_with("image/") {
        raw_ct
    } else {
        "image/png".to_string()
    };

    let input_stream: IInputStream = stream.cast().ok()?;
    let reader = DataReader::CreateDataReader(&input_stream).ok()?;
    let loaded = reader.LoadAsync(size as u32).ok()?.get().ok()?;
    if loaded == 0 {
        return None;
    }

    let mut bytes = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut bytes).ok()?;

    let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Some(format!("data:{mime};base64,{encoded}"))
}

#[cfg(target_os = "windows")]
fn classify_bt_device(name: &str) -> &'static str {
    let lower = name.to_lowercase();
    if lower.contains("headphone")
        || lower.contains("headset")
        || lower.contains("airpod")
        || lower.contains("bud")
        || lower.contains("earphone")
        || lower.contains("pods")
        || lower.contains("audio")
        || lower.contains("wh-")
        || lower.contains("wf-")
        || lower.contains("qc")
    {
        "headphones"
    } else if lower.contains("speaker")
        || lower.contains("soundbar")
        || lower.contains("boom")
        || lower.contains("jbl")
    {
        "speaker"
    } else if lower.contains("mouse") || lower.contains("trackpad") {
        "mouse"
    } else if lower.contains("keyboard") || lower.contains("keychron") {
        "keyboard"
    } else if lower.contains("phone")
        || lower.contains("pixel")
        || lower.contains("iphone")
        || lower.contains("galaxy")
        || lower.contains("oneplus")
        || lower.contains("xiaomi")
    {
        "phone"
    } else {
        "other"
    }
}

#[cfg(target_os = "windows")]
fn is_generic_bt_system_device(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.is_empty()
        || lower.contains("rfcomm")
        || lower.contains("enumerator")
        || lower.contains("generic attribute")
        || lower.contains("generic access")
        || lower.contains("service discovery")
        || lower.contains("device information")
        || lower.contains("avrcp")
        || lower.contains("hands-free")
        || lower.contains("protocol")
        || lower.contains("bluetooth radio")
        || lower.contains("wireless bluetooth")
        || lower.contains("realtek bluetooth")
        || lower.contains("intel(r) wireless bluetooth")
        || lower.contains("qualcomm")
        || lower.contains("mediatek bluetooth")
        || lower.contains("broadcom")
        || lower.contains("pan service")
        || lower.contains("personal area network")
}

#[cfg(target_os = "windows")]
fn query_bt_radio_enabled() -> Option<bool> {
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    use windows::Win32::Foundation::S_OK;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let _guard = ComGuard(hr == S_OK || hr.0 == 1);

        let radios = Radio::GetRadiosAsync().ok()?.get().ok()?;
        for radio in radios {
            if radio.Kind().ok()? == RadioKind::Bluetooth {
                return Some(radio.State().ok()? == RadioState::On);
            }
        }
        None
    }
}

#[tauri::command]
async fn get_bluetooth_status() -> Result<BluetoothStatus, String> {
    #[cfg(target_os = "windows")]
    {
        use std::collections::HashMap;

        let radio_enabled = query_bt_radio_enabled();
        let ps_script = "$ErrorActionPreference='SilentlyContinue'; $devs = @(Get-PnpDevice -Class Bluetooth | Select-Object FriendlyName, Status); $devs | ConvertTo-Json -Compress";
        let out = run_hidden_command("powershell", &["-NoProfile", "-Command", ps_script])?;
        let text = String::from_utf8_lossy(&out.stdout).trim().to_string();

        let mut adapter_ok = false;
        let mut device_map: HashMap<String, BluetoothDevice> = HashMap::new();

        if !text.is_empty() {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                let items: Vec<&serde_json::Value> = match &json {
                    serde_json::Value::Array(arr) => arr.iter().collect(),
                    obj @ serde_json::Value::Object(_) => vec![obj],
                    _ => Vec::new(),
                };

                for item in items {
                    let name = item
                        .get("FriendlyName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let status = item
                        .get("Status")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_lowercase();

                    if name.is_empty() {
                        continue;
                    }

                    let lower = name.to_lowercase();
                    if lower.contains("wireless bluetooth")
                        || lower.contains("bluetooth radio")
                        || lower.contains("realtek bluetooth")
                        || lower.contains("mediatek bluetooth")
                        || lower.contains("bluetooth adapter")
                    {
                        if status == "ok" {
                            adapter_ok = true;
                        }
                        continue;
                    }

                    if is_generic_bt_system_device(&name) {
                        continue;
                    }

                    let connected = status == "ok";
                    let device_type = classify_bt_device(&name).to_string();

                    let entry =
                        device_map
                            .entry(name.to_lowercase())
                            .or_insert_with(|| BluetoothDevice {
                                name: name.clone(),
                                connected,
                                device_type,
                            });
                    if connected {
                        entry.connected = true;
                    }
                }
            }
        }

        let enabled =
            radio_enabled.unwrap_or(adapter_ok || device_map.values().any(|d| d.connected));
        let mut devices: Vec<BluetoothDevice> = device_map.into_values().collect();
        devices.sort_by(|a, b| {
            b.connected
                .cmp(&a.connected)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(BluetoothStatus { enabled, devices })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Bluetooth status is only supported on Windows.".to_string())
    }
}

#[tauri::command]
async fn set_bluetooth_enabled(enabled: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState};
        use windows::Win32::Foundation::S_OK;
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

        let result: Result<(), String> = unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _guard = ComGuard(hr == S_OK || hr.0 == 1);

            let access = Radio::RequestAccessAsync()
                .map_err(|e| format!("Bluetooth access request failed: {e}"))?
                .get()
                .map_err(|e| format!("Bluetooth access failed: {e}"))?;

            if access != RadioAccessStatus::Allowed {
                return Err("Bluetooth permission denied by Windows settings.".to_string());
            }

            let radios = Radio::GetRadiosAsync()
                .map_err(|e| format!("Could not enumerate radios: {e}"))?
                .get()
                .map_err(|e| format!("Could not retrieve radios: {e}"))?;

            let target = if enabled {
                RadioState::On
            } else {
                RadioState::Off
            };

            let mut found = false;
            for radio in radios {
                if let Ok(RadioKind::Bluetooth) = radio.Kind() {
                    found = true;
                    let status = radio
                        .SetStateAsync(target)
                        .map_err(|e| format!("Failed to update Bluetooth state: {e}"))?
                        .get()
                        .map_err(|e| format!("Failed to apply Bluetooth state: {e}"))?;
                    if status != RadioAccessStatus::Allowed {
                        return Err(
                            "Windows denied changing the Bluetooth radio state.".to_string()
                        );
                    }
                }
            }

            if !found {
                return Err("No Bluetooth radio found on this device.".to_string());
            }
            Ok(())
        };

        result
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Bluetooth control is only supported on Windows.".to_string())
    }
}

#[cfg(target_os = "windows")]
fn format_source_app(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("spotify") {
        "Spotify".to_string()
    } else if lower.contains("chrome") {
        "Chrome".to_string()
    } else if lower.contains("msedge") || lower.contains("edge") {
        "Edge".to_string()
    } else if lower.contains("firefox") {
        "Firefox".to_string()
    } else if lower.contains("brave") {
        "Brave".to_string()
    } else if lower.contains("vlc") {
        "VLC".to_string()
    } else if lower.contains("zune") || lower.contains("mediaplayer") {
        "Media Player".to_string()
    } else if lower.contains("apple") || lower.contains("itunes") {
        "Apple Music".to_string()
    } else {
        raw.split('!')
            .next()
            .unwrap_or(raw)
            .split('.')
            .last()
            .unwrap_or("Media")
            .trim_end_matches(".exe")
            .to_string()
    }
}

#[tauri::command]
async fn get_media_status(
    thumb_cache: State<'_, MediaThumbnailCache>,
) -> Result<Option<MediaStatus>, String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager as SessionManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
        };
        use windows::Win32::Foundation::S_OK;
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

        unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _guard = ComGuard(hr == S_OK || hr.0 == 1);

            let manager = match SessionManager::RequestAsync()
                .ok()
                .and_then(|op| op.get().ok())
            {
                Some(m) => m,
                None => return Ok(None),
            };

            let session = match pick_preferred_media_session(&manager) {
                Some(s) => s,
                None => {
                    if let Ok(mut cache) = thumb_cache.0.lock() {
                        cache.key = None;
                        cache.data_url = None;
                    }
                    return Ok(None);
                }
            };

            let props = match session
                .TryGetMediaPropertiesAsync()
                .ok()
                .and_then(|op| op.get().ok())
            {
                Some(p) => p,
                None => return Ok(None),
            };

            let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
            if title.trim().is_empty() {
                return Ok(None);
            }
            let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();

            // Only read and base64-encode the thumbnail stream when (title, artist) changes.
            let cache_key = (title.clone(), artist.clone());
            let cached_thumbnail = thumb_cache.0.lock().ok().and_then(|cache| {
                if cache.key.as_ref() == Some(&cache_key) {
                    Some(cache.data_url.clone())
                } else {
                    None
                }
            });

            let thumbnail_base64 = match cached_thumbnail {
                Some(hit) => hit,
                None => {
                    let fresh = read_media_thumbnail_base64(&props);
                    if let Ok(mut cache) = thumb_cache.0.lock() {
                        cache.key = Some(cache_key);
                        cache.data_url = fresh.clone();
                    }
                    fresh
                }
            };

            let raw_app = session
                .SourceAppUserModelId()
                .map(|s| s.to_string())
                .unwrap_or_default();
            let source_app = format_source_app(&raw_app);

            let is_playing = session
                .GetPlaybackInfo()
                .and_then(|info| info.PlaybackStatus())
                .map(|status| status == PlaybackStatus::Playing)
                .unwrap_or(false);

            let (position_secs, duration_secs) = session
                .GetTimelineProperties()
                .map(|tl| {
                    let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
                    let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
                    let pos = tl.Position().map(|t| t.Duration).unwrap_or(0);
                    let dur_ticks = (end - start).max(0);
                    let pos_ticks = (pos - start).max(0).min(dur_ticks);
                    (
                        (pos_ticks / 10_000_000) as u64,
                        (dur_ticks / 10_000_000) as u64,
                    )
                })
                .unwrap_or((0, 0));

            Ok(Some(MediaStatus {
                title,
                artist,
                source_app,
                is_playing,
                position_secs,
                duration_secs,
                thumbnail_base64,
            }))
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = thumb_cache;
        Ok(None)
    }
}

#[cfg(target_os = "windows")]
pub(crate) fn send_media_key_fallback(action: &str) -> Result<(), String> {
    let vk = match action {
        "play_pause" => VK_MEDIA_PLAY_PAUSE,
        "next" => VK_MEDIA_NEXT_TRACK,
        "prev" => VK_MEDIA_PREV_TRACK,
        other => return Err(format!("Unsupported media action: {other}")),
    };
    unsafe {
        keybd_event(vk, 0, 0, 0);
        keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
    }
    Ok(())
}

pub(crate) fn send_key_action(code: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let vk: u8 = match code {
            "left" => 0x25,  // VK_LEFT
            "right" => 0x27, // VK_RIGHT
            "up" => 0x26,    // VK_UP
            "down" => 0x28,  // VK_DOWN
            "space" => 0x20, // VK_SPACE
            other => return Err(format!("Unsupported key code: {other}")),
        };
        unsafe {
            keybd_event(vk, 0, 0, 0);
            keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = code;
        Err("Key simulation is only supported on Windows.".to_string())
    }
}

pub(crate) fn move_mouse_relative(dx: i32, dy: i32) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let mut pt = RemoteCursorPoint::default();
        unsafe {
            if GetCursorPos(&mut pt) == 0 {
                return Err("Failed to read cursor position.".to_string());
            }
            let next_x = pt.x.saturating_add(dx);
            let next_y = pt.y.saturating_add(dy);
            SetCursorPos(next_x, next_y);
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (dx, dy);
        Err("Pointer control is only supported on Windows.".to_string())
    }
}

pub(crate) fn mouse_left_click() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        const MOUSEEVENTF_LEFTDOWN: u32 = 0x0002;
        const MOUSEEVENTF_LEFTUP: u32 = 0x0004;
        unsafe {
            mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0);
            mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0);
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Mouse click is only supported on Windows.".to_string())
    }
}

pub(crate) fn get_volume_status_internal() -> Result<(u32, bool), String> {
    get_volume_status().map(|v| (v.level, v.muted))
}

pub(crate) fn set_volume_level_internal(level: u32) -> Result<(u32, bool), String> {
    set_volume(level)?;
    get_volume_status_internal()
}

pub(crate) fn pc_action_handler(action: &str) -> Result<Option<(u32, bool)>, String> {
    match action {
        "lock" => {
            lock_workstation()?;
            Ok(None)
        }
        "mute" => {
            let muted = toggle_mute()?;
            let level = get_volume_status().map(|v| v.level).unwrap_or(0);
            Ok(Some((level, muted)))
        }
        "sleep_display" => {
            #[cfg(target_os = "windows")]
            {
                const HWND_BROADCAST: isize = -1;
                const WM_SYSCOMMAND: u32 = 0x0112;
                const SC_MONITORPOWER: usize = 0xF170;
                unsafe {
                    SendMessageW(HWND_BROADCAST, WM_SYSCOMMAND, SC_MONITORPOWER, 2);
                }
                Ok(None)
            }
            #[cfg(not(target_os = "windows"))]
            {
                Err("Display sleep is only supported on Windows.".to_string())
            }
        }
        "ping" => {
            #[cfg(target_os = "windows")]
            {
                const MB_ICONASTERISK: u32 = 0x0000_0040;
                unsafe {
                    MessageBeep(MB_ICONASTERISK);
                }
            }
            Ok(None)
        }
        other => Err(format!("Unsupported PC action: {other}")),
    }
}

#[cfg(target_os = "windows")]
fn pick_preferred_media_session(
    manager: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager,
) -> Option<windows::Media::Control::GlobalSystemMediaTransportControlsSession> {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus;

    // 1. Prefer any session currently in the Playing state.
    if let Ok(sessions) = manager.GetSessions() {
        for session in sessions {
            if let Ok(info) = session.GetPlaybackInfo() {
                if let Ok(PlaybackStatus::Playing) = info.PlaybackStatus() {
                    return Some(session);
                }
            }
        }
    }

    // 2. Fallback to Windows' current session.
    manager.GetCurrentSession().ok()
}

#[tauri::command]
async fn media_control(action: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as SessionManager;
        use windows::Win32::Foundation::S_OK;
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

        let normalized = action.trim().to_string();
        if !matches!(normalized.as_str(), "play_pause" | "next" | "prev") {
            return Err(format!("Unsupported media action: {normalized}"));
        }

        let gsmtc_result: Result<bool, String> = unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _guard = ComGuard(hr == S_OK || hr.0 == 1);

            let manager = match SessionManager::RequestAsync() {
                Ok(op) => match op.get() {
                    Ok(m) => m,
                    Err(e) => {
                        let msg = format!("Media session manager failed: {e}");
                        eprintln!("[Auralis Media] {msg}");
                        return send_media_key_fallback(&normalized);
                    }
                },
                Err(e) => {
                    let msg = format!("Media session manager unavailable: {e}");
                    eprintln!("[Auralis Media] {msg}");
                    return send_media_key_fallback(&normalized);
                }
            };

            let session = match pick_preferred_media_session(&manager) {
                Some(s) => s,
                None => {
                    eprintln!("[Auralis Media] No GSMTC session found for '{normalized}', sending media key fallback.");
                    return send_media_key_fallback(&normalized);
                }
            };

            match normalized.as_str() {
                "play_pause" => session
                    .TryTogglePlayPauseAsync()
                    .map_err(|e| format!("TryTogglePlayPauseAsync failed: {e}"))
                    .and_then(|op| {
                        op.get()
                            .map_err(|e| format!("TryTogglePlayPauseAsync get failed: {e}"))
                    }),
                "next" => session
                    .TrySkipNextAsync()
                    .map_err(|e| format!("TrySkipNextAsync failed: {e}"))
                    .and_then(|op| {
                        op.get()
                            .map_err(|e| format!("TrySkipNextAsync get failed: {e}"))
                    }),
                "prev" => session
                    .TrySkipPreviousAsync()
                    .map_err(|e| format!("TrySkipPreviousAsync failed: {e}"))
                    .and_then(|op| {
                        op.get()
                            .map_err(|e| format!("TrySkipPreviousAsync get failed: {e}"))
                    }),
                _ => unreachable!(),
            }
        };

        match gsmtc_result {
            Ok(true) => Ok(()),
            Ok(false) => {
                eprintln!(
                    "[Auralis Media] GSMTC returned false for '{normalized}', sending Win32 media key fallback."
                );
                send_media_key_fallback(&normalized)
            }
            Err(err) => {
                eprintln!(
                    "[Auralis Media] GSMTC error for '{normalized}': {err} — sending Win32 media key fallback."
                );
                send_media_key_fallback(&normalized)
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = action;
        Err("Media controls are only supported on Windows.".to_string())
    }
}

#[cfg(target_os = "windows")]
struct ComGuard(bool);

#[cfg(target_os = "windows")]
impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.0 {
            unsafe {
                windows::Win32::System::Com::CoUninitialize();
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn with_audio_endpoint<T, F>(f: F) -> Result<T, String>
where
    F: FnOnce(&windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume) -> Result<T, String>,
{
    use windows::Win32::Foundation::S_OK;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        // Only uninitialize if this call actually succeeded (S_OK or S_FALSE).
        let _guard = ComGuard(hr == S_OK || hr.0 == 1);

        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| format!("Audio enumerator error: {e}"))?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .map_err(|e| format!("No default audio device: {e}"))?;
        let endpoint: IAudioEndpointVolume = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| format!("Audio endpoint activation failed: {e}"))?;

        f(&endpoint)
    }
}

#[tauri::command]
fn get_volume_status() -> Result<VolumeStatus, String> {
    #[cfg(target_os = "windows")]
    {
        with_audio_endpoint(|endpoint| unsafe {
            let scalar = endpoint
                .GetMasterVolumeLevelScalar()
                .map_err(|e| format!("Failed to read volume: {e}"))?;
            let muted = endpoint
                .GetMute()
                .map_err(|e| format!("Failed to read mute state: {e}"))?
                .as_bool();
            let level = (scalar.clamp(0.0, 1.0) * 100.0).round() as u32;
            Ok(VolumeStatus { level, muted })
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Audio volume control is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn set_volume(level: u32) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let clamped = level.min(100);
        let scalar = (clamped as f32) / 100.0;
        with_audio_endpoint(|endpoint| unsafe {
            endpoint
                .SetMasterVolumeLevelScalar(scalar, std::ptr::null())
                .map_err(|e| format!("Failed to set volume: {e}"))?;
            Ok(())
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Audio volume control is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn toggle_mute() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        with_audio_endpoint(|endpoint| unsafe {
            let current = endpoint
                .GetMute()
                .map_err(|e| format!("Failed to read mute state: {e}"))?
                .as_bool();
            let next = !current;
            endpoint
                .SetMute(next, std::ptr::null())
                .map_err(|e| format!("Failed to toggle mute: {e}"))?;
            Ok(next)
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Audio mute toggle is only supported on Windows.".to_string())
    }
}

#[cfg(target_os = "windows")]
fn run_hidden_command(program: &str, args: &[&str]) -> Result<std::process::Output, String> {
    std::process::Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to run {program}: {e}"))
}

#[tauri::command]
fn get_wifi_networks() -> Result<WifiState, String> {
    #[cfg(target_os = "windows")]
    {
        use std::collections::HashMap;

        let iface_out = run_hidden_command("netsh", &["wlan", "show", "interfaces"])?;
        let iface_text = String::from_utf8_lossy(&iface_out.stdout);
        let iface_lower = iface_text.to_lowercase();

        if iface_lower.contains("no wireless interface")
            || iface_lower.contains("wireless autoconfig service")
        {
            return Ok(WifiState {
                enabled: false,
                connected_ssid: None,
                networks: Vec::new(),
            });
        }

        let mut enabled = true;
        let mut connected_ssid: Option<String> = None;
        let mut is_connected = false;

        for line in iface_text.lines() {
            let trimmed = line.trim();
            if let Some((key, val)) = trimmed.split_once(':') {
                let k = key.trim().to_lowercase();
                let v = val.trim();
                if k == "state" {
                    let vl = v.to_lowercase();
                    if vl == "connected" {
                        is_connected = true;
                    } else if vl.contains("disabled") {
                        enabled = false;
                    }
                } else if k == "software" && v.to_lowercase() == "off" {
                    enabled = false;
                } else if k == "hardware" && v.to_lowercase() == "off" {
                    enabled = false;
                } else if k == "ssid" && !v.is_empty() && is_connected && connected_ssid.is_none() {
                    connected_ssid = Some(v.to_string());
                }
            }
        }

        if !enabled {
            return Ok(WifiState {
                enabled: false,
                connected_ssid: None,
                networks: Vec::new(),
            });
        }

        let net_out = run_hidden_command("netsh", &["wlan", "show", "networks", "mode=bssid"])?;
        let net_text = String::from_utf8_lossy(&net_out.stdout);
        let net_lower = net_text.to_lowercase();

        if net_lower.contains("wireless interface is disabled")
            || net_lower.contains("radio is turned off")
        {
            return Ok(WifiState {
                enabled: false,
                connected_ssid: None,
                networks: Vec::new(),
            });
        }

        let mut map: HashMap<String, WifiNetwork> = HashMap::new();
        let mut current_ssid: Option<String> = None;
        let mut current_secured = true;

        for line in net_text.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("SSID ") {
                if let Some((_, val)) = trimmed.split_once(':') {
                    let ssid = val.trim().to_string();
                    if !ssid.is_empty() {
                        current_ssid = Some(ssid);
                        current_secured = true;
                    } else {
                        current_ssid = None;
                    }
                }
                continue;
            }

            if let Some((key, val)) = trimmed.split_once(':') {
                let k = key.trim().to_lowercase();
                let v = val.trim();

                if k == "authentication" {
                    current_secured = !v.to_lowercase().contains("open");
                    if let Some(ref ssid) = current_ssid {
                        map.entry(ssid.clone()).or_insert_with(|| WifiNetwork {
                            ssid: ssid.clone(),
                            signal: 0,
                            secured: current_secured,
                        });
                    }
                } else if k == "signal" {
                    let parsed = v.trim_end_matches('%').trim().parse::<u32>().unwrap_or(0);
                    if let Some(ref ssid) = current_ssid {
                        let entry = map.entry(ssid.clone()).or_insert_with(|| WifiNetwork {
                            ssid: ssid.clone(),
                            signal: parsed,
                            secured: current_secured,
                        });
                        if parsed > entry.signal {
                            entry.signal = parsed;
                        }
                        entry.secured = current_secured;
                    }
                }
            }
        }

        let mut networks: Vec<WifiNetwork> = map.into_values().collect();
        networks.sort_by(|a, b| {
            let a_conn = connected_ssid.as_deref() == Some(a.ssid.as_str());
            let b_conn = connected_ssid.as_deref() == Some(b.ssid.as_str());
            b_conn
                .cmp(&a_conn)
                .then_with(|| b.signal.cmp(&a.signal))
                .then_with(|| a.ssid.to_lowercase().cmp(&b.ssid.to_lowercase()))
        });

        Ok(WifiState {
            enabled,
            connected_ssid,
            networks,
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Wi-Fi scanning is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn set_wifi_enabled(enabled: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let admin_state = if enabled {
            "admin=ENABLED"
        } else {
            "admin=DISABLED"
        };
        let out = run_hidden_command(
            "netsh",
            &["interface", "set", "interface", "Wi-Fi", admin_state],
        )?;
        if out.status.success() {
            return Ok(());
        }

        let ps_cmd = if enabled {
            "Enable-NetAdapter -Name 'Wi-Fi*' -Confirm:$false -ErrorAction Stop"
        } else {
            "Disable-NetAdapter -Name 'Wi-Fi*' -Confirm:$false -ErrorAction Stop"
        };
        let ps_out = run_hidden_command("powershell", &["-NoProfile", "-Command", ps_cmd])?;
        if ps_out.status.success() {
            return Ok(());
        }

        let stderr = format!(
            "{} {}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&ps_out.stderr)
        )
        .to_lowercase();

        if stderr.contains("elevation")
            || stderr.contains("access is denied")
            || stderr.contains("requires")
            || stderr.contains("permission")
        {
            return Err("Administrator permission is required to toggle Wi-Fi.".to_string());
        }

        Err("Could not toggle Wi-Fi adapter. Use More Wi-Fi settings.".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Wi-Fi control is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn connect_wifi(ssid: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let trimmed = ssid.trim();
        if trimmed.is_empty() {
            return Err("SSID cannot be empty.".to_string());
        }
        let name_arg = format!("name={trimmed}");
        let out = run_hidden_command("netsh", &["wlan", "connect", &name_arg])?;
        if out.status.success() {
            return Ok(());
        }
        let msg = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let err_msg = if msg.is_empty() {
            "Could not connect. Save this network in Wi-Fi settings first.".to_string()
        } else {
            msg
        };
        Err(err_msg)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Wi-Fi connecting is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn get_battery_status() -> BatteryStatus {
    #[cfg(target_os = "windows")]
    {
        let mut status = SystemPowerStatus {
            ac_line_status: 255,
            battery_flag: 255,
            battery_life_percent: 255,
            system_status_flag: 0,
            battery_life_time: u32::MAX,
            battery_full_life_time: u32::MAX,
        };
        let ok = unsafe { GetSystemPowerStatus(&mut status) };
        if ok != 0 {
            let no_battery = (status.battery_flag & 128) != 0 || status.battery_flag == 255;
            let has_battery = !no_battery && status.battery_life_percent <= 100;
            let is_charging = status.ac_line_status == 1 || (status.battery_flag & 8) != 0;
            return BatteryStatus {
                percentage: if has_battery {
                    status.battery_life_percent
                } else {
                    0
                },
                is_charging,
                has_battery,
            };
        }
    }

    BatteryStatus {
        percentage: 0,
        is_charging: false,
        has_battery: false,
    }
}

#[derive(Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct BatteryStatusEvent {
    percent: u8,
    is_charging: bool,
    is_full: bool,
}

#[derive(Serialize, Clone)]
struct ConnectivityEventPayload {
    kind: &'static str,
    connected: bool,
    name: String,
}

#[cfg(target_os = "windows")]
fn query_active_wifi_ssid() -> Option<String> {
    let iface_out = run_hidden_command("netsh", &["wlan", "show", "interfaces"]).ok()?;
    let iface_text = String::from_utf8_lossy(&iface_out.stdout);
    let mut is_connected = false;

    for line in iface_text.lines() {
        let trimmed = line.trim();
        if let Some((key, val)) = trimmed.split_once(':') {
            let k = key.trim().to_lowercase();
            let v = val.trim();
            if k == "state" {
                is_connected = v.eq_ignore_ascii_case("connected");
            } else if k == "ssid" && is_connected && !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn query_active_wifi_ssid() -> Option<String> {
    None
}

#[cfg(target_os = "windows")]
fn query_connected_bt_names() -> std::collections::HashSet<String> {
    let mut connected = std::collections::HashSet::new();
    let ps_script = concat!(
        "$ErrorActionPreference='SilentlyContinue'; ",
        "$devs = Get-PnpDevice -Class Bluetooth -Status OK | ",
        "Where-Object { $_.InstanceId -like 'BTHENUM\\DEV_*' -or $_.InstanceId -like 'BTHLE\\DEV_*' }; ",
        "$out = @(); ",
        "foreach ($d in $devs) { ",
        "  $p = Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{83DA6326-97A6-4088-9453-A1923F573B29} 15'; ",
        "  if ($p -and $p.Data -eq $true -and $d.FriendlyName) { $out += $d.FriendlyName.Trim() } ",
        "}; ",
        "$out | Select-Object -Unique | ConvertTo-Json -Compress"
    );

    let Ok(out) = run_hidden_command("powershell", &["-NoProfile", "-Command", ps_script]) else {
        return connected;
    };
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if text.is_empty() {
        return connected;
    }

    let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else {
        return connected;
    };

    let push_name = |raw: &str, set: &mut std::collections::HashSet<String>| {
        let name = raw.trim();
        if !name.is_empty() && !is_generic_bt_system_device(name) {
            set.insert(name.to_string());
        }
    };

    match json {
        serde_json::Value::String(s) => push_name(&s, &mut connected),
        serde_json::Value::Array(arr) => {
            for item in arr {
                if let Some(s) = item.as_str() {
                    push_name(s, &mut connected);
                }
            }
        }
        _ => {}
    }

    connected
}

#[cfg(not(target_os = "windows"))]
fn query_connected_bt_names() -> std::collections::HashSet<String> {
    std::collections::HashSet::new()
}

fn spawn_battery_monitor(app_handle: tauri::AppHandle) {
    thread::spawn(move || {
        let mut last: Option<BatteryStatusEvent> = None;

        loop {
            let status = get_battery_status();
            let percent = if status.has_battery {
                status.percentage.min(100)
            } else {
                0
            };
            let is_charging = status.has_battery && status.is_charging;
            let event = BatteryStatusEvent {
                percent,
                is_charging,
                is_full: status.has_battery && percent >= 100,
            };

            if last.as_ref() != Some(&event) {
                let _ = app_handle.emit_to("main", "battery-status", event.clone());
                last = Some(event);
            }

            thread::sleep(Duration::from_secs(3));
        }
    });
}

fn spawn_connectivity_monitor(app_handle: tauri::AppHandle) {
    thread::spawn(move || {
        // Seed initial state silently so startup doesn't emit fake connect alerts.
        let mut prev_wifi: Option<String> = query_active_wifi_ssid();
        let mut prev_bt = query_connected_bt_names();

        loop {
            thread::sleep(Duration::from_secs(4));

            // 1. Check Wi-Fi SSID transitions
            let curr_wifi = query_active_wifi_ssid();
            if curr_wifi != prev_wifi {
                if let Some(old_ssid) = prev_wifi.take() {
                    let _ = app_handle.emit_to(
                        "main",
                        "connectivity-event",
                        ConnectivityEventPayload {
                            kind: "wifi",
                            connected: false,
                            name: old_ssid,
                        },
                    );
                }
                if let Some(new_ssid) = curr_wifi.clone() {
                    let _ = app_handle.emit_to(
                        "main",
                        "connectivity-event",
                        ConnectivityEventPayload {
                            kind: "wifi",
                            connected: true,
                            name: new_ssid,
                        },
                    );
                }
                prev_wifi = curr_wifi;
            }

            // 2. Check Bluetooth device connect/disconnect transitions
            let curr_bt = query_connected_bt_names();
            for name in curr_bt.difference(&prev_bt) {
                let _ = app_handle.emit_to(
                    "main",
                    "connectivity-event",
                    ConnectivityEventPayload {
                        kind: "bluetooth",
                        connected: true,
                        name: name.clone(),
                    },
                );
            }
            for name in prev_bt.difference(&curr_bt) {
                let _ = app_handle.emit_to(
                    "main",
                    "connectivity-event",
                    ConnectivityEventPayload {
                        kind: "bluetooth",
                        connected: false,
                        name: name.clone(),
                    },
                );
            }
            prev_bt = curr_bt;
        }
    });
}

#[tauri::command]
async fn get_user_profile(state: State<'_, ProfileCacheState>) -> Result<UserProfile, String> {
    if let Ok(guard) = state.0.lock() {
        if let Some(cached) = guard.as_ref() {
            return Ok(cached.clone());
        }
    }

    let profile = fetch_user_profile_uncached();

    if let Ok(mut guard) = state.0.lock() {
        *guard = Some(profile.clone());
    }

    Ok(profile)
}

fn fetch_user_profile_uncached() -> UserProfile {
    let fallback_username = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "User".to_string());

    #[cfg(target_os = "windows")]
    {
        let ps_script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$username = $env:USERNAME
$displayName = (Get-LocalUser -Name $username).FullName
if ([string]::IsNullOrWhiteSpace($displayName)) { $displayName = $username }

$email = $null
$crlKey = 'HKCU:\Software\Microsoft\IdentityCRL\UserExtendedProperties'
if (Test-Path $crlKey) {
  $sub = Get-ChildItem -Path $crlKey | Select-Object -First 1
  if ($sub -and $sub.PSChildName -match '@') { $email = $sub.PSChildName }
}
if (-not $email) {
  $upn = (whoami /upn 2>$null)
  if ($upn -and $upn -match '@') { $email = $upn.Trim() }
}

$avatarDataUrl = $null
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$picPath = $null
if ($sid) {
  $regPic = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AccountPicture\Users\$sid"
  if (Test-Path $regPic) {
    $props = Get-ItemProperty -Path $regPic
    foreach ($k in @('Image192', 'Image96', 'Image448', 'Image240', 'Image40')) {
      $val = $props.$k
      if ($val -and (Test-Path $val)) { $picPath = $val; break }
    }
  }
}
if (-not $picPath) {
  foreach ($candidate in @(
    "C:\ProgramData\Microsoft\User Account Pictures\$username.png",
    "C:\ProgramData\Microsoft\User Account Pictures\$username.jpg"
  )) {
    if (Test-Path $candidate) { $picPath = $candidate; break }
  }
}
if ($picPath -and (Test-Path $picPath)) {
  try {
    $bytes = [System.IO.File]::ReadAllBytes($picPath)
    if ($bytes.Length -gt 0 -and $bytes.Length -lt 2097152) {
      $ext = [System.IO.Path]::GetExtension($picPath).ToLower()
      $mime = switch ($ext) {
        '.png' { 'image/png' }
        '.bmp' { 'image/bmp' }
        default { 'image/jpeg' }
      }
      $b64 = [Convert]::ToBase64String($bytes)
      $avatarDataUrl = "data:$mime;base64,$b64"
    }
  } catch {}
}

[PSCustomObject]@{
  username = $username
  display_name = $displayName
  email = $email
  avatar_base64 = $avatarDataUrl
} | ConvertTo-Json -Compress
"#;

        if let Ok(out) = run_hidden_command("powershell", &["-NoProfile", "-Command", ps_script]) {
            let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                let username = json
                    .get("username")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or(&fallback_username)
                    .to_string();
                let display_name = json
                    .get("display_name")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or(&username)
                    .to_string();
                let email = json
                    .get("email")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                let avatar_base64 = json
                    .get("avatar_base64")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| s.starts_with("data:image/"));
                let account_type = if email.is_some() {
                    "Microsoft Account".to_string()
                } else {
                    "Local Account".to_string()
                };

                return UserProfile {
                    display_name,
                    username,
                    email,
                    account_type,
                    avatar_base64,
                };
            }
        }
    }

    UserProfile {
        display_name: fallback_username.clone(),
        username: fallback_username,
        email: None,
        account_type: "Local Account".to_string(),
        avatar_base64: None,
    }
}

#[tauri::command]
fn read_clipboard_text() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        unsafe {
            if OpenClipboard(0) == 0 {
                return Ok(String::new());
            }
            let handle = GetClipboardData(CF_UNICODETEXT);
            let result = if handle == 0 {
                String::new()
            } else {
                let ptr = GlobalLock(handle);
                if ptr.is_null() {
                    String::new()
                } else {
                    let mut len = 0usize;
                    while len < 1_048_576 && *ptr.add(len) != 0 {
                        len += 1;
                    }
                    let slice = std::slice::from_raw_parts(ptr, len);
                    let text = String::from_utf16_lossy(slice);
                    GlobalUnlock(handle);
                    text
                }
            };
            CloseClipboard();
            Ok(result)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(String::new())
    }
}

#[tauri::command]
fn lock_workstation() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let ok = unsafe { LockWorkStation() };
        if ok != 0 {
            Ok(())
        } else {
            Err("Failed to lock workstation.".to_string())
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Lock screen is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn get_system_about_info(
    app: tauri::AppHandle,
    sys_state: State<'_, SystemMonitorState>,
    link_state: State<'_, link_server::LinkServerState>,
) -> SystemAboutInfo {
    let app_version = app.package_info().version.to_string();
    let arch = std::env::consts::ARCH.to_string();

    let raw_os = System::long_os_version()
        .or_else(System::os_version)
        .unwrap_or_else(|| std::env::consts::OS.to_string());
    let os_name = raw_os.trim().to_string();

    let hostname = System::host_name()
        .or_else(|| std::env::var("COMPUTERNAME").ok())
        .unwrap_or_else(|| "Unknown PC".to_string());

    let (cpu_name, total_ram_gb) = {
        let mut cpu = String::new();
        let mut ram_gb = 0.0;
        if let Ok(mut sys) = sys_state.0.lock() {
            sys.refresh_memory();
            if sys.cpus().is_empty() {
                sys.refresh_cpu_all();
            }
            if let Some(first) = sys.cpus().first() {
                cpu = shorten_cpu_name(first.brand());
            }
            ram_gb = ((sys.total_memory() as f64 / 1_073_741_824.0) * 10.0).round() / 10.0;
        }
        if cpu.is_empty() {
            cpu = "Unknown CPU".to_string();
        }
        (cpu, ram_gb)
    };

    let webview_version = tauri::webview_version()
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "WebView2 Runtime".to_string());

    let link_server_port = link_state.current_port();
    let loopback = std::net::SocketAddr::from(([127, 0, 0, 1], link_server_port));
    let link_server_running =
        std::net::TcpStream::connect_timeout(&loopback, Duration::from_millis(80)).is_ok();

    SystemAboutInfo {
        app_version,
        os_name,
        arch,
        hostname,
        cpu_name,
        total_ram_gb,
        webview_version,
        link_server_running,
        link_server_port,
    }
}

fn shorten_cpu_name(brand: &str) -> String {
    let cleaned = brand
        .replace("(R)", "")
        .replace("(TM)", "")
        .replace("CPU", "")
        .replace("with Radeon Graphics", "")
        .replace("12th Gen ", "")
        .replace("13th Gen ", "")
        .replace("14th Gen ", "");
    let compact = cleaned
        .split_whitespace()
        .take(5)
        .collect::<Vec<_>>()
        .join(" ");
    let trimmed = compact.split('@').next().unwrap_or(&compact).trim();
    if trimmed.is_empty() {
        brand.trim().to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
fn is_autostart_enabled() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let out = run_hidden_command(
            "reg",
            &[
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "Auralis",
            ],
        );
        return match out {
            Ok(res) => Ok(res.status.success()),
            Err(_) => Ok(false),
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("Could not resolve executable path: {e}"))?;
            let cmd_value = format!("\"{}\" --autostart", exe.to_string_lossy());
            let out = run_hidden_command(
                "reg",
                &[
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "Auralis",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &cmd_value,
                    "/f",
                ],
            )?;
            if !out.status.success() {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                return Err(if err.is_empty() {
                    "Could not register Auralis for Windows startup.".to_string()
                } else {
                    err
                });
            }
        } else {
            let _ = run_hidden_command(
                "reg",
                &[
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "Auralis",
                    "/f",
                ],
            );
        }
        return is_autostart_enabled();
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Err("Windows startup registration is only supported on Windows.".to_string())
    }
}

#[cfg(target_os = "windows")]
fn find_first_audio_in_music_dir() -> Option<std::path::PathBuf> {
    let profile = std::env::var("USERPROFILE").ok()?;
    let music_dir = std::path::PathBuf::from(profile).join("Music");
    if !music_dir.is_dir() {
        return None;
    }

    let is_audio = |p: &std::path::Path| -> bool {
        p.extension()
            .and_then(|e| e.to_str())
            .map(|ext| {
                matches!(
                    ext.to_ascii_lowercase().as_str(),
                    "mp3" | "wav" | "m4a" | "flac"
                )
            })
            .unwrap_or(false)
    };

    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&music_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && is_audio(&path) {
                candidates.push(path);
            } else if path.is_dir() {
                if let Ok(sub) = std::fs::read_dir(&path) {
                    for sub_entry in sub.flatten() {
                        let sp = sub_entry.path();
                        if sp.is_file() && is_audio(&sp) {
                            candidates.push(sp);
                        }
                    }
                }
            }
        }
    }

    candidates.sort();
    candidates.into_iter().next()
}

#[tauri::command]
async fn play_fallback_media() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as SessionManager;
        use windows::Win32::Foundation::S_OK;
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

        // 1. Priority 1: Resume any active or paused Windows SMTC media session.
        let resumed = unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _guard = ComGuard(hr == S_OK || hr.0 == 1);

            if let Ok(op) = SessionManager::RequestAsync() {
                if let Ok(manager) = op.get() {
                    if let Some(session) = pick_preferred_media_session(&manager)
                        .or_else(|| {
                            manager
                                .GetSessions()
                                .ok()
                                .and_then(|list| list.into_iter().next())
                        })
                    {
                        if let Ok(play_op) = session.TryPlayAsync() {
                            if play_op.get().unwrap_or(false) {
                                true
                            } else if let Ok(tog_op) = session.TryTogglePlayPauseAsync() {
                                tog_op.get().unwrap_or(false)
                            } else {
                                false
                            }
                        } else if let Ok(tog_op) = session.TryTogglePlayPauseAsync() {
                            tog_op.get().unwrap_or(false)
                        } else {
                            false
                        }
                    } else {
                        false
                    }
                } else {
                    false
                }
            } else {
                false
            }
        };

        if resumed {
            return Ok("resumed".to_string());
        }

        // 2. Priority 2: Launch installed music app (Spotify desktop or Store URI / YouTube Music).
        if let Ok(appdata) = std::env::var("APPDATA") {
            let spotify_exe = std::path::PathBuf::from(&appdata)
                .join("Spotify")
                .join("Spotify.exe");
            if spotify_exe.exists() {
                if std::process::Command::new(&spotify_exe)
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .is_ok()
                {
                    return Ok("launched:Spotify".to_string());
                }
            }
        }
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let ytm_exe = std::path::PathBuf::from(&local_app)
                .join("Programs")
                .join("youtube-music")
                .join("YouTube Music.exe");
            if ytm_exe.exists() {
                if std::process::Command::new(&ytm_exe)
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .is_ok()
                {
                    return Ok("launched:YouTube Music".to_string());
                }
            }
        }

        // Check if Spotify URI scheme is registered (Microsoft Store Spotify).
        if let Ok(reg) = run_hidden_command("reg", &["query", r"HKCR\spotify"]) {
            if reg.status.success() && shell_execute_open("spotify:").is_ok() {
                return Ok("launched:Spotify".to_string());
            }
        }

        // 3. Priority 3: Local audio file inside user's Music folder.
        if let Some(track_path) = find_first_audio_in_music_dir() {
            let name = track_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("local audio")
                .to_string();
            let path_str = track_path.to_string_lossy().to_string();
            if shell_execute_open(&path_str).is_ok() {
                return Ok(format!("local:{name}"));
            }
        }

        return Ok("none".to_string());
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok("none".to_string())
    }
}

#[tauri::command]
fn set_widgets_window_visible(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    visible: bool,
) -> Result<(), String> {
    if let Some(widgets) = app.get_webview_window("widgets") {
        let was_visible = widgets.is_visible().unwrap_or(false);
        if visible {
            if !was_visible {
                let _ = widgets.show();
                let _ = widgets.set_always_on_top(false);
                let _ = widgets.set_always_on_bottom(true);
                #[cfg(target_os = "windows")]
                pin_widgets_to_desktop(&widgets, &state.widgets_ignore_cursor);
            }
        } else {
            let _ = apply_widgets_ignore_cursor(&widgets, &state.widgets_ignore_cursor, true);
            let _ = widgets.hide();
        }
    }
    Ok(())
}

#[tauri::command]
async fn pick_receive_folder() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let selected = tokio::task::spawn_blocking(|| -> Result<Option<String>, String> {
            let ps_script = concat!(
                "Add-Type -AssemblyName System.Windows.Forms; ",
                "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog; ",
                "$dlg.Description = 'Select folder for received files'; ",
                "$dlg.ShowNewFolderButton = $true; ",
                "if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ",
                "  Write-Output $dlg.SelectedPath ",
                "}"
            );
            let out = run_hidden_command("powershell", &["-NoProfile", "-STA", "-Command", ps_script])?;
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        })
        .await
        .map_err(|e| format!("Folder picker failed: {e}"))??;
        return Ok(selected);
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Folder picker is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("Only http/https URLs are supported.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        shell_execute_open(trimmed)
    }
    #[cfg(not(target_os = "windows"))]
    {
        open_url_windows(trimmed)
    }
}

#[tauri::command]
fn open_file_location(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = std::path::PathBuf::from(path.trim());
        if p.exists() {
            let arg = if p.is_file() {
                format!("/select,\"{}\"", p.to_string_lossy())
            } else {
                format!("\"{}\"", p.to_string_lossy())
            };
            std::process::Command::new("explorer")
                .raw_arg(arg)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
            return Ok(());
        } else if let Some(parent) = p.parent() {
            if parent.exists() {
                std::process::Command::new("explorer")
                    .arg(parent)
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Failed to open folder: {e}"))?;
                return Ok(());
            }
        }
        return Err("File location no longer exists.".to_string());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Not supported on this platform.".to_string())
    }
}

#[tauri::command]
fn open_app_data_folder(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .or_else(|_| app.path().app_local_data_dir())
        .map_err(|e| format!("Could not resolve app data directory: {e}"))?;

    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create app data directory: {e}"))?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = dir;
        Err("Open App Data Folder is only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn open_system_uri(uri: String) -> Result<(), String> {
    let trimmed = uri.trim();
    let allowed = trimmed.starts_with("ms-settings:")
        || trimmed.starts_with("ms-phone:")
        || trimmed.starts_with("mailto:")
        || trimmed.starts_with("spotify:")
        || trimmed.starts_with("https://github.com/abinand705")
        || trimmed.starts_with("https://open.spotify.com/")
        || trimmed.starts_with("https://soundcloud.com/")
        || trimmed.starts_with("https://music.youtube.com/")
        || trimmed.starts_with("https://www.google.com/search?");
    if !allowed {
        return Err(format!("Unsupported system URI: {trimmed}"));
    }

    #[cfg(target_os = "windows")]
    {
        shell_execute_open(trimmed)
    }
    #[cfg(not(target_os = "windows"))]
    {
        open_url_windows(trimmed)
    }
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(target_os = "windows")]
fn shell_execute_open(target: &str) -> Result<(), String> {
    let op = to_wide_null("open");
    let file = to_wide_null(target);
    let rc = unsafe {
        ShellExecuteW(
            0,
            op.as_ptr(),
            file.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOW,
        )
    };
    if rc > 32 {
        Ok(())
    } else {
        // Fallback to explorer.exe if ShellExecuteW returns a shell error code.
        std::process::Command::new("explorer.exe")
            .arg(target)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to open {target}: {e}"))
    }
}

fn collect_start_menu_apps(dir: &std::path::Path, out: &mut Vec<SearchResult>, depth: u8) {
    if depth > 4 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_start_menu_apps(&path, out, depth + 1);
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if ext != "lnk" && ext != "url" {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let title = stem.trim().to_string();
        if title.is_empty() {
            continue;
        }
        let lower = title.to_lowercase();
        if lower.contains("uninstall")
            || lower.contains("readme")
            || lower.contains("release notes")
            || lower.contains("documentation")
        {
            continue;
        }
        let path_str = path.to_string_lossy().to_string();
        out.push(SearchResult {
            id: format!("app:{path_str}"),
            title,
            subtitle: if ext == "url" {
                "Shortcut".to_string()
            } else {
                "Application".to_string()
            },
            path: path_str,
            kind: "app".to_string(),
        });
    }
}

fn load_installed_apps_index() -> Vec<SearchResult> {
    let mut apps: Vec<SearchResult> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut roots: Vec<std::path::PathBuf> = Vec::new();

    if let Ok(pd) = std::env::var("PROGRAMDATA") {
        roots.push(
            std::path::PathBuf::from(pd)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs"),
        );
    }
    if let Ok(ad) = std::env::var("APPDATA") {
        roots.push(
            std::path::PathBuf::from(ad)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs"),
        );
    }

    for root in roots {
        if root.exists() {
            collect_start_menu_apps(&root, &mut apps, 0);
        }
    }

    apps.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    apps.retain(|item| seen.insert(item.title.to_lowercase()));
    apps
}

fn collect_matching_files(
    dir: &std::path::Path,
    source_label: &str,
    query_lower: &str,
    depth: u8,
    max_results: usize,
    out: &mut Vec<(u8, SearchResult)>,
) {
    if depth > 2 || out.len() >= max_results * 3 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name_os) = path.file_name() else {
            continue;
        };
        let name = name_os.to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let name_lower = name.to_lowercase();
        if matches!(
            name_lower.as_str(),
            "node_modules" | "target" | "dist" | "build" | "__pycache__" | "desktop.ini"
        ) {
            continue;
        }

        let is_dir = path.is_dir();
        if name_lower.contains(query_lower) {
            let score = if name_lower.starts_with(query_lower) {
                0
            } else {
                1
            };
            let path_str = path.to_string_lossy().to_string();
            let parent_name = path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or(source_label);
            out.push((
                score,
                SearchResult {
                    id: format!("fs:{path_str}"),
                    title: name,
                    subtitle: format!("In {parent_name}"),
                    path: path_str,
                    kind: if is_dir {
                        "folder".to_string()
                    } else {
                        "file".to_string()
                    },
                },
            ));
        }

        if is_dir && depth < 2 {
            collect_matching_files(
                &path,
                source_label,
                query_lower,
                depth + 1,
                max_results,
                out,
            );
        }
    }
}

#[tauri::command]
fn search_system(
    query: String,
    app_cache: State<'_, AppIndexCache>,
) -> Result<Vec<SearchResult>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let query_lower = trimmed.to_lowercase();

    // 1. Search cached Start Menu apps (instant after first index load).
    let apps_snapshot = {
        let mut guard = app_cache
            .0
            .lock()
            .map_err(|_| "Failed to lock app search cache.".to_string())?;
        if guard.is_none() {
            *guard = Some(load_installed_apps_index());
        }
        guard.clone().unwrap_or_default()
    };

    let mut matched_apps: Vec<(u8, SearchResult)> = apps_snapshot
        .into_iter()
        .filter_map(|app| {
            let lower = app.title.to_lowercase();
            if lower.starts_with(&query_lower) {
                Some((0, app))
            } else if lower.contains(&query_lower) {
                Some((1, app))
            } else {
                None
            }
        })
        .collect();
    matched_apps.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.title.len().cmp(&b.1.title.len()))
    });

    let mut results: Vec<SearchResult> = matched_apps
        .into_iter()
        .take(6)
        .map(|(_, item)| item)
        .collect();

    // 2. Quick filename match inside Desktop, Documents, and Downloads (capped at 8).
    const MAX_FILES: usize = 8;
    let mut file_roots: Vec<(&str, std::path::PathBuf)> = Vec::new();
    let mut seen_roots: std::collections::HashSet<std::path::PathBuf> =
        std::collections::HashSet::new();

    if let Ok(profile) = std::env::var("USERPROFILE") {
        let base = std::path::PathBuf::from(&profile);
        let candidates = [
            ("Desktop", base.join("Desktop")),
            ("Desktop", base.join("OneDrive").join("Desktop")),
            ("Documents", base.join("Documents")),
            ("Documents", base.join("OneDrive").join("Documents")),
            ("Downloads", base.join("Downloads")),
        ];
        for (label, path) in candidates {
            if path.exists() && seen_roots.insert(path.clone()) {
                file_roots.push((label, path));
            }
        }
    }

    let mut matched_files: Vec<(u8, SearchResult)> = Vec::new();
    let mut seen_paths: std::collections::HashSet<String> = std::collections::HashSet::new();
    for (label, root) in file_roots {
        collect_matching_files(&root, label, &query_lower, 0, MAX_FILES, &mut matched_files);
    }

    matched_files.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.title.to_lowercase().cmp(&b.1.title.to_lowercase()))
    });
    for (_, item) in matched_files {
        if seen_paths.insert(item.path.to_lowercase()) {
            results.push(item);
            if results.iter().filter(|r| r.kind != "app").count() >= MAX_FILES {
                break;
            }
        }
    }

    Ok(results)
}

#[tauri::command]
fn open_search_result(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Empty path.".to_string());
    }
    if trimmed.starts_with("https://www.google.com/search?") {
        return open_system_uri(trimmed.to_string());
    }
    let fs_path = std::path::Path::new(trimmed);
    if !fs_path.exists() {
        return Err(format!("Path no longer exists: {trimmed}"));
    }

    #[cfg(target_os = "windows")]
    {
        shell_execute_open(trimmed)
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to open {trimmed}: {e}"))
    }
}

async fn reverse_geocode_nominatim(
    client: &reqwest::Client,
    lat: f64,
    lon: f64,
) -> Option<String> {
    let url = format!(
        "https://nominatim.openstreetmap.org/reverse?format=json&lat={lat:.6}&lon={lon:.6}&zoom=14&addressdetails=1"
    );
    let resp = client.get(&url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.text().await.ok()?;
    let json = serde_json::from_str::<serde_json::Value>(&body).ok()?;
    let addr = json.get("address")?;

    let pick = ["town", "city", "suburb", "village", "municipality", "county"]
        .iter()
        .find_map(|key| {
            addr.get(*key)
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
        });

    pick.map(|s| s.to_string())
}

#[cfg(target_os = "windows")]
fn query_windows_geocoordinate() -> Option<(f64, f64)> {
    // Uses Windows Location Services via .NET GeoCoordinateWatcher without visible console windows.
    let ps_script = concat!(
        "$ErrorActionPreference='SilentlyContinue'; ",
        "Add-Type -AssemblyName System.Device; ",
        "$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High); ",
        "$w.Start(); ",
        "$deadline = (Get-Date).AddSeconds(10); ",
        "while (($w.Status -ne 'Ready') -and ($w.Permission -ne 'Denied') -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 150 }; ",
        "$coord = $w.Position.Location; ",
        "$w.Stop(); ",
        "$w.Dispose(); ",
        "if ($coord -and (-not $coord.IsUnknown)) { ",
        "  @{ lat = $coord.Latitude; lon = $coord.Longitude } | ConvertTo-Json -Compress ",
        "}"
    );

    let out = run_hidden_command("powershell", &["-NoProfile", "-Command", ps_script]).ok()?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if text.is_empty() {
        return None;
    }

    let json = serde_json::from_str::<serde_json::Value>(&text).ok()?;
    let lat = json.get("lat").and_then(|v| v.as_f64())?;
    let lon = json.get("lon").and_then(|v| v.as_f64())?;
    if !lat.is_finite() || !lon.is_finite() || (lat == 0.0 && lon == 0.0) {
        return None;
    }
    Some((lat, lon))
}

#[cfg(not(target_os = "windows"))]
fn query_windows_geocoordinate() -> Option<(f64, f64)> {
    None
}

#[tauri::command]
async fn get_real_location(
    lat: Option<f64>,
    lon: Option<f64>,
) -> Result<RealLocationResult, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("AuralisDesktop/1.0.1")
        .build()
        .map_err(|e| format!("Network client error: {e}"))?;

    // 1. Native coordinates (passed from WebView2 Geolocation or queried via Windows Location Services).
    let native_coords = match (lat, lon) {
        (Some(la), Some(lo))
            if la.is_finite() && lo.is_finite() && (la.abs() > 0.0001 || lo.abs() > 0.0001) =>
        {
            Some((la, lo))
        }
        _ => tokio::task::spawn_blocking(query_windows_geocoordinate)
            .await
            .ok()
            .flatten(),
    };

    if let Some((gps_lat, gps_lon)) = native_coords {
        let city = reverse_geocode_nominatim(&client, gps_lat, gps_lon)
            .await
            .unwrap_or_else(|| format!("{gps_lat:.2}, {gps_lon:.2}"));

        return Ok(RealLocationResult {
            lat: gps_lat,
            lon: gps_lon,
            city,
            source: "gps",
        });
    }

    // 2. Fallback — IP geolocation (only when Windows Location is off/denied/unavailable).
    if let Ok(resp) = client.get("https://ipapi.co/json/").send().await {
        if resp.status().is_success() {
            if let Ok(body) = resp.text().await {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                    let city_raw = json
                        .get("city")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    let region_code = json
                        .get("region_code")
                        .and_then(|v| v.as_str())
                        .or_else(|| json.get("country_code").and_then(|v| v.as_str()))
                        .unwrap_or("")
                        .trim();
                    let ip_lat = json.get("latitude").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let ip_lon = json.get("longitude").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    if !city_raw.is_empty() && (ip_lat != 0.0 || ip_lon != 0.0) {
                        let formatted = if !region_code.is_empty() {
                            format!("{city_raw}, {region_code}")
                        } else {
                            city_raw.to_string()
                        };
                        return Ok(RealLocationResult {
                            lat: ip_lat,
                            lon: ip_lon,
                            city: formatted,
                            source: "ip",
                        });
                    }
                }
            }
        }
    }

    // Secondary IP fallback: ipwho.is.
    let resp = client
        .get("https://ipwho.is/")
        .send()
        .await
        .map_err(|e| format!("Could not reach location service: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Location lookup failed (HTTP {}).",
            resp.status().as_u16()
        ));
    }
    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed reading location response: {e}"))?;
    let json = serde_json::from_str::<serde_json::Value>(&body)
        .map_err(|_| "Invalid location response.".to_string())?;
    if !json
        .get("success")
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
    {
        return Err("Location service returned an unsuccessful response.".to_string());
    }
    let city_raw = json
        .get("city")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if city_raw.is_empty() {
        return Err("Location service did not return a city name.".to_string());
    }
    let region_code = json
        .get("region_code")
        .and_then(|v| v.as_str())
        .or_else(|| json.get("country_code").and_then(|v| v.as_str()))
        .unwrap_or("")
        .trim();
    let ip_lat = json.get("latitude").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let ip_lon = json.get("longitude").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let formatted = if !region_code.is_empty() {
        format!("{city_raw}, {region_code}")
    } else {
        city_raw.to_string()
    };

    Ok(RealLocationResult {
        lat: ip_lat,
        lon: ip_lon,
        city: formatted,
        source: "ip",
    })
}

#[tauri::command]
async fn fetch_current_location() -> Result<LocationResult, String> {
    let result = get_real_location(None, None).await?;
    Ok(LocationResult {
        city: result.city,
        latitude: result.lat,
        longitude: result.lon,
    })
}

#[cfg(target_os = "windows")]
struct EnumContext {
    self_pid: u32,
    handles: Vec<isize>,
}

#[cfg(target_os = "windows")]
extern "system" fn enum_visible_windows_proc(hwnd: isize, lparam: isize) -> i32 {
    unsafe {
        if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return 1;
        }

        // Skip owned helper/popup windows.
        if GetWindow(hwnd, GW_OWNER) != 0 {
            return 1;
        }

        // Skip tool windows.
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        if (ex_style & WS_EX_TOOLWINDOW) != 0 {
            return 1;
        }

        // Skip windows with empty titles.
        if GetWindowTextLengthW(hwnd) == 0 {
            return 1;
        }

        let ctx = &mut *(lparam as *mut EnumContext);

        // Skip Auralis's own windows (TopBar, Widgets, Settings).
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == ctx.self_pid {
            return 1;
        }

        // Skip Windows shell / desktop host windows.
        let mut class_buf = [0u16; 256];
        let len = GetClassNameW(hwnd, class_buf.as_mut_ptr(), class_buf.len() as i32);
        if len > 0 {
            let class_name = String::from_utf16_lossy(&class_buf[..len as usize]);
            if matches!(
                class_name.as_str(),
                "Shell_TrayWnd"
                    | "Shell_SecondaryTrayWnd"
                    | "Progman"
                    | "WorkerW"
                    | "Windows.UI.Core.CoreWindow"
            ) {
                return 1;
            }
        }

        ctx.handles.push(hwnd);
        1
    }
}

#[tauri::command]
fn toggle_show_desktop(
    app: tauri::AppHandle,
    state: State<'_, MinimizedWindows>,
) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let mut saved = state
            .0
            .lock()
            .map_err(|_| "Failed to lock minimized windows state.".to_string())?;

        // Restore previously minimized windows in reverse order for natural z-order.
        if !saved.is_empty() {
            let to_restore: Vec<isize> = saved.drain(..).collect();
            for hwnd in to_restore.into_iter().rev() {
                unsafe {
                    if IsWindow(hwnd) != 0 {
                        ShowWindow(hwnd, SW_RESTORE);
                    }
                }
            }
            return Ok(false);
        }

        // Otherwise enumerate and minimize all other visible top-level windows.
        let mut ctx = EnumContext {
            self_pid: std::process::id(),
            handles: Vec::new(),
        };

        unsafe {
            EnumWindows(
                enum_visible_windows_proc,
                (&mut ctx as *mut EnumContext) as isize,
            );

            for hwnd in &ctx.handles {
                ShowWindow(*hwnd, SW_MINIMIZE);
            }
        }

        *saved = ctx.handles;

        // Keep Auralis widgets visible and focused on Home.
        if let Some(widgets) = app.get_webview_window("widgets") {
            let _ = widgets.show();
            let _ = widgets.set_always_on_bottom(true);
        }

        Ok(true)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state);
        Ok(false)
    }
}

#[tauri::command]
fn focus_desktop(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(widgets) = app.get_webview_window("widgets") {
        let _ = widgets.show();
        let _ = widgets.set_focus();
        let _ = widgets.set_always_on_bottom(true);
    }
    Ok(())
}

#[tauri::command]
fn set_topbar_popover_open(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    open: bool,
    height: Option<f64>,
    is_search: Option<bool>,
) -> Result<(), String> {
    let search_mode = is_search.unwrap_or(false);
    state
        .topbar_search_open
        .store(open && search_mode, Ordering::SeqCst);
    state
        .topbar_popover_open
        .store(open && !search_mode, Ordering::SeqCst);
    if let Some(top_bar) = app.get_webview_window("main") {
        if let Ok(Some(monitor)) = top_bar.primary_monitor() {
            let scale = monitor.scale_factor();
            let size = monitor.size().to_logical::<f64>(scale);
            let default_h = if search_mode {
                TOP_BAR_SEARCH_HEIGHT
            } else {
                TOP_BAR_POPOVER_HEIGHT
            };
            let target_height = if open {
                height.unwrap_or(default_h).clamp(TOP_BAR_HEIGHT, 600.0)
            } else if state.topbar_transfer_active.load(Ordering::Relaxed)
                && state.topbar_expanded.load(Ordering::Relaxed)
            {
                TOP_BAR_TRANSFER_ROW_HEIGHT
            } else {
                TOP_BAR_HEIGHT
            };
            let _ = top_bar.set_size(LogicalSize::new(size.width, target_height));
        }
        if open {
            state.topbar_expanded.store(true, Ordering::SeqCst);
            let _ = apply_ignore_cursor_if_changed(&top_bar, &state.topbar_ignore_cursor, false);
        }
    }
    Ok(())
}

#[tauri::command]
fn set_dropzone_state(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    enabled: Option<bool>,
    active: Option<bool>,
    height: Option<f64>,
) -> Result<(), String> {
    if let Some(en) = enabled {
        state.topbar_dropzone_enabled.store(en, Ordering::SeqCst);
    }
    if let Some(act) = active {
        state.topbar_dropzone_active.store(act, Ordering::SeqCst);
        if let Some(top_bar) = app.get_webview_window("main") {
            if let Ok(Some(monitor)) = top_bar.primary_monitor() {
                let scale = monitor.scale_factor();
                let size = monitor.size().to_logical::<f64>(scale);
                let target_height = if act {
                    height
                        .unwrap_or(TOP_BAR_DROPZONE_HEIGHT)
                        .clamp(TOP_BAR_HEIGHT, 560.0)
                } else if state.topbar_popover_open.load(Ordering::Relaxed) {
                    TOP_BAR_POPOVER_HEIGHT
                } else if state.topbar_search_open.load(Ordering::Relaxed) {
                    TOP_BAR_SEARCH_HEIGHT
                } else if state.topbar_transfer_active.load(Ordering::Relaxed)
                    && state.topbar_expanded.load(Ordering::Relaxed)
                {
                    TOP_BAR_TRANSFER_ROW_HEIGHT
                } else {
                    TOP_BAR_HEIGHT
                };
                let _ = top_bar.set_size(LogicalSize::new(size.width, target_height));
            }
            if act {
                let _ =
                    apply_ignore_cursor_if_changed(&top_bar, &state.topbar_ignore_cursor, false);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn set_topbar_transfer_state(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    active: bool,
    expanded: Option<bool>,
) -> Result<(), String> {
    state.topbar_transfer_active.store(active, Ordering::SeqCst);
    if let Some(top_bar) = app.get_webview_window("main") {
        if let Ok(Some(monitor)) = top_bar.primary_monitor() {
            let scale = monitor.scale_factor();
            let size = monitor.size().to_logical::<f64>(scale);
            let is_exp = expanded.unwrap_or_else(|| state.topbar_expanded.load(Ordering::Relaxed));
            let target_height = if state.topbar_dropzone_active.load(Ordering::Relaxed) {
                return Ok(());
            } else if state.topbar_popover_open.load(Ordering::Relaxed) {
                TOP_BAR_POPOVER_HEIGHT
            } else if state.topbar_search_open.load(Ordering::Relaxed) {
                TOP_BAR_SEARCH_HEIGHT
            } else if active && is_exp {
                TOP_BAR_TRANSFER_ROW_HEIGHT
            } else {
                TOP_BAR_HEIGHT
            };
            let _ = top_bar.set_size(LogicalSize::new(size.width, target_height));
        }
    }
    Ok(())
}

#[tauri::command]
fn update_widgets_hit_regions(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    rects: Vec<WidgetHitRect>,
    edit_mode: bool,
) -> Result<(), String> {
    state.widgets_edit_mode.store(edit_mode, Ordering::SeqCst);
    if let Ok(mut guard) = state.widgets_rects.lock() {
        *guard = rects;
    }
    if let Some(widgets) = app.get_webview_window("widgets") {
        if edit_mode {
            let _ = apply_widgets_ignore_cursor(&widgets, &state.widgets_ignore_cursor, false);
        } else if let (Ok(cursor), Ok(win_pos), Ok(win_size)) = (
            widgets.cursor_position(),
            widgets.outer_position(),
            widgets.outer_size(),
        ) {
            let scale = widgets.scale_factor().unwrap_or(1.0);
            let local_x = (cursor.x - win_pos.x as f64) / scale;
            let local_y = (cursor.y - win_pos.y as f64) / scale;
            let max_w = (win_size.width as f64) / scale;
            let max_h = (win_size.height as f64) / scale;
            let hit = if local_x >= 0.0 && local_y >= 0.0 && local_x <= max_w && local_y <= max_h {
                state
                    .widgets_rects
                    .lock()
                    .ok()
                    .map(|rs| {
                        rs.iter().any(|r| {
                            local_x >= r.x
                                && local_x <= r.x + r.width
                                && local_y >= r.y
                                && local_y <= r.y + r.height
                        })
                    })
                    .unwrap_or(false)
            } else {
                false
            };
            let _ = apply_widgets_ignore_cursor(&widgets, &state.widgets_ignore_cursor, !hit);
        }
    }
    Ok(())
}

#[tauri::command]
fn set_shell_expanded(
    app: tauri::AppHandle,
    state: State<'_, OverlayState>,
    window_label: String,
    expanded: bool,
) -> Result<(), String> {
    match window_label.as_str() {
        "main" => {
            state.topbar_expanded.store(expanded, Ordering::SeqCst);
            if let Some(window) = app.get_webview_window("main") {
                apply_ignore_cursor_if_changed(&window, &state.topbar_ignore_cursor, !expanded)?;
            }
            Ok(())
        }
        other => Err(format!("Unsupported shell window label: {other}")),
    }
}

#[tauri::command]
fn get_system_stats(state: State<'_, SystemMonitorState>) -> SystemStats {
    let (cpu, ram) = match state.0.lock() {
        Ok(mut sys) => {
            sys.refresh_cpu_usage();
            sys.refresh_memory();

            let cpu_usage = sys.global_cpu_usage().clamp(0.0, 100.0);
            let total_mem = sys.total_memory();
            let ram_usage = if total_mem > 0 {
                ((sys.used_memory() as f64 / total_mem as f64) * 100.0).clamp(0.0, 100.0) as f32
            } else {
                0.0
            };
            (cpu_usage, ram_usage)
        }
        Err(_) => (0.0, 0.0),
    };

    let disks = Disks::new_with_refreshed_list();
    let primary_disk = disks
        .iter()
        .find(|d| {
            let mount = d.mount_point().to_string_lossy().to_uppercase();
            mount.starts_with("C:") || mount == "/"
        })
        .or_else(|| disks.iter().next());

    let storage = match primary_disk {
        Some(disk) if disk.total_space() > 0 => {
            let used = disk.total_space().saturating_sub(disk.available_space());
            ((used as f64 / disk.total_space() as f64) * 100.0).clamp(0.0, 100.0) as f32
        }
        _ => 0.0,
    };

    SystemStats {
        cpu: cpu.round(),
        ram: ram.round(),
        storage: storage.round(),
    }
}

#[cfg(target_os = "windows")]
fn open_url_windows(url: &str) -> Result<(), String> {
    std::process::Command::new("cmd")
        .args(["/C", "start", "", url])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to open URL: {e}"))
}

#[cfg(not(target_os = "windows"))]
fn open_url_windows(url: &str) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to open URL: {e}"))
}

#[tauri::command]
async fn open_settings_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        win.show().map_err(|e| e.to_string())?;
        win.unminimize().map_err(|e| e.to_string())?;
        win.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }

    tauri::WebviewWindowBuilder::new(
        &app,
        "settings",
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("Auralis Settings")
    .inner_size(880.0, 620.0)
    .min_inner_size(720.0, 500.0)
    .center()
    .decorations(true)
    .resizable(false)
    .maximizable(false)
    .minimizable(true)
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn launch_app(target: String) -> Result<(), String> {
    let trimmed = target.trim();

    match trimmed {
        "chrome.exe" | "browser" | "https://google.com" => open_url_windows("https://google.com"),
        "explorer.exe" => std::process::Command::new("explorer.exe")
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to open File Explorer: {e}")),
        "code" => {
            #[cfg(target_os = "windows")]
            {
                std::process::Command::new("cmd")
                    .args(["/C", "code"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map(|_| ())
                    .map_err(|e| format!("Failed to launch VS Code: {e}"))
            }
            #[cfg(not(target_os = "windows"))]
            {
                std::process::Command::new("code")
                    .spawn()
                    .map(|_| ())
                    .map_err(|e| format!("Failed to launch VS Code: {e}"))
            }
        }
        "wt.exe" => std::process::Command::new("wt.exe")
            .spawn()
            .or_else(|_| std::process::Command::new("powershell.exe").spawn())
            .map(|_| ())
            .map_err(|e| format!("Failed to launch Terminal: {e}")),
        "powershell.exe" => std::process::Command::new("powershell.exe")
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to launch PowerShell: {e}")),
        "notepad.exe" => std::process::Command::new("notepad.exe")
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Failed to launch Notes: {e}")),
        url if url.starts_with("https://") || url.starts_with("http://") => open_url_windows(url),
        other => Err(format!("Unsupported launch target: {other}")),
    }
}

#[cfg(target_os = "windows")]
extern "system" fn widgets_wndproc(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize {
    unsafe {
        // Block Windows Show Desktop / Win+D / 3-finger swipe down from minimizing widgets.
        if msg == WM_SYSCOMMAND && (wparam & 0xFFF0) == SC_MINIMIZE {
            return 0;
        }

        // Prevent Show Desktop transitions from hiding the widgets window.
        if msg == WM_WINDOWPOSCHANGING && lparam != 0 {
            let wp = &mut *(lparam as *mut WindowPos);
            wp.flags &= !SWP_HIDEWINDOW;
        }

        let orig = ORIG_WIDGETS_WNDPROC.load(Ordering::SeqCst);
        if orig != 0 {
            CallWindowProcW(orig, hwnd, msg, wparam, lparam)
        } else {
            0
        }
    }
}

#[cfg(target_os = "windows")]
extern "system" fn find_workerw_with_defview_proc(hwnd: isize, lparam: isize) -> i32 {
    unsafe {
        let defview_name = to_wide_null("SHELLDLL_DefView");
        let shell_view = FindWindowExW(hwnd, 0, defview_name.as_ptr(), std::ptr::null());
        if shell_view != 0 {
            *(lparam as *mut isize) = hwnd;
            return 0;
        }
        1
    }
}

#[cfg(target_os = "windows")]
fn find_desktop_host_hwnd() -> isize {
    unsafe {
        let progman_name = to_wide_null("Progman");
        let progman = FindWindowW(progman_name.as_ptr(), std::ptr::null());
        if progman != 0 {
            let defview_name = to_wide_null("SHELLDLL_DefView");
            if FindWindowExW(progman, 0, defview_name.as_ptr(), std::ptr::null()) != 0 {
                return progman;
            }
        }

        // Some Windows 10/11 desktop configurations host SHELLDLL_DefView inside a WorkerW.
        let mut found: isize = 0;
        EnumWindows(
            find_workerw_with_defview_proc,
            (&mut found as *mut isize) as isize,
        );
        if found != 0 {
            found
        } else {
            progman
        }
    }
}

fn apply_widgets_ignore_cursor(
    window: &WebviewWindow,
    cached: &AtomicBool,
    ignore: bool,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if let Ok(hwnd) = window.hwnd() {
            let raw = hwnd.0 as isize;
            unsafe {
                let ex_style = GetWindowLongPtrW(raw, GWL_EXSTYLE);
                let next_style = if ignore {
                    (ex_style | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW)
                        & !WS_EX_APPWINDOW
                } else {
                    (ex_style | WS_EX_TOOLWINDOW) & !(WS_EX_TRANSPARENT | WS_EX_APPWINDOW)
                };
                // Only flip the single WS_EX_TRANSPARENT bit when it actually differs.
                // Never call SWP_FRAMECHANGED, RedrawWindow, or hide/show here — and avoid
                // calling Tauri's set_ignore_cursor_events on top of SetWindowLongPtrW so
                // WebView2 never flashes/repaints all widgets simultaneously.
                if next_style != ex_style {
                    SetWindowLongPtrW(raw, GWL_EXSTYLE, next_style);
                }
            }
        }
        cached.store(ignore, Ordering::SeqCst);
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let previous = cached.load(Ordering::Relaxed);
        if previous == ignore {
            return Ok(());
        }
        window
            .set_ignore_cursor_events(ignore)
            .map_err(|e| format!("Failed to update widgets click-through: {e}"))?;
        cached.store(ignore, Ordering::SeqCst);
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn pin_widgets_to_desktop(widgets: &WebviewWindow, ignore_cursor_cache: &AtomicBool) {
    if let Ok(hwnd) = widgets.hwnd() {
        let raw = hwnd.0 as isize;
        let should_ignore = ignore_cursor_cache.load(Ordering::Relaxed);
        unsafe {
            // Preserve the cached WS_EX_TRANSPARENT state so pinning never desyncs hit-testing.
            let ex_style = GetWindowLongPtrW(raw, GWL_EXSTYLE);
            let next_style = if should_ignore {
                (ex_style | WS_EX_TOOLWINDOW | WS_EX_LAYERED | WS_EX_TRANSPARENT)
                    & !WS_EX_APPWINDOW
            } else {
                (ex_style | WS_EX_TOOLWINDOW) & !(WS_EX_TRANSPARENT | WS_EX_APPWINDOW)
            };
            SetWindowLongPtrW(raw, GWL_EXSTYLE, next_style);
            ignore_cursor_cache.store(should_ignore, Ordering::SeqCst);

            // Owner-parent to the desktop shell host (Progman / WorkerW holding SHELLDLL_DefView)
            // so Win+D / 3-finger swipe down keeps widgets above desktop icons & below normal apps.
            let desktop_host = find_desktop_host_hwnd();
            if desktop_host != 0 {
                SetWindowLongPtrW(raw, GWLP_HWNDPARENT, desktop_host);
            }

            // Subclass WndProc once to block SC_MINIMIZE and SWP_HIDEWINDOW.
            if ORIG_WIDGETS_WNDPROC.load(Ordering::SeqCst) == 0 {
                let prev =
                    SetWindowLongPtrW(raw, GWLP_WNDPROC, widgets_wndproc as *const () as isize);
                if prev != 0 {
                    ORIG_WIDGETS_WNDPROC.store(prev, Ordering::SeqCst);
                }
            }

            SetWindowPos(
                raw,
                HWND_BOTTOM,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

fn spawn_cursor_click_through_monitor(app_handle: tauri::AppHandle, overlay_state: OverlayState) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(HOVER_POLL_INTERVAL_MS));

        // Keep widgets restored and dynamically click-through outside widget bounds.
        if let Some(widgets) = app_handle.get_webview_window("widgets") {
            #[cfg(target_os = "windows")]
            if let Ok(hwnd) = widgets.hwnd() {
                let raw = hwnd.0 as isize;
                unsafe {
                    if IsIconic(raw) != 0 || IsWindowVisible(raw) == 0 {
                        ShowWindow(raw, SW_RESTORE);
                        ShowWindow(raw, SW_SHOWNOACTIVATE);
                        SetWindowPos(
                            raw,
                            HWND_BOTTOM,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        );
                    }
                }
            }

            let edit_mode = overlay_state.widgets_edit_mode.load(Ordering::Relaxed);
            let should_capture_widgets = if edit_mode {
                true
            } else if let (Ok(cursor), Ok(win_pos), Ok(win_size)) = (
                widgets.cursor_position(),
                widgets.outer_position(),
                widgets.outer_size(),
            ) {
                let scale = widgets.scale_factor().unwrap_or(1.0);
                let local_x = (cursor.x - win_pos.x as f64) / scale;
                let local_y = (cursor.y - win_pos.y as f64) / scale;
                let max_w = (win_size.width as f64) / scale;
                let max_h = (win_size.height as f64) / scale;
                if local_x < 0.0 || local_y < 0.0 || local_x > max_w || local_y > max_h {
                    false
                } else if let Ok(rects) = overlay_state.widgets_rects.lock() {
                    rects.iter().any(|r| {
                        local_x >= r.x
                            && local_x <= r.x + r.width
                            && local_y >= r.y
                            && local_y <= r.y + r.height
                    })
                } else {
                    false
                }
            } else {
                false
            };

            let _ = apply_widgets_ignore_cursor(
                &widgets,
                &overlay_state.widgets_ignore_cursor,
                !should_capture_widgets,
            );
        }

        // Skip notch hover triggers while hidden behind a fullscreen app.
        if overlay_state.is_fullscreen_hidden.load(Ordering::Relaxed) {
            continue;
        }

        // --- Top Bar / Notch (`main`) ---
        if let Some(top_bar) = app_handle.get_webview_window("main") {
            if let (Ok(cursor), Ok(Some(monitor))) =
                (top_bar.cursor_position(), top_bar.primary_monitor())
            {
                let scale = top_bar
                    .scale_factor()
                    .unwrap_or_else(|_| monitor.scale_factor());
                let mon_pos = monitor.position();
                let mon_size = monitor.size();

                let mon_left = mon_pos.x as f64;
                let mon_right = (mon_pos.x + mon_size.width as i32) as f64;
                let mon_top = mon_pos.y as f64;
                let center_x = mon_left + (mon_size.width as f64) / 2.0;

                let cx = cursor.x;
                let cy = cursor.y;
                let in_screen_x = cx >= mon_left && cx <= mon_right;

                let is_expanded = overlay_state.topbar_expanded.load(Ordering::Relaxed);
                let dropzone_enabled = overlay_state
                    .topbar_dropzone_enabled
                    .load(Ordering::Relaxed);
                let dropzone_active = overlay_state.topbar_dropzone_active.load(Ordering::Relaxed);

                #[cfg(target_os = "windows")]
                let is_dragging_lmb =
                    unsafe { (GetAsyncKeyState(VK_LBUTTON) as u16 & 0x8000) != 0 };
                #[cfg(not(target_os = "windows"))]
                let is_dragging_lmb = false;

                if dropzone_active {
                    let in_dropzone = (cx - center_x).abs() <= DROPZONE_HIT_HALF_WIDTH * scale
                        && cy >= mon_top
                        && cy <= mon_top + TOP_BAR_DROPZONE_HEIGHT * scale;
                    // While left mouse button is held (active drag), keep capture so drop succeeds.
                    let should_capture = is_dragging_lmb || in_dropzone;
                    let _ = apply_ignore_cursor_if_changed(
                        &top_bar,
                        &overlay_state.topbar_ignore_cursor,
                        !should_capture,
                    );
                } else if !is_expanded {
                    if dropzone_enabled && is_dragging_lmb {
                        // Unlock cursor capture silently while dragging a file over the notch
                        // so Windows OLE drag-and-drop triggers `onDragDropEvent` cleanly.
                        let in_magnet = (cx - center_x).abs() <= DROPZONE_MAGNET_HALF_WIDTH * scale
                            && cy >= mon_top
                            && cy <= mon_top + DROPZONE_MAGNET_HEIGHT * scale;
                        let _ = apply_ignore_cursor_if_changed(
                            &top_bar,
                            &overlay_state.topbar_ignore_cursor,
                            !in_magnet,
                        );
                    } else {
                        // Strictly reveal ONLY when cursor enters the centered notch bounding box.
                        let transfer_active =
                            overlay_state.topbar_transfer_active.load(Ordering::Relaxed);
                        let half_w = if transfer_active {
                            NOTCH_TRANSFER_HALF_WIDTH
                        } else {
                            NOTCH_HALF_WIDTH
                        };
                        let in_notch = (cx - center_x).abs() <= half_w * scale
                            && cy >= mon_top
                            && cy <= mon_top + NOTCH_HEIGHT * scale;

                        let _ = apply_ignore_cursor_if_changed(
                            &top_bar,
                            &overlay_state.topbar_ignore_cursor,
                            !in_notch,
                        );

                        if in_notch {
                            overlay_state.topbar_expanded.store(true, Ordering::SeqCst);
                            let _ = app_handle.emit_to("main", "topbar-reveal", ());
                        }
                    }
                } else {
                    let popover_open = overlay_state.topbar_popover_open.load(Ordering::Relaxed);
                    let search_open = overlay_state.topbar_search_open.load(Ordering::Relaxed);
                    let transfer_active =
                        overlay_state.topbar_transfer_active.load(Ordering::Relaxed);
                    let bar_bottom = mon_top + (TOP_BAR_HEIGHT + TOP_BAR_BUFFER_Y) * scale;
                    let in_expanded_bar = in_screen_x && cy >= mon_top && cy <= bar_bottom;
                    let in_popover = popover_open
                        && cx >= mon_right - POPOVER_HIT_WIDTH * scale
                        && cx <= mon_right
                        && cy >= mon_top
                        && cy <= mon_top + TOP_BAR_POPOVER_HEIGHT * scale;
                    let in_search = search_open
                        && (cx - center_x).abs() <= SEARCH_HIT_HALF_WIDTH * scale
                        && cy >= mon_top
                        && cy <= mon_top + TOP_BAR_SEARCH_HEIGHT * scale;
                    let in_transfer_row = transfer_active
                        && (cx - center_x).abs() <= TRANSFER_ROW_HIT_HALF_WIDTH * scale
                        && cy >= mon_top
                        && cy <= mon_top + TOP_BAR_TRANSFER_ROW_HEIGHT * scale;

                    let should_capture = in_expanded_bar || in_popover || in_search || in_transfer_row;
                    let was_ignoring = overlay_state.topbar_ignore_cursor.load(Ordering::Relaxed);
                    let _ = apply_ignore_cursor_if_changed(
                        &top_bar,
                        &overlay_state.topbar_ignore_cursor,
                        !should_capture,
                    );

                    // If the user re-entered during the 2-second hide delay, cancel collapse.
                    if should_capture && was_ignoring {
                        let _ = app_handle.emit_to("main", "topbar-reveal", ());
                    }
                }
            }
        }
    });
}

#[cfg(desktop)]
const DROPZONE_HOTKEY: &str = "CommandOrControl+Shift+U";

#[cfg(desktop)]
#[tauri::command]
fn set_dropzone_hotkey_enabled(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

    let hotkey: Shortcut = DROPZONE_HOTKEY
        .parse()
        .map_err(|e| format!("Invalid hotkey definition: {e}"))?;
    let gs = app.global_shortcut();

    if enabled {
        if !gs.is_registered(hotkey) {
            gs.register(hotkey)
                .map_err(|e| format!("Could not register Ctrl+Shift+U ({e})"))?;
        }
    } else if gs.is_registered(hotkey) {
        gs.unregister(hotkey)
            .map_err(|e| format!("Could not unregister Ctrl+Shift+U ({e})"))?;
    }
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
fn set_dropzone_hotkey_enabled(_app: tauri::AppHandle, _enabled: bool) -> Result<(), String> {
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut sys = System::new();
    sys.refresh_cpu_usage();
    sys.refresh_memory();

    let overlay_state = OverlayState::new();
    let monitor_state = overlay_state.clone();
    let fullscreen_state = overlay_state.clone();
    let link_state = link_server::LinkServerState::new();
    let link_setup_state = link_state.clone();

    let mut builder = tauri::Builder::default();

    // Register single-instance FIRST before any other plugin initializes.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // Only focus an existing window if the second launch wasn't a silent autostart.
            if !args
                .iter()
                .any(|arg| arg == "--silent" || arg == "--autostart")
            {
                if let Some(window) = app.get_webview_window("settings") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                } else if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        }));
    }

    builder = builder.plugin(tauri_plugin_clipboard_manager::init());
    builder = builder.plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::{Shortcut, ShortcutState};
        let target_hotkey: Option<Shortcut> = DROPZONE_HOTKEY.parse().ok();

        builder = builder.plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if target_hotkey.as_ref() == Some(shortcut) {
                        let _ = app.emit_to("main", "dropzone-send-clipboard-hotkey", ());
                    }
                })
                .build(),
        );
    }

    builder
        .manage(SystemMonitorState(Mutex::new(sys)))
        .manage(ProfileCacheState(Mutex::new(None)))
        .manage(MinimizedWindows(Mutex::new(Vec::new())))
        .manage(AppIndexCache(Mutex::new(None)))
        .manage(MediaThumbnailCache(Mutex::new(ThumbnailCache::default())))
        .manage(dropzone::DropZoneState::default())
        .manage(link_state)
        .manage(overlay_state)
        .invoke_handler(tauri::generate_handler![
            get_system_stats,
            get_system_about_info,
            is_autostart_enabled,
            set_autostart_enabled,
            play_fallback_media,
            open_app_data_folder,
            open_file_location,
            open_external_url,
            pick_receive_folder,
            set_widgets_window_visible,
            get_battery_status,
            get_volume_status,
            set_volume,
            toggle_mute,
            get_wifi_networks,
            set_wifi_enabled,
            connect_wifi,
            get_bluetooth_status,
            set_bluetooth_enabled,
            get_media_status,
            media_control,
            get_user_profile,
            get_notifications,
            fetch_calendar_events,
            fetch_current_location,
            get_real_location,
            search_system,
            open_search_result,
            dropzone::discover_localsend_devices,
            dropzone::check_paired_phone,
            dropzone::send_files_to_phone,
            dropzone::send_text_to_phone,
            dropzone::stop_qr_server,
            link_server::get_link_pairing_info,
            link_server::get_link_status,
            link_server::regenerate_link_token,
            link_server::set_link_auto_open_urls,
            link_server::set_receive_dir,
            link_server::get_default_receive_dir,
            link_server::get_download_app_qr,
            link_server::open_received_url,
            link_server::sync_todos_to_phone,
            link_server::sync_volume_to_phone,
            read_clipboard_text,
            set_dropzone_state,
            set_topbar_transfer_state,
            set_dropzone_hotkey_enabled,
            lock_workstation,
            toggle_show_desktop,
            set_hide_in_fullscreen,
            open_system_uri,
            focus_desktop,
            set_topbar_popover_open,
            update_widgets_hit_regions,
            launch_app,
            set_shell_expanded,
            open_settings_window,
            quit_app
        ])
        .setup(move |app| {
            // Anchor the floating top bar across the full width of the primary monitor.
            if let Some(top_bar) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = top_bar.primary_monitor() {
                    let scale = monitor.scale_factor();
                    let pos = monitor.position().to_logical::<f64>(scale);
                    let size = monitor.size().to_logical::<f64>(scale);

                    let _ = top_bar.set_position(LogicalPosition::new(pos.x, pos.y));
                    let _ = top_bar.set_size(LogicalSize::new(size.width, TOP_BAR_HEIGHT));
                }
                // Start click-through by default.
                let _ = top_bar.set_ignore_cursor_events(true);
            }

            // Span the desktop widgets layer below the Top Bar, behind normal apps.
            if let Some(widgets) = app.get_webview_window("widgets") {
                if let Ok(Some(monitor)) = widgets.primary_monitor() {
                    let scale = monitor.scale_factor();
                    let pos = monitor.position().to_logical::<f64>(scale);
                    let size = monitor.size().to_logical::<f64>(scale);

                    let widgets_height = (size.height - WIDGETS_VERTICAL_INSET).max(400.0);

                    let _ = widgets
                        .set_position(LogicalPosition::new(pos.x, pos.y + WIDGETS_TOP_OFFSET));
                    let _ = widgets.set_size(LogicalSize::new(size.width, widgets_height));
                }
                let _ = widgets.set_always_on_top(false);
                let _ = widgets.set_always_on_bottom(true);
                // Start hidden & click-through until the user enables widgets in Settings.
                let _ = widgets.set_ignore_cursor_events(true);
                let _ = widgets.hide();
                #[cfg(target_os = "windows")]
                pin_widgets_to_desktop(&widgets, &monitor_state.widgets_ignore_cursor);
            }

            spawn_cursor_click_through_monitor(app.handle().clone(), monitor_state);
            spawn_fullscreen_monitor(app.handle().clone(), fullscreen_state);
            spawn_battery_monitor(app.handle().clone());
            spawn_connectivity_monitor(app.handle().clone());
            link_server::start_link_server(app.handle().clone(), link_setup_state);

            // Register global hotkey Ctrl+Shift+U gracefully (warn instead of panic on conflict).
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
                if let Ok(hotkey) = DROPZONE_HOTKEY.parse::<Shortcut>() {
                    if let Err(err) = app.global_shortcut().register(hotkey) {
                        eprintln!(
                            "[Auralis DropZone] Could not register global hotkey {DROPZONE_HOTKEY}: {err}"
                        );
                    }
                }
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Auralis");
}

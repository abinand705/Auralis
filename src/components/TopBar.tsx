import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, WheelEvent as ReactWheelEvent } from "react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import {
  AppWindow,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Bell,
  Bluetooth,
  BluetoothOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Disc3,
  ExternalLink,
  FileDown,
  FileText,
  FileUp,
  Folder,
  Globe,
  Headphones,
  Home,
  Keyboard,
  Link2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Mouse,
  Pause,
  Play,
  Power,
  RefreshCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Smartphone,
  Speaker,
  Sun,
  Trash2,
  User,
  UserCog,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  WifiHigh,
  WifiLow,
  WifiOff,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  SHELL_EVENTS,
  type MediaStatus,
  type ResolvedTheme,
  type SystemStatus,
  type ThemeMode,
  type WorkspaceTab,
} from "../types/shell";
import { useMediaPosition } from "../hooks/useMediaPosition";
import {
  getMusicLaunchUri,
  getMusicPlatformMeta,
} from "../utils/music";
import {
  DEFAULT_SETTINGS,
  type MusicSettings,
  type NotchFormat,
  type PairedPhone,
} from "../utils/settings";
import "./TopBar.css";

interface NavItem {
  id: WorkspaceTab;
  label: string;
  icon: LucideIcon;
}

interface BatteryStatus {
  percentage: number;
  is_charging: boolean;
  has_battery: boolean;
}

interface VolumeStatus {
  level: number;
  muted: boolean;
}

interface WifiNetwork {
  ssid: string;
  signal: number;
  secured: boolean;
}

interface WifiState {
  enabled: boolean;
  connected_ssid: string | null;
  networks: WifiNetwork[];
}

interface BluetoothDevice {
  name: string;
  connected: boolean;
  device_type: string;
}

interface BluetoothStatus {
  enabled: boolean;
  devices: BluetoothDevice[];
}

interface UserProfile {
  display_name: string;
  username: string;
  email: string | null;
  account_type: string;
  avatar_base64: string | null;
}

interface AppNotification {
  id: string;
  app_name: string;
  title: string;
  body: string;
  timestamp: string;
}

interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  path: string;
  kind: "app" | "file" | "folder";
}

type SearchOption =
  | { type: "local"; result: SearchResult }
  | { type: "google"; query: string };

type DropZonePhase =
  | "idle"
  | "hover"
  | "empty"
  | "received"
  | "qr"
  | "qr-direct"
  | "qr-text"
  | "error";

type TransferDirection = "send" | "receive";
type TransferStatus = "sending" | "receiving" | "done" | "error";

interface NotchTransferState {
  fileName: string;
  percent: number;
  status: TransferStatus;
  direction: TransferDirection;
  deviceName?: string;
  receivedPath?: string;
}

interface SharedFileMeta {
  id: string;
  fileName: string;
  size: number;
  fileType: string;
}

interface DropZoneProgressPayload {
  fileName: string;
  percent: number;
  status: "sending" | "receiving" | "done" | "error";
  direction?: TransferDirection;
}

interface QrTransferStatusPayload {
  status: "connected" | "downloading" | "downloaded" | "copied";
  fileName: string;
  percent: number;
  completedFiles: number;
  totalFiles: number;
}

interface BatteryStatusEvent {
  percent: number;
  isCharging: boolean;
  isFull: boolean;
}

interface ConnectivityAlertEvent {
  kind: "bluetooth" | "wifi";
  connected: boolean;
  name: string;
}

interface PhoneLinkStatusPayload {
  connected: boolean;
  deviceName: string;
}

interface PhoneReceivedFilePayload {
  fileName: string;
  path: string;
  size: number;
}

interface PhoneReceivedTextPayload {
  kind: "url" | "text";
  content: string;
  autoOpened: boolean;
}

type TransferResult =
  | { mode: "link"; deviceName: string; files: SharedFileMeta[] }
  | { mode: "localsend"; deviceName: string; files: SharedFileMeta[] }
  | { mode: "qr"; url: string; qrSvg: string; files: SharedFileMeta[] }
  | { mode: "qr-direct"; url: string; qrSvg: string; preview: string }
  | { mode: "qr-text"; url: string; qrSvg: string; preview: string };

function isHttpUrlText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  return lower.startsWith("http://") || lower.startsWith("https://");
}

function formatDropFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function getFileBaseName(fullPath: string): string {
  const parts = fullPath.split(/[/\\]/);
  return parts[parts.length - 1] || fullPath;
}

type ActivePopover =
  | "none"
  | "calendar"
  | "sound"
  | "wifi"
  | "bluetooth"
  | "media"
  | "notifications"
  | "profile";

const MEDIA_POLL_MS = 1800;

const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "files", label: "Files", icon: Folder },
  { id: "phone", label: "Phone", icon: Smartphone },
  { id: "settings", label: "Settings", icon: Settings },
];

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const DEFAULT_HIDE_DELAY_MS = 2000;
const COLLAPSE_ANIMATION_MS = 400;
const POPOVER_CLOSE_DELAY_MS = 240;
const BATTERY_POLL_MS = 30_000;
const VOLUME_POLL_MS = 3_000;
const VOLUME_DEBOUNCE_MS = 35;

const DEFAULT_SYSTEM_STATUS: SystemStatus = {
  wifiConnected: true,
  volumePercent: 72,
  isMuted: false,
  batteryPercent: 86,
};

function formatTimeOnly(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatTimeWithSeconds(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
}

function formatFullDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function formatDateTime(date: Date): string {
  const datePart = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);

  return `${datePart} \u2022 ${formatTimeOnly(date)}`;
}

interface CalendarCell {
  key: string;
  day: number;
  isOutside: boolean;
  isToday: boolean;
}

function buildMonthGrid(viewYear: number, viewMonth: number, today: Date): CalendarCell[] {
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const cells: CalendarCell[] = [];

  for (let i = firstDay - 1; i >= 0; i--) {
    cells.push({
      key: `prev-${daysInPrevMonth - i}`,
      day: daysInPrevMonth - i,
      isOutside: true,
      isToday: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      key: `curr-${d}`,
      day: d,
      isOutside: false,
      isToday:
        d === today.getDate() &&
        viewMonth === today.getMonth() &&
        viewYear === today.getFullYear(),
    });
  }

  const remainder = cells.length % 7;
  const trailing = remainder === 0 ? 0 : 7 - remainder;
  for (let d = 1; d <= trailing; d++) {
    cells.push({
      key: `next-${d}`,
      day: d,
      isOutside: true,
      isToday: false,
    });
  }

  return cells;
}

function openSystemUri(uri: string) {
  void invoke("open_system_uri", { uri }).catch((error) => {
    console.warn(`[Auralis TopBar] Failed to open URI ${uri}:`, error);
  });
}

function getSignalIcon(signal: number): LucideIcon {
  if (signal >= 70) return Wifi;
  if (signal >= 40) return WifiHigh;
  if (signal > 0) return WifiLow;
  return WifiOff;
}

function getBtDeviceIcon(deviceType: string): LucideIcon {
  switch (deviceType) {
    case "headphones":
      return Headphones;
    case "speaker":
      return Speaker;
    case "mouse":
      return Mouse;
    case "keyboard":
      return Keyboard;
    case "phone":
      return Smartphone;
    default:
      return Bluetooth;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onSearch?: (query: string) => void;
  systemStatus?: SystemStatus;
  userInitials?: string;
  themeMode?: ThemeMode;
  resolvedTheme?: ResolvedTheme;
  onToggleTheme?: () => void;
  autoHide?: boolean;
  hideDelayMs?: number;
  notchFormat?: NotchFormat;
  dropToPhoneEnabled?: boolean;
  preferredPhoneIp?: string;
  pairedPhone?: PairedPhone;
  music?: MusicSettings;
}

export function TopBar({
  activeTab,
  onTabChange,
  onSearch,
  systemStatus = DEFAULT_SYSTEM_STATUS,
  userInitials,
  themeMode = "system",
  resolvedTheme = "light",
  onToggleTheme,
  autoHide = true,
  hideDelayMs = DEFAULT_HIDE_DELAY_MS,
  notchFormat = "datetime",
  dropToPhoneEnabled = true,
  preferredPhoneIp = "",
  pairedPhone,
  music = DEFAULT_SETTINGS.music,
}: TopBarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchActiveIndex, setSearchActiveIndex] = useState(0);
  const [isExpanded, setIsExpanded] = useState(!autoHide);
  const [nowDate, setNowDate] = useState(() => new Date());

  // Live Battery
  const [battery, setBattery] = useState<BatteryStatus>({
    percentage: systemStatus.batteryPercent,
    is_charging: false,
    has_battery: true,
  });

  // Live Sound / Volume
  const [volume, setVolume] = useState<VolumeStatus>({
    level: systemStatus.volumePercent,
    muted: systemStatus.isMuted,
  });

  // Live Wi-Fi
  const [wifiState, setWifiState] = useState<WifiState>({
    enabled: true,
    connected_ssid: null,
    networks: [],
  });
  const [isScanningWifi, setIsScanningWifi] = useState(false);
  const [wifiNotice, setWifiNotice] = useState<string | null>(null);
  const [connectingSsid, setConnectingSsid] = useState<string | null>(null);

  // Live Bluetooth
  const [btStatus, setBtStatus] = useState<BluetoothStatus>({
    enabled: true,
    devices: [],
  });
  const [isScanningBt, setIsScanningBt] = useState(false);
  const [btNotice, setBtNotice] = useState<string | null>(null);

  // Live Windows Media (GSMTC)
  const [mediaStatus, setMediaStatus] = useState<MediaStatus | null>(null);
  const [failedMediaArt, setFailedMediaArt] = useState<string | null>(null);
  const [loadedMediaArt, setLoadedMediaArt] = useState<string | null>(null);
  const mediaDisplayPos = useMediaPosition(mediaStatus);

  // Cached Windows User Profile
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Live Windows Notifications
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoadingNotifs, setIsLoadingNotifs] = useState(false);
  const [notifNotice, setNotifNotice] = useState<string | null>(null);

  // Home / Show Desktop toggle state
  const [isDesktopShown, setIsDesktopShown] = useState(false);

  // Notch Drop Zone (Drag-and-Drop to Phone) + Inline Progress Notch Transfer
  const [dropPhase, setDropPhase] = useState<DropZonePhase>("idle");
  const [transfer, setTransfer] = useState<NotchTransferState | null>(null);
  const [batteryEvent, setBatteryEvent] = useState<BatteryStatusEvent | null>(null);
  const [hideFullCharge, setHideFullCharge] = useState(false);
  const fullChargeTimerRef = useRef<number | null>(null);
  const [connectivityAlert, setConnectivityAlert] = useState<ConnectivityAlertEvent | null>(null);
  const connectivityTimerRef = useRef<number | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [clipboardKind, setClipboardKind] = useState<"empty" | "url" | "text">("empty");
  const [linkConnected, setLinkConnected] = useState(false);
  const [receivedToast, setReceivedToast] = useState<{
    kind: "file" | "url" | "text";
    label: string;
    actionTarget?: string;
    autoOpened?: boolean;
  } | null>(null);
  const [qrLiveStatus, setQrLiveStatus] = useState<QrTransferStatusPayload | null>(null);
  const [qrPayload, setQrPayload] = useState<{
    mode: "qr" | "qr-direct" | "qr-text";
    url: string;
    qrSvg: string;
    files?: SharedFileMeta[];
    preview?: string;
  } | null>(null);

  // Unified single-popover state
  const [activePopover, setActivePopover] = useState<ActivePopover>("none");
  const [popoverClock, setPopoverClock] = useState(() => new Date());
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const formattedNow = formatDateTime(nowDate);
  const notchLabel = notchFormat === "time" ? formatTimeOnly(nowDate) : formattedNow;

  const notchRef = useRef<HTMLButtonElement>(null);
  const [notchWidth, setNotchWidth] = useState(216);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const clickThroughTimerRef = useRef<number | null>(null);
  const popoverCloseTimerRef = useRef<number | null>(null);
  const volumeDebounceRef = useRef<number | null>(null);
  const isPointerInsideRef = useRef(false);
  const isSearchFocusedRef = useRef(false);
  const activePopoverRef = useRef<ActivePopover>("none");
  const autoHideRef = useRef(autoHide);
  const hideDelayMsRef = useRef(hideDelayMs);
  const dropPhaseRef = useRef<DropZonePhase>("idle");
  const transferRef = useRef<NotchTransferState | null>(null);
  const transferDismissTimerRef = useRef<number | null>(null);
  const dismissedTransferFileRef = useRef<string | null>(null);
  const dropEnabledRef = useRef(dropToPhoneEnabled);
  const preferredPhoneIpRef = useRef(preferredPhoneIp);
  const pairedPhoneRef = useRef<PairedPhone | undefined>(pairedPhone);
  const dropDismissTimerRef = useRef<number | null>(null);

  useEffect(() => {
    autoHideRef.current = autoHide;
    hideDelayMsRef.current = hideDelayMs;
  }, [autoHide, hideDelayMs]);

  useEffect(() => {
    dropPhaseRef.current = dropPhase;
  }, [dropPhase]);

  useEffect(() => {
    transferRef.current = transfer;
  }, [transfer]);

  const isTransferActive = transfer !== null;

  // Keep Wi-Fi signal state fresh even when the Wi-Fi popover hasn't been hovered yet.
  useEffect(() => {
    let active = true;
    const pollWifi = () => {
      void invoke<WifiState>("get_wifi_networks")
        .then((st) => {
          if (active) setWifiState(st);
        })
        .catch(() => {});
    };
    pollWifi();
    const timer = window.setInterval(pollWifi, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Hide the white 100% full-charge indicator in the collapsed notch after 1 minute plugged in.
  useEffect(() => {
    const isFullCharging = Boolean(
      batteryEvent?.isCharging && (batteryEvent.isFull || batteryEvent.percent >= 100)
    );

    if (isFullCharging) {
      if (fullChargeTimerRef.current === null && !hideFullCharge) {
        fullChargeTimerRef.current = window.setTimeout(() => {
          fullChargeTimerRef.current = null;
          setHideFullCharge(true);
        }, 60_000);
      }
    } else {
      if (fullChargeTimerRef.current !== null) {
        window.clearTimeout(fullChargeTimerRef.current);
        fullChargeTimerRef.current = null;
      }
      if (hideFullCharge) {
        setHideFullCharge(false);
      }
    }
  }, [batteryEvent, hideFullCharge]);

  useEffect(() => {
    return () => {
      if (fullChargeTimerRef.current !== null) {
        window.clearTimeout(fullChargeTimerRef.current);
        fullChargeTimerRef.current = null;
      }
    };
  }, []);

  // Listen for live battery charging status & Wi-Fi/Bluetooth connect/disconnect alerts.
  useEffect(() => {
    let active = true;
    const unlisteners: Array<() => void> = [];

    void invoke<{ percentage: number; is_charging: boolean; has_battery: boolean }>(
      "get_battery_status"
    )
      .then((res) => {
        if (!active) return;
        const percent = res.has_battery ? Math.min(100, Math.max(0, Math.round(res.percentage))) : 0;
        setBatteryEvent({
          percent,
          isCharging: res.has_battery && res.is_charging,
          isFull: res.has_battery && percent >= 100,
        });
      })
      .catch(() => {});

    void listen<BatteryStatusEvent>(SHELL_EVENTS.BATTERY_STATUS, (event) => {
      if (!active || !event.payload) return;
      const p = event.payload;
      setBatteryEvent({
        percent: Math.min(100, Math.max(0, Math.round(p.percent))),
        isCharging: Boolean(p.isCharging),
        isFull: Boolean(p.isFull || p.percent >= 100),
      });
    })
      .then((fn) => {
        if (active) unlisteners.push(fn);
        else fn();
      })
      .catch(() => {});

    void listen<ConnectivityAlertEvent>(SHELL_EVENTS.CONNECTIVITY_EVENT, (event) => {
      if (!active || !event.payload) return;
      const payload = event.payload;
      if (payload.kind === "wifi") {
        void invoke<WifiState>("get_wifi_networks")
          .then((st) => {
            if (active) setWifiState(st);
          })
          .catch(() => {});
      }
      if (connectivityTimerRef.current !== null) {
        window.clearTimeout(connectivityTimerRef.current);
      }
      setConnectivityAlert(payload);
      connectivityTimerRef.current = window.setTimeout(() => {
        connectivityTimerRef.current = null;
        setConnectivityAlert(null);
      }, 4500);
    })
      .then((fn) => {
        if (active) unlisteners.push(fn);
        else fn();
      })
      .catch(() => {});

    void listen("phone-link-ping", () => {
      if (!active) return;
      if (connectivityTimerRef.current !== null) {
        window.clearTimeout(connectivityTimerRef.current);
      }
      setConnectivityAlert({
        kind: "wifi",
        connected: true,
        name: "Ping from Auralis Link",
      });
      connectivityTimerRef.current = window.setTimeout(() => {
        connectivityTimerRef.current = null;
        setConnectivityAlert(null);
      }, 3600);
    })
      .then((fn) => {
        if (active) unlisteners.push(fn);
        else fn();
      })
      .catch(() => {});

    void listen<VolumeStatus>("phone-link-volume", (event) => {
      if (!active || !event.payload) return;
      setVolume({
        level: Math.max(0, Math.min(100, Math.round(event.payload.level))),
        muted: Boolean(event.payload.muted),
      });
    })
      .then((fn) => {
        if (active) unlisteners.push(fn);
        else fn();
      })
      .catch(() => {});

    return () => {
      active = false;
      if (connectivityTimerRef.current !== null) {
        window.clearTimeout(connectivityTimerRef.current);
        connectivityTimerRef.current = null;
      }
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  // Keep Rust hit-testing & window height synced with active inline notch transfers.
  useEffect(() => {
    void invoke("set_topbar_transfer_state", {
      active: isTransferActive,
      expanded: isExpanded,
    }).catch(() => {});
  }, [isExpanded, isTransferActive]);

  useEffect(() => {
    dropEnabledRef.current = dropToPhoneEnabled;
    preferredPhoneIpRef.current = pairedPhone?.ip || preferredPhoneIp;
    pairedPhoneRef.current = pairedPhone;
    void invoke("set_dropzone_state", { enabled: dropToPhoneEnabled }).catch(() => {});
  }, [dropToPhoneEnabled, pairedPhone, preferredPhoneIp]);

  useEffect(() => {
    activePopoverRef.current = activePopover;
  }, [activePopover]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const clearClickThroughTimer = useCallback(() => {
    if (clickThroughTimerRef.current !== null) {
      window.clearTimeout(clickThroughTimerRef.current);
      clickThroughTimerRef.current = null;
    }
  }, []);

  const clearPopoverCloseTimer = useCallback(() => {
    if (popoverCloseTimerRef.current !== null) {
      window.clearTimeout(popoverCloseTimerRef.current);
      popoverCloseTimerRef.current = null;
    }
  }, []);

  const setClickThrough = useCallback((ignore: boolean) => {
    void invoke("set_shell_expanded", {
      windowLabel: "main",
      expanded: !ignore,
    }).catch(() => {
      // Running outside Tauri (e.g., browser preview).
    });
  }, []);

  // Measure the collapsed notch so the unified SVG silhouette & progress stroke match with zero seams.
  useEffect(() => {
    const el = notchRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.ceil(el.getBoundingClientRect().width);
      if (next > 40) {
        setNotchWidth((prev) => (prev === next ? prev : next));
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);

    // Smoothly track width every frame during the 300ms expand/collapse transition.
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      updateWidth();
      if (now - start < 380) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(rafId);
    };
  }, [
    notchLabel,
    isTransferActive,
    transfer?.status,
    transfer?.percent,
    connectivityAlert,
    batteryEvent?.isCharging,
    batteryEvent?.percent,
    hideFullCharge,
  ]);

  const setPopoverWindowOpen = useCallback((open: boolean, isSearch = false) => {
    void invoke("set_topbar_popover_open", {
      open,
      height: open ? (isSearch ? 460 : 520) : 64,
      isSearch,
    }).catch(() => {
      // Running outside Tauri (e.g., browser preview).
    });
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (!autoHideRef.current || isSearchFocusedRef.current || activePopoverRef.current !== "none") {
      return;
    }

    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      if (
        !autoHideRef.current ||
        isPointerInsideRef.current ||
        isSearchFocusedRef.current ||
        activePopoverRef.current !== "none"
      ) {
        return;
      }

      setIsExpanded(false);
      clearClickThroughTimer();
      clickThroughTimerRef.current = window.setTimeout(() => {
        clickThroughTimerRef.current = null;
        if (!autoHideRef.current) return;
        if (
          !isPointerInsideRef.current &&
          !isSearchFocusedRef.current &&
          activePopoverRef.current === "none"
        ) {
          setClickThrough(true);
        }
      }, COLLAPSE_ANIMATION_MS);
    }, hideDelayMsRef.current);
  }, [clearClickThroughTimer, clearHideTimer, setClickThrough]);

  const fetchVolume = useCallback(async () => {
    try {
      const status = await invoke<VolumeStatus>("get_volume_status");
      setVolume(status);
    } catch {
      // Running outside Tauri or no audio device.
    }
  }, []);

  const fetchWifi = useCallback(async () => {
    setIsScanningWifi(true);
    try {
      const state = await invoke<WifiState>("get_wifi_networks");
      setWifiState(state);
      setWifiNotice(null);
    } catch (err) {
      setWifiNotice(
        typeof err === "string" ? err : "Could not scan Wi-Fi networks."
      );
    } finally {
      setIsScanningWifi(false);
    }
  }, []);

  const fetchBluetooth = useCallback(async () => {
    setIsScanningBt(true);
    try {
      const status = await invoke<BluetoothStatus>("get_bluetooth_status");
      setBtStatus(status);
      setBtNotice(null);
    } catch (err) {
      setBtNotice(
        typeof err === "string" ? err : "Could not query Bluetooth devices."
      );
    } finally {
      setIsScanningBt(false);
    }
  }, []);

  const fetchMedia = useCallback(async () => {
    try {
      const status = await invoke<MediaStatus | null>("get_media_status");
      setMediaStatus(status);
      void emit<MediaStatus | null>(SHELL_EVENTS.MEDIA_STATUS_CHANGED, status).catch(() => {});
    } catch {
      // Running outside Tauri or GSMTC unavailable.
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    setIsLoadingNotifs(true);
    try {
      const items = await invoke<AppNotification[]>("get_notifications");
      let clearedIds: string[] = [];
      try {
        const raw = window.localStorage.getItem("auralis:cleared-notifs");
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          clearedIds = parsed.filter((id): id is string => typeof id === "string");
        }
      } catch {
        // Ignore storage read errors.
      }
      const clearedSet = new Set(clearedIds);
      const visible = items.filter((item) => !clearedSet.has(item.id));
      setNotifications(visible);
      setNotifNotice(null);
    } catch (err) {
      setNotifications([]);
      setNotifNotice(
        typeof err === "string"
          ? err
          : "Could not read Windows notifications."
      );
    } finally {
      setIsLoadingNotifs(false);
    }
  }, []);

  const handleClearAllNotifications = useCallback(() => {
    setNotifications((prev) => {
      try {
        const raw = window.localStorage.getItem("auralis:cleared-notifs");
        const existing = raw ? JSON.parse(raw) : [];
        const merged = Array.from(
          new Set([
            ...(Array.isArray(existing) ? existing.filter((x): x is string => typeof x === "string") : []),
            ...prev.map((n) => n.id),
          ])
        ).slice(-200);
        window.localStorage.setItem("auralis:cleared-notifs", JSON.stringify(merged));
      } catch {
        // Ignore storage write errors.
      }
      return [];
    });
    setNotifNotice(null);
  }, []);

  const openPopover = useCallback(
    (kind: Exclude<ActivePopover, "none">) => {
      clearPopoverCloseTimer();
      clearHideTimer();
      const wasOpen = activePopoverRef.current !== "none";
      activePopoverRef.current = kind;
      setActivePopover(kind);

      if (!wasOpen) {
        setPopoverWindowOpen(true);
      }

      if (kind === "calendar") {
        const now = new Date();
        setPopoverClock(now);
        setCalendarMonth({ year: now.getFullYear(), month: now.getMonth() });
      } else if (kind === "sound") {
        void fetchVolume();
      } else if (kind === "wifi") {
        void fetchWifi();
      } else if (kind === "bluetooth") {
        void fetchBluetooth();
      } else if (kind === "media") {
        void fetchMedia();
      } else if (kind === "notifications") {
        void fetchNotifications();
      }
    },
    [
      clearHideTimer,
      clearPopoverCloseTimer,
      fetchBluetooth,
      fetchMedia,
      fetchNotifications,
      fetchVolume,
      fetchWifi,
      setPopoverWindowOpen,
    ]
  );

  const schedulePopoverClose = useCallback(() => {
    clearPopoverCloseTimer();
    popoverCloseTimerRef.current = window.setTimeout(() => {
      popoverCloseTimerRef.current = null;
      activePopoverRef.current = "none";
      setActivePopover("none");
      setPopoverWindowOpen(false);
      if (!isPointerInsideRef.current) {
        scheduleHide();
      }
    }, POPOVER_CLOSE_DELAY_MS);
  }, [clearPopoverCloseTimer, scheduleHide, setPopoverWindowOpen]);

  // Immediately sync expanded state when auto-hide setting is toggled.
  useEffect(() => {
    if (!autoHide) {
      clearHideTimer();
      clearClickThroughTimer();
      setIsExpanded(true);
      setClickThrough(false);
    } else if (
      !isPointerInsideRef.current &&
      !isSearchFocusedRef.current &&
      activePopoverRef.current === "none"
    ) {
      scheduleHide();
    }
  }, [autoHide, clearClickThroughTimer, clearHideTimer, scheduleHide, setClickThrough]);

  const revealBar = useCallback(
    (pointerEntered = false) => {
      clearHideTimer();
      clearClickThroughTimer();
      if (pointerEntered) {
        isPointerInsideRef.current = true;
      }
      setIsExpanded(true);
      setClickThrough(false);
      if (!pointerEntered) {
        scheduleHide();
      }
    },
    [clearClickThroughTimer, clearHideTimer, scheduleHide, setClickThrough]
  );

  const handleMouseEnter = useCallback(() => {
    revealBar(true);
  }, [revealBar]);

  const handleMouseLeave = useCallback(() => {
    isPointerInsideRef.current = false;
    if (activePopoverRef.current !== "none") {
      schedulePopoverClose();
      return;
    }
    scheduleHide();
  }, [scheduleHide, schedulePopoverClose]);

  const clearDropDismissTimer = useCallback(() => {
    if (dropDismissTimerRef.current !== null) {
      window.clearTimeout(dropDismissTimerRef.current);
      dropDismissTimerRef.current = null;
    }
  }, []);

  const clearTransferDismissTimer = useCallback(() => {
    if (transferDismissTimerRef.current !== null) {
      window.clearTimeout(transferDismissTimerRef.current);
      transferDismissTimerRef.current = null;
    }
  }, []);

  const scheduleTransferCollapse = useCallback(
    (delayMs = 1800) => {
      clearTransferDismissTimer();
      transferDismissTimerRef.current = window.setTimeout(() => {
        transferDismissTimerRef.current = null;
        setTransfer(null);
        dismissedTransferFileRef.current = null;
      }, delayMs);
    },
    [clearTransferDismissTimer]
  );

  const handleDismissTransfer = useCallback(() => {
    clearTransferDismissTimer();
    const current = transferRef.current;
    if (current && (current.status === "sending" || current.status === "receiving")) {
      dismissedTransferFileRef.current = current.fileName;
    }
    setTransfer(null);
  }, [clearTransferDismissTimer]);

  const handleCloseQr = useCallback(() => {
    clearDropDismissTimer();
    setQrPayload(null);
    setQrLiveStatus(null);
    setDropPhase("idle");
    setDropError(null);
    void invoke("stop_qr_server").catch(() => {});
    void invoke("set_dropzone_state", { active: false }).catch(() => {});
  }, [clearDropDismissTimer]);

  const refreshClipboardKind = useCallback(async () => {
    try {
      const raw = await readText().catch(() => invoke<string>("read_clipboard_text"));
      const trimmed = (raw ?? "").trim();
      if (!trimmed) {
        setClipboardKind("empty");
      } else if (isHttpUrlText(trimmed)) {
        setClipboardKind("url");
      } else {
        setClipboardKind("text");
      }
      return trimmed;
    } catch {
      setClipboardKind("empty");
      return "";
    }
  }, []);

  const showClipboardEmpty = useCallback(() => {
    clearDropDismissTimer();
    clearHideTimer();
    setIsExpanded(false);
    setQrPayload(null);
    setDropError(null);
    setDropPhase("empty");
    dropDismissTimerRef.current = window.setTimeout(() => {
      dropDismissTimerRef.current = null;
      setDropPhase("idle");
    }, 1500);
  }, [clearDropDismissTimer, clearHideTimer]);

  const handleSendTextContent = useCallback(
    async (rawContent: string) => {
      const content = rawContent.trim();
      if (!content) {
        showClipboardEmpty();
        return;
      }

      const isUrl = isHttpUrlText(content);
      const label = isUrl ? "Link" : "Text snippet";
      clearDropDismissTimer();
      clearTransferDismissTimer();
      dismissedTransferFileRef.current = null;
      clearHideTimer();
      setIsExpanded(false);
      setQrPayload(null);
      setDropError(null);
      setDropPhase("idle");
      setTransfer({
        fileName: label,
        percent: 45,
        status: "sending",
        direction: "send",
        deviceName: "Phone",
      });

      try {
        const result = await invoke<TransferResult>("send_text_to_phone", {
          content,
          targetIp: preferredPhoneIpRef.current.trim() || null,
          targetPort: pairedPhoneRef.current?.port ?? null,
        });

        if (result.mode === "link") {
          setTransfer({
            fileName: label,
            percent: 65,
            status: "sending",
            direction: "send",
            deviceName: result.deviceName,
          });
          transferDismissTimerRef.current = window.setTimeout(() => {
            transferDismissTimerRef.current = null;
            if (transferRef.current?.status === "sending") {
              setTransfer({
                fileName: label,
                percent: 100,
                status: "done",
                direction: "send",
                deviceName: result.deviceName,
              });
              scheduleTransferCollapse(1800);
            }
          }, 5000);
        } else if (result.mode === "localsend") {
          setTransfer({
            fileName: label,
            percent: 100,
            status: "done",
            direction: "send",
            deviceName: result.deviceName,
          });
          scheduleTransferCollapse(1800);
        } else if (result.mode === "qr-direct") {
          setTransfer(null);
          setQrPayload({
            mode: "qr-direct",
            url: result.url,
            qrSvg: result.qrSvg,
            preview: result.preview,
          });
          setDropPhase("qr-direct");
        } else if (result.mode === "qr-text") {
          setTransfer(null);
          setQrPayload({
            mode: "qr-text",
            url: result.url,
            qrSvg: result.qrSvg,
            preview: result.preview,
          });
          setDropPhase("qr-text");
        }
      } catch (err) {
        setTransfer(null);
        const message =
          typeof err === "string" ? err : "Could not send clipboard content.";
        setDropError(message);
        setDropPhase("error");
        dropDismissTimerRef.current = window.setTimeout(() => {
          dropDismissTimerRef.current = null;
          setDropError(null);
          setDropPhase("idle");
        }, 2600);
      }
    },
    [
      clearDropDismissTimer,
      clearHideTimer,
      clearTransferDismissTimer,
      scheduleTransferCollapse,
      showClipboardEmpty,
    ]
  );

  const handleSendClipboard = useCallback(async () => {
    const content = await refreshClipboardKind();
    await handleSendTextContent(content);
  }, [handleSendTextContent, refreshClipboardKind]);

  // Live Auralis Link WebSocket status & Phone -> PC received notifications.
  useEffect(() => {
    let isMounted = true;
    const unlisteners: Array<() => void> = [];

    void invoke<{ connected: boolean }>("get_link_status")
      .then((st) => {
        if (isMounted) setLinkConnected(Boolean(st.connected));
      })
      .catch(() => {});

    const register = async () => {
      try {
        const u1 = await listen<PhoneLinkStatusPayload>("phone-link-status", (event) => {
          if (isMounted && event.payload) {
            setLinkConnected(Boolean(event.payload.connected));
          }
        });
        if (isMounted) unlisteners.push(u1);
        else u1();

        const u2 = await listen<PhoneReceivedFilePayload>("phone-link-received", (event) => {
          if (!isMounted || !event.payload) return;
          clearDropDismissTimer();
          clearTransferDismissTimer();
          dismissedTransferFileRef.current = null;
          setQrPayload(null);
          setDropPhase("idle");
          setReceivedToast(null);
          setTransfer({
            fileName: event.payload.fileName,
            percent: 100,
            status: "done",
            direction: "receive",
            deviceName: "Phone",
            receivedPath: event.payload.path,
          });
          scheduleTransferCollapse(2000);
        });
        if (isMounted) unlisteners.push(u2);
        else u2();

        const u3 = await listen<PhoneReceivedTextPayload>("phone-link-received-text", (event) => {
          if (!isMounted || !event.payload) return;
          clearDropDismissTimer();
          clearHideTimer();
          setIsExpanded(false);
          setQrPayload(null);
          if (event.payload.kind === "url") {
            setReceivedToast({
              kind: "url",
              label: event.payload.autoOpened
                ? "Opened link from Phone"
                : "Link received from Phone",
              actionTarget: event.payload.content,
              autoOpened: event.payload.autoOpened,
            });
          } else {
            setReceivedToast({
              kind: "text",
              label: "Clipboard received from Phone",
              actionTarget: event.payload.content,
            });
          }
          setDropPhase("received");
          dropDismissTimerRef.current = window.setTimeout(() => {
            dropDismissTimerRef.current = null;
            if (isMounted) {
              setReceivedToast(null);
              setDropPhase("idle");
            }
          }, 3400);
        });
        if (isMounted) unlisteners.push(u3);
        else u3();
      } catch {
        // Running outside Tauri.
      }
    };

    void register();

    return () => {
      isMounted = false;
      unlisteners.forEach((fn) => fn());
    };
  }, [clearDropDismissTimer, clearHideTimer, clearTransferDismissTimer, scheduleTransferCollapse]);

  // Global hotkey Ctrl+Shift+U listener emitted from Rust.
  useEffect(() => {
    let isMounted = true;
    let unlisten: (() => void) | undefined;

    void listen("dropzone-send-clipboard-hotkey", () => {
      if (!isMounted || !dropEnabledRef.current) return;
      void handleSendClipboard();
    })
      .then((fn) => {
        if (isMounted) unlisten = fn;
        else fn();
      })
      .catch(() => {
        // Running outside Tauri.
      });

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
    };
  }, [handleSendClipboard]);

  // Sync main window height & click-through state with the active Drop Zone phase.
  useEffect(() => {
    const active = dropPhase !== "idle";
    const isQr = dropPhase === "qr" || dropPhase === "qr-direct" || dropPhase === "qr-text";
    const height = isQr ? 404 : 112;
    void invoke("set_dropzone_state", { active, height }).catch(() => {});
  }, [dropPhase]);

  // Native Tauri v2 Drag-and-Drop listener + live LocalSend progress events.
  useEffect(() => {
    let isMounted = true;
    let unlistenDrag: (() => void) | undefined;
    let unlistenProgress: (() => void) | undefined;
    let unlistenQrStatus: (() => void) | undefined;

    const handleDropFiles = async (paths: string[]) => {
      if (!paths || paths.length === 0) {
        setDropPhase("idle");
        return;
      }

      const nextName =
        paths.length === 1
          ? getFileBaseName(paths[0])
          : `${paths.length} files`;

      clearDropDismissTimer();
      clearTransferDismissTimer();
      dismissedTransferFileRef.current = null;
      clearHideTimer();
      setQrPayload(null);
      setQrLiveStatus(null);
      setDropError(null);
      setDropPhase("idle");
      setTransfer({
        fileName: nextName,
        percent: 0,
        status: "sending",
        direction: "send",
        deviceName: "Phone",
      });

      try {
        const result = await invoke<TransferResult>("send_files_to_phone", {
          paths,
          targetIp: preferredPhoneIpRef.current.trim() || null,
          targetPort: pairedPhoneRef.current?.port ?? null,
        });
        if (!isMounted) return;

        if (result.mode === "link") {
          setTransfer((prev) => ({
            fileName: prev?.fileName || nextName,
            percent: Math.max(prev?.percent ?? 0, 15),
            status: prev?.status === "done" ? "done" : "sending",
            direction: "send",
            deviceName: result.deviceName,
          }));
        } else if (result.mode === "localsend") {
          setTransfer({
            fileName: nextName,
            percent: 100,
            status: "done",
            direction: "send",
            deviceName: result.deviceName,
          });
          scheduleTransferCollapse(1800);
        } else if (result.mode === "qr") {
          setTransfer(null);
          setQrPayload({
            mode: "qr",
            url: result.url,
            qrSvg: result.qrSvg,
            files: result.files,
          });
          setDropPhase("qr");
        }
      } catch (err) {
        if (!isMounted) return;
        setTransfer(null);
        const message =
          typeof err === "string" ? err : "Could not share dropped file.";
        setDropError(message);
        setDropPhase("error");
        dropDismissTimerRef.current = window.setTimeout(() => {
          dropDismissTimerRef.current = null;
          if (isMounted) {
            setDropError(null);
            setDropPhase("idle");
          }
        }, 2600);
      }
    };

    try {
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          if (!isMounted || !dropEnabledRef.current) return;
          const payload = event.payload;

          if (payload.type === "enter" || payload.type === "over") {
            const current = dropPhaseRef.current;
            if (current === "idle" || current === "hover") {
              clearHideTimer();
              setIsExpanded(false);
              setDropPhase("hover");
              if (current === "idle") {
                void refreshClipboardKind();
              }
            }
          } else if (payload.type === "leave") {
            if (dropPhaseRef.current === "hover") {
              setDropPhase("idle");
            }
          } else if (payload.type === "drop") {
            void handleDropFiles(payload.paths);
          }
        })
        .then((fn) => {
          if (isMounted) unlistenDrag = fn;
          else fn();
        })
        .catch(() => {
          // Running outside Tauri.
        });
    } catch {
      // Running outside Tauri.
    }

    void listen<DropZoneProgressPayload>("dropzone-progress", (event) => {
      if (!isMounted) return;
      const p = event.payload;
      if (!p) return;

      const clampedPct = Math.max(0, Math.min(100, Math.round(p.percent)));
      const direction: TransferDirection =
        p.direction ?? (p.status === "receiving" ? "receive" : "send");

      // Ignore stale progress events for a transfer the user dismissed,
      // unless a brand-new transfer begins near 0%.
      if (dismissedTransferFileRef.current === p.fileName) {
        if ((p.status === "sending" || p.status === "receiving") && clampedPct <= 5) {
          dismissedTransferFileRef.current = null;
        } else {
          if (p.status === "done" || p.status === "error") {
            dismissedTransferFileRef.current = null;
          }
          return;
        }
      }

      if (p.status === "sending" || p.status === "receiving") {
        if (dropPhaseRef.current.startsWith("qr")) return;
        clearTransferDismissTimer();
        setDropPhase("idle");
        setTransfer((prev) => ({
          fileName: p.fileName,
          percent:
            prev &&
            prev.fileName === p.fileName &&
            prev.direction === direction &&
            prev.status === p.status
              ? Math.max(prev.percent, clampedPct)
              : clampedPct,
          status: p.status,
          direction,
          deviceName: prev?.deviceName ?? "Phone",
        }));
      } else if (p.status === "done") {
        const current = transferRef.current;
        if (!current && dropPhaseRef.current.startsWith("qr")) return;
        // Avoid re-flashing if this file already finished and transitioned to done.
        if (current && current.status === "done" && current.fileName === p.fileName) {
          return;
        }
        setDropPhase("idle");
        setTransfer((prev) => ({
          fileName: p.fileName,
          percent: 100,
          status: "done",
          direction,
          deviceName: prev?.deviceName ?? "Phone",
          receivedPath: prev?.fileName === p.fileName ? prev.receivedPath : undefined,
        }));
        scheduleTransferCollapse(1800);
      } else if (p.status === "error") {
        setTransfer({
          fileName: p.fileName,
          percent: clampedPct,
          status: "error",
          direction,
          deviceName: "Phone",
        });
        scheduleTransferCollapse(2000);
      }
    })
      .then((fn) => {
        if (isMounted) unlistenProgress = fn;
        else fn();
      })
      .catch(() => {});

    void listen<QrTransferStatusPayload>("dropzone-qr-status", (event) => {
      if (!isMounted) return;
      const st = event.payload;
      if (!st) return;
      setQrLiveStatus(st);

      const allFilesDone =
        st.status === "downloaded" && st.completedFiles >= st.totalFiles;
      if (allFilesDone || st.status === "copied") {
        clearDropDismissTimer();
        setQrPayload(null);
        setQrLiveStatus(null);
        setDropPhase("idle");
        setTransfer({
          fileName:
            st.status === "copied"
              ? "Copied on Phone"
              : st.fileName || "Files downloaded",
          percent: 100,
          status: "done",
          direction: "send",
          deviceName: "Phone",
        });
        scheduleTransferCollapse(1800);
        void invoke("stop_qr_server").catch(() => {});
      }
    })
      .then((fn) => {
        if (isMounted) unlistenQrStatus = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      clearDropDismissTimer();
      clearTransferDismissTimer();
      if (unlistenDrag) unlistenDrag();
      if (unlistenProgress) unlistenProgress();
      if (unlistenQrStatus) unlistenQrStatus();
    };
  }, [
    clearDropDismissTimer,
    clearHideTimer,
    clearTransferDismissTimer,
    refreshClipboardKind,
    scheduleTransferCollapse,
  ]);

  // Listen for reveal events emitted by Rust when cursor enters the notch / top edge.
  useEffect(() => {
    let isMounted = true;
    let unlisten: (() => void) | undefined;

    void listen("topbar-reveal", () => {
      if (isMounted) revealBar(false);
    })
      .then((fn) => {
        if (isMounted) unlisten = fn;
        else fn();
      })
      .catch(() => {
        // Running outside Tauri.
      });

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
      clearHideTimer();
      clearClickThroughTimer();
      clearPopoverCloseTimer();
      if (volumeDebounceRef.current !== null) {
        window.clearTimeout(volumeDebounceRef.current);
      }
    };
  }, [clearClickThroughTimer, clearHideTimer, clearPopoverCloseTimer, revealBar]);

  // Keep the bar clock synchronized precisely to the minute boundary.
  useEffect(() => {
    let timeoutId: number | undefined;
    let intervalId: number | undefined;

    const updateClock = () => setNowDate(new Date());
    const now = new Date();
    const msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50;

    timeoutId = window.setTimeout(() => {
      updateClock();
      intervalId = window.setInterval(updateClock, 60_000);
    }, msUntilNextMinute);

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, []);

  // Tick seconds inside the calendar popover only while it is open.
  useEffect(() => {
    if (activePopover !== "calendar") return;
    setPopoverClock(new Date());
    const timer = window.setInterval(() => {
      setPopoverClock(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activePopover]);

  // Fetch initial volume and poll every 3s while the Sound popover is open.
  useEffect(() => {
    void fetchVolume();
    if (activePopover !== "sound") return;
    const timer = window.setInterval(() => {
      void fetchVolume();
    }, VOLUME_POLL_MS);
    return () => window.clearInterval(timer);
  }, [activePopover, fetchVolume]);

  // Fetch initial Bluetooth state and poll live GSMTC media every ~1.8s.
  useEffect(() => {
    void fetchBluetooth();
    void fetchMedia();
    const timer = window.setInterval(() => {
      void fetchMedia();
    }, MEDIA_POLL_MS);
    return () => window.clearInterval(timer);
  }, [fetchBluetooth, fetchMedia]);

  // Fetch cached Windows user profile once on mount.
  useEffect(() => {
    let cancelled = false;
    void invoke<UserProfile>("get_user_profile")
      .then((profile) => {
        if (!cancelled) setUserProfile(profile);
      })
      .catch(() => {
        // Running outside Tauri — keep clean fallback.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll live battery status from Rust every 30 seconds.
  useEffect(() => {
    let cancelled = false;

    const fetchBattery = async () => {
      try {
        const status = await invoke<BatteryStatus>("get_battery_status");
        if (!cancelled) {
          setBattery(status);
        }
      } catch {
        // Running outside Tauri — leave placeholder values cleanly.
      }
    };

    void fetchBattery();
    const timer = window.setInterval(() => {
      void fetchBattery();
    }, BATTERY_POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  // Quick Ctrl+K shortcut to expand & focus the global search pill.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        revealBar(false);
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [revealBar]);

  // Debounced volume write so dragging/scrolling feels instant without flooding Rust.
  const applyVolumeLevel = useCallback((nextRaw: number) => {
    const next = Math.max(0, Math.min(100, Math.round(nextRaw)));
    setVolume((prev) => ({ ...prev, level: next }));

    if (volumeDebounceRef.current !== null) {
      window.clearTimeout(volumeDebounceRef.current);
    }
    volumeDebounceRef.current = window.setTimeout(() => {
      volumeDebounceRef.current = null;
      void invoke("set_volume", { level: next })
        .then(() => invoke("sync_volume_to_phone", { level: next, muted: volume.muted }))
        .catch((err) => {
          console.warn("[Auralis TopBar] Failed to set volume:", err);
        });
    }, VOLUME_DEBOUNCE_MS);
  }, [volume.muted]);

  const handleToggleMute = useCallback(() => {
    void invoke<boolean>("toggle_mute")
      .then((muted) => {
        setVolume((prev) => {
          void invoke("sync_volume_to_phone", { level: prev.level, muted }).catch(() => {});
          return { ...prev, muted };
        });
      })
      .catch((err) => {
        console.warn("[Auralis TopBar] Failed to toggle mute:", err);
      });
  }, []);

  const handleVolumeWheel = useCallback(
    (event: ReactWheelEvent<HTMLElement>) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? 4 : -4;
      applyVolumeLevel(volume.level + delta);
    },
    [applyVolumeLevel, volume.level]
  );

  const handleVolumeKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === "ArrowUp") {
        event.preventDefault();
        applyVolumeLevel(volume.level + 5);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        applyVolumeLevel(volume.level - 5);
      }
    },
    [applyVolumeLevel, volume.level]
  );

  const handleToggleWifi = async () => {
    const nextEnabled = !wifiState.enabled;
    setWifiNotice(null);
    try {
      await invoke("set_wifi_enabled", { enabled: nextEnabled });
      setWifiState((prev) => ({
        ...prev,
        enabled: nextEnabled,
        connected_ssid: nextEnabled ? prev.connected_ssid : null,
        networks: nextEnabled ? prev.networks : [],
      }));
      if (nextEnabled) {
        window.setTimeout(() => void fetchWifi(), 900);
      }
    } catch (err) {
      setWifiNotice(
        typeof err === "string"
          ? err
          : "Administrator permission may be required to toggle Wi-Fi."
      );
    }
  };

  const handleConnectWifi = async (ssid: string) => {
    setConnectingSsid(ssid);
    setWifiNotice(null);
    try {
      await invoke("connect_wifi", { ssid });
      window.setTimeout(() => {
        void fetchWifi();
        setConnectingSsid(null);
      }, 1100);
    } catch (err) {
      setConnectingSsid(null);
      setWifiNotice(
        typeof err === "string"
          ? err
          : "Could not connect to this network."
      );
    }
  };

  const handleToggleBluetooth = async () => {
    const nextEnabled = !btStatus.enabled;
    setBtNotice(null);
    try {
      await invoke("set_bluetooth_enabled", { enabled: nextEnabled });
      setBtStatus((prev) => ({
        ...prev,
        enabled: nextEnabled,
      }));
      window.setTimeout(() => void fetchBluetooth(), 800);
    } catch (err) {
      setBtNotice(
        typeof err === "string"
          ? err
          : "Could not toggle Bluetooth. Check Windows settings."
      );
    }
  };

  const handleMediaControl = (action: "play_pause" | "next" | "prev") => {
    void invoke("media_control", { action })
      .then(() => {
        window.setTimeout(() => void fetchMedia(), 250);
      })
      .catch((err) => {
        console.warn(`[Auralis TopBar] Media control ${action} failed:`, err);
      });
  };

  const handleNavClick = (id: WorkspaceTab) => {
    if (id === "settings") {
      void invoke("open_settings_window").catch((err) => {
        console.warn("[Auralis TopBar] Could not open Settings:", err);
      });
      return;
    }

    onTabChange(id);

    if (id === "home") {
      void invoke<boolean>("toggle_show_desktop")
        .then((showingHome) => {
          setIsDesktopShown(showingHome);
        })
        .catch((err) => {
          console.warn("[Auralis TopBar] Could not toggle desktop:", err);
        });
    } else if (id === "files") {
      void invoke("launch_app", { target: "explorer.exe" }).catch((err) => {
        console.warn("[Auralis TopBar] Could not open File Explorer:", err);
      });
    } else if (id === "phone") {
      openSystemUri("ms-phone:");
    }
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    const chosen = flatSearchOptions[searchActiveIndex] ?? {
      type: "google" as const,
      query: trimmed,
    };
    executeSearchOption(chosen);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setSearchResults([]);
    setSearchActiveIndex(0);
    searchInputRef.current?.focus();
  };

  const trimmedSearch = searchQuery.trim();
  const isSearchDropdownOpen =
    isExpanded && isSearchFocused && trimmedSearch.length > 0;

  const appResults = useMemo(
    () => searchResults.filter((r) => r.kind === "app"),
    [searchResults]
  );
  const fileResults = useMemo(
    () => searchResults.filter((r) => r.kind !== "app"),
    [searchResults]
  );

  const flatSearchOptions = useMemo<SearchOption[]>(() => {
    const items: SearchOption[] = [
      ...appResults.map((result) => ({ type: "local" as const, result })),
      ...fileResults.map((result) => ({ type: "local" as const, result })),
    ];
    if (trimmedSearch) {
      items.push({ type: "google", query: trimmedSearch });
    }
    return items;
  }, [appResults, fileResults, trimmedSearch]);

  const executeSearchOption = useCallback(
    (option: SearchOption) => {
      if (option.type === "google") {
        const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(
          option.query
        )}`;
        openSystemUri(googleUrl);
        if (onSearch) onSearch(option.query);
      } else {
        void invoke("open_search_result", { path: option.result.path }).catch(
          (err) => {
            console.warn(
              `[Auralis TopBar] Failed to launch ${option.result.path}:`,
              err
            );
          }
        );
      }
      setSearchQuery("");
      setSearchResults([]);
      setSearchActiveIndex(0);
      isSearchFocusedRef.current = false;
      setIsSearchFocused(false);
      searchInputRef.current?.blur();
      if (activePopoverRef.current === "none") {
        setPopoverWindowOpen(false, false);
        if (!isPointerInsideRef.current) {
          scheduleHide();
        }
      }
    },
    [onSearch, scheduleHide, setPopoverWindowOpen]
  );

  // Sync window height + center hit-test zone while the unified search popup is visible.
  useEffect(() => {
    if (isSearchDropdownOpen) {
      clearHideTimer();
      setPopoverWindowOpen(true, true);
    } else if (activePopoverRef.current === "none") {
      setPopoverWindowOpen(false, false);
    }
  }, [clearHideTimer, isSearchDropdownOpen, setPopoverWindowOpen]);

  // Debounced unified local search (Start Menu apps + Desktop/Documents/Downloads).
  useEffect(() => {
    if (!trimmedSearch) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchActiveIndex(0);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void invoke<SearchResult[]>("search_system", { query: trimmedSearch })
        .then((results) => {
          if (cancelled) return;
          setSearchResults(results);
          setSearchActiveIndex(0);
        })
        .catch((err) => {
          if (cancelled) return;
          console.warn("[Auralis TopBar] System search error:", err);
          setSearchResults([]);
          setSearchActiveIndex(0);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 65);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedSearch]);

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      if (flatSearchOptions.length === 0) return;
      event.preventDefault();
      setSearchActiveIndex((prev) => (prev + 1) % flatSearchOptions.length);
    } else if (event.key === "ArrowUp") {
      if (flatSearchOptions.length === 0) return;
      event.preventDefault();
      setSearchActiveIndex(
        (prev) => (prev - 1 + flatSearchOptions.length) % flatSearchOptions.length
      );
    } else if (event.key === "Escape") {
      if (searchQuery) {
        setSearchQuery("");
        setSearchResults([]);
        setSearchActiveIndex(0);
      } else {
        searchInputRef.current?.blur();
      }
    }
  };

  const handlePrevMonth = () => {
    setCalendarMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    );
  };

  const handleNextMonth = () => {
    setCalendarMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    );
  };

  const BatteryIcon = battery.is_charging
    ? BatteryCharging
    : !battery.has_battery
    ? BatteryFull
    : battery.percentage <= 15
    ? BatteryLow
    : battery.percentage <= 50
    ? BatteryMedium
    : BatteryFull;

  const VolumeIcon = volume.muted || volume.level === 0
    ? VolumeX
    : volume.level < 50
    ? Volume1
    : Volume2;

  const connectedWifiSignal = !wifiState.enabled || !wifiState.connected_ssid
    ? 0
    : wifiState.networks.find((n) => n.ssid === wifiState.connected_ssid)?.signal ?? 100;

  const TrayWifiIcon = !wifiState.enabled || !wifiState.connected_ssid
    ? WifiOff
    : getSignalIcon(connectedWifiSignal);

  const batteryTooltip = !battery.has_battery
    ? "AC Power (Battery settings)"
    : `Battery: ${battery.percentage}%${battery.is_charging ? " (Charging)" : ""} — Click to open settings`;

  const batteryClasses = `tray-btn battery-pill${
    battery.is_charging
      ? " is-charging"
      : battery.has_battery && battery.percentage <= 15
      ? " is-low"
      : ""
  }`;

  const ThemeIcon =
    themeMode === "system" ? Monitor : themeMode === "light" ? Sun : Moon;
  const themeLabel =
    themeMode === "system"
      ? `Theme: System (${resolvedTheme === "dark" ? "Dark" : "Light"})`
      : themeMode === "light"
      ? "Theme: Light"
      : "Theme: Dark";

  const calendarMonthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        month: "long",
        year: "numeric",
      }).format(new Date(calendarMonth.year, calendarMonth.month, 1)),
    [calendarMonth.month, calendarMonth.year]
  );

  const calendarCells = useMemo(
    () => buildMonthGrid(calendarMonth.year, calendarMonth.month, popoverClock),
    [calendarMonth.month, calendarMonth.year, popoverClock]
  );

  const sliderStyle = {
    "--vol-pct": `${volume.level}%`,
  } as CSSProperties;

  const handlePopoverEnter = () => {
    clearPopoverCloseTimer();
    clearHideTimer();
    isPointerInsideRef.current = true;
  };

  const handlePopoverLeave = () => {
    isPointerInsideRef.current = false;
    schedulePopoverClose();
  };

  const notchSvgPath = useMemo(() => {
    const w = Math.max(80, notchWidth);
    const h = 30;
    const e = 12; // concave outer fillet radius
    const r = 16; // bottom rounded corner radius
    const k = 6.627; // cubic bezier circle factor for r=12
    const innerRight = w - e;
    return [
      `M 0 0`,
      `H ${w}`,
      `C ${w - k} 0, ${innerRight} ${e - k}, ${innerRight} ${e}`,
      `V ${h - r}`,
      `A ${r} ${r} 0 0 1 ${innerRight - r} ${h}`,
      `H ${e + r}`,
      `A ${r} ${r} 0 0 1 ${e} ${h - r}`,
      `V ${e}`,
      `C ${e} ${e - k}, ${k} 0, 0 0`,
      `Z`,
    ].join(" ");
  }, [notchWidth]);

  // Open outer contour (left flare -> bottom-left -> bottom edge -> bottom-right -> right flare)
  // for the edge-hugging SVG progress stroke.
  const notchProgressPath = useMemo(() => {
    const w = Math.max(80, notchWidth);
    const h = 30;
    const e = 12;
    const r = 16;
    const k = 6.627;
    const innerRight = w - e;
    return [
      `M 0 0`,
      `C ${k} 0, ${e} ${e - k}, ${e} ${e}`,
      `V ${h - r}`,
      `A ${r} ${r} 0 0 0 ${e + r} ${h}`,
      `H ${innerRight - r}`,
      `A ${r} ${r} 0 0 0 ${innerRight} ${h - r}`,
      `V ${e}`,
      `C ${innerRight} ${e - k}, ${w - k} 0, ${w} 0`,
    ].join(" ");
  }, [notchWidth]);

  const transferPercent = transfer
    ? Math.max(0, Math.min(100, transfer.status === "done" ? 100 : transfer.percent))
    : 0;

  const chargingPercent = batteryEvent
    ? Math.max(0, Math.min(100, batteryEvent.percent))
    : 0;
  const isChargingFull = Boolean(batteryEvent?.isFull || chargingPercent >= 100);
  const isFullCharging = Boolean(batteryEvent?.isCharging && isChargingFull);
  const showChargingInNotch = Boolean(
    batteryEvent?.isCharging && (!isChargingFull || !hideFullCharge)
  );

  // Notch priority queue:
  // 1. Active File Transfer -> 2. Connectivity Marquee Alert -> 3. Battery Charging -> 4. Idle
  const notchMode: "transfer" | "connectivity" | "charging" | "idle" = transfer
    ? "transfer"
    : connectivityAlert
    ? "connectivity"
    : showChargingInNotch
    ? "charging"
    : "idle";
  const showProgressSvg = notchMode === "transfer" || notchMode === "charging";
  const progressValue = notchMode === "transfer" ? transferPercent : chargingPercent;
  const progressStrokeColor =
    notchMode === "transfer"
      ? transfer?.status === "error"
        ? "#f87171"
        : "url(#notch-progress-gradient)"
      : isChargingFull
      ? "#FFFFFF"
      : "#FF5C5C";
  const progressFilter =
    notchMode === "transfer"
      ? transfer?.status === "error"
        ? undefined
        : "url(#notch-progress-glow)"
      : isChargingFull
      ? "url(#notch-charge-white-glow)"
      : "url(#notch-charge-red-glow)";

  const connectivityText = connectivityAlert
    ? `${connectivityAlert.kind === "bluetooth" ? "Bluetooth" : "Wi-Fi"} ${
        connectivityAlert.connected ? "connected" : "disconnected"
      } "${connectivityAlert.name}"`
    : "";
  const transferDirectionLabel = transfer
    ? transfer.status === "done"
      ? transfer.direction === "receive"
        ? "Received from Phone"
        : "Sent to Phone"
      : transfer.status === "error"
      ? "Transfer failed"
      : transfer.direction === "receive"
      ? "Receiving from Phone"
      : "Sending to Phone"
    : "";

  const musicMeta = getMusicPlatformMeta(music.provider);
  const musicLaunchUri = getMusicLaunchUri(music);
  const hasLinkedMusic = music.provider !== "system";
  const mediaArtSrc =
    mediaStatus?.thumbnail_base64 && mediaStatus.thumbnail_base64 !== failedMediaArt
      ? mediaStatus.thumbnail_base64
      : null;

  return (
    <div
      className={`topbar-viewport${isExpanded && dropPhase === "idle" ? " is-expanded" : ""}${
        dropPhase !== "idle" ? " is-dropzone-active" : ""
      }`}
      onMouseLeave={handleMouseLeave}
    >
      {/* Notch Drop Zone Overlay (Hover / LocalSend Progress / Done / QR Fallbacks) */}
      {dropPhase !== "idle" && (
        <aside
          className={`dropzone-panel m3-glass is-${dropPhase}${
            dropPhase === "qr-direct" || dropPhase === "qr-text" ? " is-qr" : ""
          }`}
          aria-live="polite"
          aria-label="Drop zone to send files, links, or text to phone"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("text/uri-list") || e.dataTransfer.types.includes("text/plain")) {
              e.preventDefault();
            }
          }}
          onDrop={(e) => {
            const uri = e.dataTransfer.getData("text/uri-list");
            const txt = e.dataTransfer.getData("text/plain");
            const picked = (uri || txt || "").trim();
            if (picked) {
              e.preventDefault();
              void handleSendTextContent(picked);
            }
          }}
        >
          {dropPhase === "hover" && (
            <div className="dropzone-hover-row">
              <span className="dropzone-phone-badge" aria-hidden="true">
                <Smartphone size={17} strokeWidth={2.2} />
              </span>
              <span className="dropzone-hover-text">Drop to send to Phone</span>
              <button
                type="button"
                className="dropzone-clip-btn"
                onClick={() => void handleSendClipboard()}
                title="Send clipboard link or text to Phone"
              >
                {clipboardKind === "url" ? (
                  <Link2 size={13} strokeWidth={2.2} />
                ) : (
                  <Clipboard size={13} strokeWidth={2.2} />
                )}
                <span>
                  {clipboardKind === "url"
                    ? "Send Link"
                    : clipboardKind === "text"
                    ? "Send Text"
                    : "Send Clipboard"}
                </span>
              </button>
            </div>
          )}

          {dropPhase === "empty" && (
            <div className="dropzone-hover-row">
              <Clipboard size={15} strokeWidth={2.1} className="dropzone-empty-icon" aria-hidden="true" />
              <span className="dropzone-empty-text">Clipboard is empty</span>
            </div>
          )}

          {dropPhase === "received" && receivedToast && (
            <div className="dropzone-hover-row">
              <span className="dropzone-done-badge" aria-hidden="true">
                <Check size={15} strokeWidth={3} />
              </span>
              <span className="dropzone-hover-text dropzone-file-label" style={{ maxWidth: 260 }}>
                {receivedToast.label}
              </span>
              {receivedToast.kind === "file" && receivedToast.actionTarget && (
                <button
                  type="button"
                  className="dropzone-clip-btn"
                  onClick={() => {
                    void invoke("open_search_result", {
                      path: receivedToast.actionTarget,
                    }).catch(() => {});
                    clearDropDismissTimer();
                    setReceivedToast(null);
                    setDropPhase("idle");
                  }}
                >
                  Open
                </button>
              )}
              {receivedToast.kind === "url" &&
                !receivedToast.autoOpened &&
                receivedToast.actionTarget && (
                  <button
                    type="button"
                    className="dropzone-clip-btn"
                    onClick={() => {
                      void invoke("open_received_url", {
                        url: receivedToast.actionTarget,
                      }).catch(() => {});
                      clearDropDismissTimer();
                      setReceivedToast(null);
                      setDropPhase("idle");
                    }}
                  >
                    Open
                  </button>
                )}
            </div>
          )}

          {dropPhase === "error" && (
            <div className="dropzone-hover-row">
              <span className="dropzone-error-text">
                {dropError ?? "Could not send file"}
              </span>
            </div>
          )}

          {(dropPhase === "qr" || dropPhase === "qr-direct" || dropPhase === "qr-text") &&
            qrPayload && (
              <div className="dropzone-qr-card">
                <div className="dropzone-qr-head">
                  <div className="dropzone-qr-title-group">
                    {dropPhase === "qr-direct" ? (
                      <Link2 size={15} strokeWidth={2.2} className="dropzone-qr-icon" />
                    ) : dropPhase === "qr-text" ? (
                      <FileText size={15} strokeWidth={2.2} className="dropzone-qr-icon" />
                    ) : (
                      <Smartphone size={15} strokeWidth={2.2} className="dropzone-qr-icon" />
                    )}
                    <span>
                      {dropPhase === "qr-direct"
                        ? "Send Link"
                        : dropPhase === "qr-text"
                        ? "Send Text"
                        : "Send to Phone"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="dropzone-close-btn"
                    onClick={handleCloseQr}
                  >
                    Close
                  </button>
                </div>

                <div
                  className="dropzone-qr-box"
                  dangerouslySetInnerHTML={{ __html: qrPayload.qrSvg }}
                  aria-label="QR code to share content with phone"
                />

                <div className="dropzone-qr-files">
                  {dropPhase === "qr" && qrPayload.files ? (
                    qrPayload.files.length === 1 ? (
                      <>
                        <span
                          className="dropzone-qr-filename"
                          title={qrPayload.files[0].fileName}
                        >
                          {qrPayload.files[0].fileName}
                        </span>
                        <span className="dropzone-qr-size">
                          {formatDropFileSize(qrPayload.files[0].size)}
                        </span>
                      </>
                    ) : (
                      <span className="dropzone-qr-filename">
                        {qrPayload.files.length} files ready to download
                      </span>
                    )
                  ) : (
                    <span
                      className="dropzone-qr-filename"
                      title={qrPayload.preview ?? qrPayload.url}
                    >
                      {qrPayload.preview ?? qrPayload.url}
                    </span>
                  )}
                </div>

                <p className="dropzone-qr-hint">
                  {qrLiveStatus?.status === "downloading"
                    ? `Phone downloading… ${qrLiveStatus.percent}%`
                    : qrLiveStatus?.status === "downloaded"
                    ? `${qrLiveStatus.completedFiles}/${qrLiveStatus.totalFiles} downloaded`
                    : qrLiveStatus?.status === "connected"
                    ? "Phone connected — ready to save"
                    : dropPhase === "qr-direct"
                    ? "Scan to open link on phone"
                    : dropPhase === "qr-text"
                    ? "Scan to copy text on phone"
                    : "Scan with your phone on the same Wi-Fi"}
                </p>
              </div>
            )}
        </aside>
      )}

      {/* Collapsed centered top notch — single unified SVG path + priority edge-hugging progress/alerts */}
      <button
        ref={notchRef}
        type="button"
        className={`top-notch${notchMode === "transfer" ? " is-transferring" : ""}${
          notchMode === "connectivity" ? " is-connectivity" : ""
        }${notchMode === "charging" ? " is-charging" : ""}${
          notchMode === "charging" && isChargingFull ? " is-charging-full" : ""
        }${transfer?.status === "done" ? " is-transfer-done" : ""}${
          transfer?.status === "error" ? " is-transfer-error" : ""
        }`}
        onMouseEnter={handleMouseEnter}
        onClick={handleMouseEnter}
        aria-label={
          notchMode === "transfer" && transfer
            ? `${notchLabel}. ${transferDirectionLabel}: ${transfer.fileName}, ${Math.round(transferPercent)}%`
            : notchMode === "connectivity"
            ? connectivityText
            : notchMode === "charging"
            ? `${notchLabel}. ${isChargingFull ? "Fully charged" : "Charging"} ${chargingPercent}%`
            : `Reveal top bar. ${notchLabel}`
        }
        tabIndex={isExpanded ? -1 : 0}
      >
        <svg
          className="top-notch-bg"
          viewBox={`0 0 ${Math.max(80, notchWidth)} 30`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={notchSvgPath} fill="var(--glass-bg)" />
        </svg>

        {showProgressSvg && (
          <svg
            className="top-notch-progress"
            viewBox={`0 0 ${Math.max(80, notchWidth)} 30`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="notch-progress-gradient"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor="#7AD896" />
                <stop offset="100%" stopColor="#9EE8B5" />
              </linearGradient>
              <filter
                id="notch-progress-glow"
                x="-20%"
                y="-60%"
                width="140%"
                height="220%"
              >
                <feGaussianBlur stdDeviation="2.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter
                id="notch-charge-red-glow"
                x="-20%"
                y="-60%"
                width="140%"
                height="220%"
              >
                <feGaussianBlur stdDeviation="2.4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter
                id="notch-charge-white-glow"
                x="-20%"
                y="-60%"
                width="140%"
                height="220%"
              >
                <feGaussianBlur stdDeviation="2.1" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <path
              className="top-notch-progress-track"
              d={notchProgressPath}
              fill="none"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <path
              className={`top-notch-progress-stroke${
                notchMode === "transfer" && transfer?.status === "error" ? " is-error" : ""
              }${notchMode === "charging" ? " is-charging" : ""}`}
              d={notchProgressPath}
              fill="none"
              stroke={progressStrokeColor}
              strokeWidth={3}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray="100"
              strokeDashoffset={100 - progressValue}
              filter={progressFilter}
              style={{
                opacity:
                  notchMode === "charging"
                    ? 1
                    : progressValue > 0 ||
                      transfer?.status === "done" ||
                      transfer?.status === "error"
                    ? 1
                    : 0,
              }}
            />
          </svg>
        )}

        <span className="top-notch-content">
          <span
            className={`top-notch-clock${
              notchMode === "connectivity" ? " is-hidden-for-alert" : ""
            }`}
            aria-hidden={notchMode === "connectivity"}
          >
            {notchLabel}
          </span>

          {notchMode === "connectivity" && connectivityAlert && (
            <span
              className={`top-notch-connectivity${
                connectivityAlert.connected ? " is-connected" : " is-disconnected"
              }`}
            >
              <span className="top-notch-conn-icon" aria-hidden="true">
                {connectivityAlert.kind === "bluetooth" ? (
                  connectivityAlert.connected ? (
                    <Bluetooth size={13} strokeWidth={2.3} />
                  ) : (
                    <BluetoothOff size={13} strokeWidth={2.3} />
                  )
                ) : connectivityAlert.connected ? (
                  <Wifi size={13} strokeWidth={2.3} />
                ) : (
                  <WifiOff size={13} strokeWidth={2.3} />
                )}
              </span>
              <span className="top-notch-marquee-viewport">
                <span
                  key={`${connectivityAlert.kind}-${connectivityAlert.connected}-${connectivityAlert.name}`}
                  className="top-notch-marquee-track"
                >
                  <span className="top-notch-marquee-text">{connectivityText}</span>
                  <span className="top-notch-marquee-text" aria-hidden="true">
                    {connectivityText}
                  </span>
                </span>
              </span>
            </span>
          )}

          {notchMode !== "connectivity" && (
            <>
              <span
                className={`top-notch-transfer-slot${
                  notchMode === "transfer" ? " is-visible" : ""
                }`}
                aria-hidden={notchMode !== "transfer"}
              >
                <span className="top-notch-transfer-inner">
                  {notchMode === "transfer" && transfer && (
                    <>
                      <span className="top-notch-transfer-sep" aria-hidden="true" />
                      {transfer.status === "done" ? (
                        <span className="top-notch-transfer-done">
                          <Check size={13} strokeWidth={3} />
                        </span>
                      ) : transfer.status === "error" ? (
                        <span className="top-notch-transfer-error">
                          <X size={13} strokeWidth={2.8} />
                        </span>
                      ) : (
                        <span className="top-notch-transfer-live">
                          {transfer.direction === "receive" ? (
                            <FileDown
                              size={13}
                              strokeWidth={2.2}
                              className="top-notch-transfer-icon"
                            />
                          ) : (
                            <FileUp
                              size={13}
                              strokeWidth={2.2}
                              className="top-notch-transfer-icon"
                            />
                          )}
                          <span className="top-notch-transfer-pct">
                            {Math.round(transferPercent)}%
                          </span>
                        </span>
                      )}
                    </>
                  )}
                </span>
              </span>

              <span
                className={`top-notch-charge-slot${
                  notchMode === "charging" ? " is-visible" : ""
                }${isChargingFull ? " is-full" : ""}`}
                aria-hidden={notchMode !== "charging"}
              >
                <span className="top-notch-charge-inner">
                  {notchMode === "charging" && (
                    <>
                      <span className="top-notch-transfer-sep" aria-hidden="true" />
                      <span className="top-notch-charge-live">
                        <Zap
                          size={12}
                          strokeWidth={2.5}
                          fill="currentColor"
                          className="top-notch-charge-icon"
                        />
                        <span className="top-notch-charge-pct">{chargingPercent}%</span>
                      </span>
                    </>
                  )}
                </span>
              </span>
            </>
          )}
        </span>
      </button>

      <header
        className="topbar m3-glass"
        aria-label="Auralis top bar"
        onMouseEnter={handleMouseEnter}
      >
        {/* Left — Brand mark & Workspace Navigation Pills */}
        <div className="topbar-left">
          <button
            type="button"
            className="brand-mark"
            onClick={() => handleNavClick("home")}
            title="Auralis Home"
            aria-label="Auralis Home"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M12 3.5L4.75 19.5h3.1l1.55-3.6h5.2l1.55 3.6h3.1L12 3.5zm-1.45 9.65L12 9.65l1.45 3.5h-2.9z"
                fill="currentColor"
              />
            </svg>
          </button>

          <nav className="nav-pills" role="tablist" aria-label="Workspace navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`nav-pill${isActive ? " is-active" : ""}`}
                  onClick={() => handleNavClick(id)}
                  title={
                    id === "home"
                      ? isDesktopShown
                        ? "Restore minimized windows"
                        : "Show desktop / Home"
                      : label
                  }
                  aria-pressed={id === "home" ? isDesktopShown : undefined}
                >
                  <Icon size={15} strokeWidth={2} className="nav-pill-icon" />
                  <span className="nav-pill-label">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Center — Global Search Pill */}
        <div className="topbar-center">
          <form
            className={`search-pill${isSearchFocused ? " is-focused" : ""}`}
            onSubmit={handleSearchSubmit}
            role="search"
          >
            <Search size={14} strokeWidth={2.1} className="search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              className="search-input"
              placeholder="Search apps, files, or Google..."
              aria-label="Global search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onFocus={() => {
                isSearchFocusedRef.current = true;
                setIsSearchFocused(true);
                clearHideTimer();
              }}
              onBlur={() => {
                isSearchFocusedRef.current = false;
                setIsSearchFocused(false);
                if (activePopoverRef.current === "none") {
                  setPopoverWindowOpen(false, false);
                }
                if (!isPointerInsideRef.current && activePopoverRef.current === "none") {
                  scheduleHide();
                }
              }}
              onKeyDown={handleSearchKeyDown}
            />
            {searchQuery ? (
              <button
                type="button"
                className="search-clear"
                onClick={handleClearSearch}
                aria-label="Clear search"
              >
                <X size={12} strokeWidth={2.2} />
              </button>
            ) : (
              !isSearchFocused && <span className="search-shortcut">Ctrl K</span>
            )}
          </form>
        </div>

        {/* Right — System Tray & Status */}
        <div className="topbar-right">
          {(mediaStatus || hasLinkedMusic) && (
            <button
              type="button"
              className={`now-playing-btn${mediaStatus?.is_playing ? "" : " is-paused"}`}
              onMouseEnter={() => openPopover("media")}
              onMouseLeave={schedulePopoverClose}
              onClick={() => {
                if (mediaStatus) {
                  handleMediaControl("play_pause");
                } else if (musicLaunchUri) {
                  openSystemUri(musicLaunchUri);
                }
              }}
              title={
                mediaStatus
                  ? `${mediaStatus.title}${mediaStatus.artist ? ` — ${mediaStatus.artist}` : ""} (hover for controls)`
                  : `Open ${musicMeta.label} (hover for options)`
              }
              aria-label={
                mediaStatus
                  ? `Now playing: ${mediaStatus.title}`
                  : `${musicMeta.label} player`
              }
              aria-expanded={activePopover === "media"}
            >
              {mediaArtSrc && (
                <img
                  src={mediaArtSrc}
                  alt=""
                  className="now-playing-mini-art"
                  onError={() => setFailedMediaArt(mediaArtSrc)}
                />
              )}
              <span
                className={`eq-bars${mediaStatus?.is_playing ? " is-playing" : ""}`}
                aria-hidden="true"
              >
                <span className="eq-bar" />
                <span className="eq-bar" />
                <span className="eq-bar" />
              </span>
            </button>
          )}

          <div className="tray-group" aria-label="System status">
            {dropToPhoneEnabled && (
              <button
                type="button"
                className="tray-btn tray-btn--bell"
                onMouseEnter={() => void refreshClipboardKind()}
                onClick={() => void handleSendClipboard()}
                title={
                  linkConnected
                    ? "Auralis Link connected — Click to send clipboard"
                    : clipboardKind === "url"
                    ? "Send copied link to Phone"
                    : clipboardKind === "text"
                    ? "Send copied text to Phone"
                    : "Send clipboard link or text to Phone"
                }
                aria-label="Send clipboard link or text to Phone"
              >
                {clipboardKind === "url" ? (
                  <Link2 size={15} strokeWidth={2} />
                ) : (
                  <Clipboard size={15} strokeWidth={2} />
                )}
                {linkConnected && (
                  <span className="notif-dot-badge" aria-hidden="true" />
                )}
              </button>
            )}

            {onToggleTheme && (
              <button
                type="button"
                className="tray-btn"
                onClick={onToggleTheme}
                title={themeLabel}
                aria-label={`${themeLabel}. Click to cycle theme mode`}
              >
                <ThemeIcon size={15} strokeWidth={2} />
              </button>
            )}

            <button
              type="button"
              className={`tray-btn${
                btStatus.enabled && btStatus.devices.some((d) => d.connected)
                  ? " is-bt-connected"
                  : ""
              }`}
              onMouseEnter={() => openPopover("bluetooth")}
              onMouseLeave={schedulePopoverClose}
              onClick={() => openSystemUri("ms-settings:bluetooth")}
              title="Bluetooth (hover for devices, click for settings)"
              aria-label="Bluetooth devices and settings"
              aria-expanded={activePopover === "bluetooth"}
            >
              <Bluetooth size={15} strokeWidth={2} />
            </button>

            <button
              type="button"
              className="tray-btn"
              onMouseEnter={() => openPopover("wifi")}
              onMouseLeave={schedulePopoverClose}
              onClick={() => openSystemUri("ms-settings:network-wifi")}
              title="Wi-Fi (hover for networks, click for settings)"
              aria-label="Wi-Fi networks and settings"
              aria-expanded={activePopover === "wifi"}
            >
              <TrayWifiIcon size={15} strokeWidth={2} />
            </button>

            <button
              type="button"
              className="tray-btn"
              onMouseEnter={() => openPopover("sound")}
              onMouseLeave={schedulePopoverClose}
              onWheel={handleVolumeWheel}
              onClick={() => openSystemUri("ms-settings:sound")}
              title={`Volume: ${volume.muted ? "Muted" : `${volume.level}%`} (hover or scroll to adjust)`}
              aria-label={`Volume ${volume.muted ? "muted" : `${volume.level} percent`}`}
              aria-expanded={activePopover === "sound"}
            >
              <VolumeIcon size={15} strokeWidth={2} />
            </button>

            <button
              type="button"
              className="tray-btn tray-btn--bell"
              onMouseEnter={() => openPopover("notifications")}
              onMouseLeave={schedulePopoverClose}
              onClick={() => openSystemUri("ms-settings:notifications")}
              title={
                notifications.length > 0
                  ? `Notifications (${notifications.length})`
                  : "Notifications (hover to view)"
              }
              aria-label="Notifications"
              aria-expanded={activePopover === "notifications"}
            >
              <Bell size={15} strokeWidth={2} />
              {notifications.length > 0 && (
                <span className="notif-dot-badge" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className={`${batteryClasses}${isFullCharging ? " is-full-charge-badge" : ""}`}
              onClick={() => openSystemUri("ms-settings:batterysaver")}
              title={isFullCharging ? "Battery 100% Full — Plugged in" : batteryTooltip}
              aria-label={isFullCharging ? "Battery 100% Full — Plugged in" : batteryTooltip}
            >
              {isFullCharging ? (
                <>
                  <Zap
                    size={13}
                    strokeWidth={2.4}
                    fill="currentColor"
                    className="full-charge-bolt"
                    aria-hidden="true"
                  />
                  <span className="battery-label">100% Full</span>
                </>
              ) : (
                <>
                  <BatteryIcon size={16} strokeWidth={2} />
                  {battery.has_battery && (
                    <span className="battery-label">{battery.percentage}%</span>
                  )}
                </>
              )}
            </button>
          </div>

          <span className="tray-divider" aria-hidden="true" />

          <button
            type="button"
            className="clock-btn"
            onMouseEnter={() => openPopover("calendar")}
            onMouseLeave={schedulePopoverClose}
            onClick={() => openSystemUri("ms-settings:dateandtime")}
            title="Date & time settings"
            aria-label={`Current time: ${formattedNow}. Hover for calendar or click for settings`}
            aria-expanded={activePopover === "calendar"}
          >
            {formattedNow}
          </button>

          <button
            type="button"
            className="avatar-btn"
            onMouseEnter={() => openPopover("profile")}
            onMouseLeave={schedulePopoverClose}
            onClick={() => openSystemUri("ms-settings:yourinfo")}
            title={
              userProfile
                ? `${userProfile.display_name} — Click for Account settings`
                : "Account settings"
            }
            aria-label="User profile and account settings"
            aria-expanded={activePopover === "profile"}
          >
            {userProfile?.avatar_base64 ? (
              <img
                src={userProfile.avatar_base64}
                alt={userProfile.display_name}
                className="avatar-img"
              />
            ) : userProfile ? (
              getInitials(userProfile.display_name)
            ) : userInitials ? (
              userInitials
            ) : (
              <User size={15} strokeWidth={2.2} />
            )}
          </button>
        </div>
      </header>

      {/* Sleek Transfer Details Row — visible ONLY on hover/expanded bar during an active transfer */}
      {isExpanded && transfer && dropPhase === "idle" && !isSearchDropdownOpen && (
        <aside
          className={`topbar-transfer-row m3-glass is-${transfer.status}`}
          aria-live="polite"
          aria-label="Active file transfer"
          onMouseEnter={() => {
            clearHideTimer();
            isPointerInsideRef.current = true;
          }}
        >
          <span
            className={`topbar-transfer-badge${
              transfer.status === "done"
                ? " is-done"
                : transfer.status === "error"
                ? " is-error"
                : ""
            }`}
            aria-hidden="true"
          >
            {transfer.status === "done" ? (
              <Check size={14} strokeWidth={3} />
            ) : transfer.status === "error" ? (
              <X size={14} strokeWidth={2.6} />
            ) : transfer.direction === "receive" ? (
              <FileDown size={14} strokeWidth={2.2} />
            ) : (
              <FileUp size={14} strokeWidth={2.2} />
            )}
          </span>

          <div className="topbar-transfer-meta">
            <span className="topbar-transfer-direction">{transferDirectionLabel}</span>
            <span className="topbar-transfer-filename" title={transfer.fileName}>
              {transfer.fileName}
            </span>
          </div>

          {transfer.status === "done" && transfer.receivedPath ? (
            <button
              type="button"
              className="topbar-transfer-action-btn"
              onClick={() => {
                void invoke("open_search_result", {
                  path: transfer.receivedPath,
                }).catch(() => {});
                handleDismissTransfer();
              }}
            >
              Open
            </button>
          ) : (
            <span className="topbar-transfer-pct">
              {transfer.status === "error" ? "Err" : `${Math.round(transferPercent)}%`}
            </span>
          )}

          <button
            type="button"
            className="topbar-transfer-close"
            onClick={handleDismissTransfer}
            aria-label="Dismiss transfer indicator"
            title="Dismiss"
          >
            <X size={13} strokeWidth={2.2} />
          </button>

          <span
            className="topbar-transfer-rail"
            aria-hidden="true"
            style={{
              width: `${transferPercent}%`,
              opacity: transferPercent > 0 ? 1 : 0,
            }}
          />
        </aside>
      )}

      {/* Unified System Search Dropdown (Apps + Files + Google Fallback) */}
      {isSearchDropdownOpen && (
        <aside
          className="search-popover m3-glass"
          role="listbox"
          aria-label="Search results"
          onMouseEnter={() => {
            clearHideTimer();
            isPointerInsideRef.current = true;
          }}
          onMouseLeave={() => {
            isPointerInsideRef.current = false;
          }}
        >
          {appResults.length > 0 && (
            <div className="search-group">
              <div className="search-group-label">Apps</div>
              {appResults.map((item, idx) => {
                const isSelected = searchActiveIndex === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`search-result-item${isSelected ? " is-selected" : ""}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setSearchActiveIndex(idx)}
                    onClick={() => executeSearchOption({ type: "local", result: item })}
                  >
                    <span className="search-result-icon search-result-icon--app" aria-hidden="true">
                      <AppWindow size={15} strokeWidth={2} />
                    </span>
                    <span className="search-result-text">
                      <span className="search-result-title">{item.title}</span>
                      <span className="search-result-subtitle">{item.subtitle}</span>
                    </span>
                    <span className="search-result-hint">Open</span>
                  </button>
                );
              })}
            </div>
          )}

          {fileResults.length > 0 && (
            <div className="search-group">
              <div className="search-group-label">Files</div>
              {fileResults.map((item, idx) => {
                const optionIndex = appResults.length + idx;
                const isSelected = searchActiveIndex === optionIndex;
                const Icon = item.kind === "folder" ? Folder : FileText;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`search-result-item${isSelected ? " is-selected" : ""}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setSearchActiveIndex(optionIndex)}
                    onClick={() => executeSearchOption({ type: "local", result: item })}
                  >
                    <span className="search-result-icon search-result-icon--file" aria-hidden="true">
                      <Icon size={15} strokeWidth={2} />
                    </span>
                    <span className="search-result-text">
                      <span className="search-result-title">{item.title}</span>
                      <span className="search-result-subtitle">{item.subtitle}</span>
                    </span>
                    <span className="search-result-hint">
                      {item.kind === "folder" ? "Folder" : "File"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {isSearching && appResults.length === 0 && fileResults.length === 0 && (
            <div className="search-empty-state">Searching apps and files...</div>
          )}

          {!isSearching && appResults.length === 0 && fileResults.length === 0 && (
            <div className="search-empty-state">No local apps or files matched</div>
          )}

          <div className="search-group search-group--google">
            {(() => {
              const googleIdx = appResults.length + fileResults.length;
              const isSelected = searchActiveIndex === googleIdx;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`search-result-item search-result-item--google${
                    isSelected ? " is-selected" : ""
                  }`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setSearchActiveIndex(googleIdx)}
                  onClick={() =>
                    executeSearchOption({ type: "google", query: trimmedSearch })
                  }
                >
                  <span className="search-result-icon search-result-icon--google" aria-hidden="true">
                    <Globe size={15} strokeWidth={2} />
                  </span>
                  <span className="search-result-text">
                    <span className="search-result-title">
                      Search Google for &ldquo;{trimmedSearch}&rdquo;
                    </span>
                    <span className="search-result-subtitle">Open in default browser</span>
                  </span>
                  <ExternalLink size={13} strokeWidth={2} className="search-result-ext" aria-hidden="true" />
                </button>
              );
            })()}
          </div>
        </aside>
      )}

      {/* Notifications Hover Panel */}
      {activePopover === "notifications" && isExpanded && (
        <aside
          className="notif-popover m3-glass"
          aria-label="Windows notifications"
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
        >
          <div className="popover-row-header">
            <span className="popover-title-group">
              <Bell size={15} strokeWidth={2.1} aria-hidden="true" />
              Notifications
            </span>
            <div className="popover-actions-group">
              {notifications.length > 0 && (
                <>
                  <span className="popover-percent-badge">{notifications.length}</span>
                  <button
                    type="button"
                    className="notif-clear-all-btn"
                    onClick={handleClearAllNotifications}
                    title="Clear all notifications"
                    aria-label="Clear all notifications"
                  >
                    <Trash2 size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>Clear All</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className={`popover-icon-btn${isLoadingNotifs ? " is-spinning" : ""}`}
                onClick={() => void fetchNotifications()}
                title="Refresh notifications"
                aria-label="Refresh notifications"
              >
                <RefreshCw size={14} strokeWidth={2.2} />
              </button>
            </div>
          </div>

          {notifNotice && <p className="wifi-notice">{notifNotice}</p>}

          <div className="notif-list" role="list">
            {isLoadingNotifs && notifications.length === 0 ? (
              <p className="wifi-empty">Checking notifications...</p>
            ) : notifications.length === 0 ? (
              <p className="wifi-empty">No notifications</p>
            ) : (
              notifications.map((item) => (
                <div key={item.id} className="notif-card" role="listitem">
                  <div className="notif-card-meta">
                    <span className="notif-app-name">{item.app_name}</span>
                    <span className="notif-time">{item.timestamp}</span>
                  </div>
                  {item.title && <p className="notif-title">{item.title}</p>}
                  {item.body && <p className="notif-body">{item.body}</p>}
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            className="wifi-footer-link"
            onClick={() => openSystemUri("ms-settings:notifications")}
          >
            <span>Notification settings</span>
            <span aria-hidden="true">→</span>
          </button>
        </aside>
      )}

      {/* Profile Hover Popover */}
      {activePopover === "profile" && isExpanded && (
        <aside
          className="profile-popover m3-glass"
          aria-label="User profile menu"
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
        >
          <div className="profile-header">
            <div className="profile-avatar-lg">
              {userProfile?.avatar_base64 ? (
                <img
                  src={userProfile.avatar_base64}
                  alt={userProfile.display_name}
                  className="avatar-img"
                />
              ) : userProfile ? (
                getInitials(userProfile.display_name)
              ) : userInitials ? (
                userInitials
              ) : (
                <User size={22} strokeWidth={2} />
              )}
            </div>
            <div className="profile-meta">
              <p className="profile-display-name">
                {userProfile?.display_name ?? "Windows User"}
              </p>
              <p className="profile-subtext">
                {userProfile?.email ?? userProfile?.username ?? "Local account"}
              </p>
              <span className="profile-account-pill">
                {userProfile?.account_type ?? "Local Account"}
              </span>
            </div>
          </div>

          <div className="profile-divider" aria-hidden="true" />

          <div className="profile-actions">
            <button
              type="button"
              className="profile-action-btn"
              onClick={() => openSystemUri("ms-settings:yourinfo")}
            >
              <UserCog size={15} strokeWidth={2} />
              <span>Account Settings</span>
            </button>

            <button
              type="button"
              className="profile-action-btn"
              onClick={() => {
                void invoke("open_settings_window").catch((err) => {
                  console.warn("[Auralis TopBar] Could not open Settings:", err);
                });
              }}
            >
              <Settings size={15} strokeWidth={2} />
              <span>Auralis Settings</span>
            </button>

            <button
              type="button"
              className="profile-action-btn"
              onClick={() => {
                void invoke("lock_workstation").catch((err) => {
                  console.warn("[Auralis TopBar] Could not lock screen:", err);
                });
              }}
            >
              <LogOut size={15} strokeWidth={2} />
              <span>Lock Screen</span>
            </button>

            <div className="profile-divider" style={{ margin: "4px 0" }} aria-hidden="true" />

            <button
              type="button"
              className="profile-action-btn profile-action-btn--danger"
              onClick={() => {
                void invoke("quit_app").catch((err) => {
                  console.warn("[Auralis TopBar] Could not quit app:", err);
                });
              }}
            >
              <Power size={15} strokeWidth={2} />
              <span>Quit Auralis</span>
            </button>
          </div>
        </aside>
      )}

      {/* Bluetooth Hover Popover */}
      {activePopover === "bluetooth" && isExpanded && (
        <aside
          className="bt-popover m3-glass"
          aria-label="Bluetooth devices"
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
        >
          <div className="popover-row-header">
            <span className="popover-title-group">
              <Bluetooth size={15} strokeWidth={2.1} aria-hidden="true" />
              Bluetooth
            </span>
            <div className="popover-actions-group">
              <button
                type="button"
                className={`popover-icon-btn${isScanningBt ? " is-spinning" : ""}`}
                onClick={() => void fetchBluetooth()}
                title="Refresh devices"
                aria-label="Refresh Bluetooth devices"
              >
                <RefreshCw size={14} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={btStatus.enabled}
                aria-label="Toggle Bluetooth"
                className={`wifi-switch${btStatus.enabled ? " is-on" : ""}`}
                onClick={() => void handleToggleBluetooth()}
              >
                <span className="wifi-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </div>

          {btNotice && <p className="wifi-notice">{btNotice}</p>}

          <div className="wifi-list" role="list">
            {!btStatus.enabled ? (
              <p className="wifi-empty">Bluetooth is turned off</p>
            ) : isScanningBt && btStatus.devices.length === 0 ? (
              <p className="wifi-empty">Checking devices...</p>
            ) : btStatus.devices.length === 0 ? (
              <p className="wifi-empty">No paired devices found</p>
            ) : (
              btStatus.devices.map((device) => {
                const DeviceIcon = getBtDeviceIcon(device.device_type);
                return (
                  <div
                    key={device.name}
                    role="listitem"
                    className={`bt-device-row${device.connected ? " is-connected" : ""}`}
                  >
                    <DeviceIcon size={15} strokeWidth={2.1} className="wifi-item-icon" />
                    <div className="wifi-item-info">
                      <span className="wifi-ssid">{device.name}</span>
                    </div>
                    {device.connected && <span className="bt-device-badge">Connected</span>}
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            className="wifi-footer-link"
            onClick={() => openSystemUri("ms-settings:bluetooth")}
          >
            <span>More Bluetooth settings</span>
            <span aria-hidden="true">→</span>
          </button>
        </aside>
      )}

      {/* Live Media Controls Hover Popover */}
      {activePopover === "media" && isExpanded && (
        <aside
          className="media-popover m3-glass"
          aria-label="Now playing media controls"
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
        >
          {!mediaStatus ? (
            <>
              <div className="media-popover-head">
                <span className="popover-title-group">
                  {hasLinkedMusic ? musicMeta.shortLabel : "Media"}
                </span>
                {hasLinkedMusic && musicLaunchUri && (
                  <button
                    type="button"
                    className="media-open-btn"
                    onClick={() => openSystemUri(musicLaunchUri)}
                  >
                    <span>Open App</span>
                    <ExternalLink size={11} strokeWidth={2.2} />
                  </button>
                )}
              </div>
              <p className="wifi-empty">Nothing playing right now</p>
            </>
          ) : (
            <>
              <div className="media-popover-head">
                <span className="popover-title-group">
                  <span
                    className={`eq-bars${mediaStatus.is_playing ? " is-playing" : ""}`}
                    aria-hidden="true"
                  >
                    <span className="eq-bar" />
                    <span className="eq-bar" />
                    <span className="eq-bar" />
                  </span>
                  Now Playing
                </span>
                <div className="popover-actions-group">
                  {mediaStatus.source_app && (
                    <span className="media-source-badge">{mediaStatus.source_app}</span>
                  )}
                  {hasLinkedMusic && musicLaunchUri && (
                    <button
                      type="button"
                      className="media-open-btn"
                      onClick={() => openSystemUri(musicLaunchUri)}
                      title={`Open ${musicMeta.label}`}
                    >
                      <span>{musicMeta.shortLabel}</span>
                      <ExternalLink size={10} strokeWidth={2.2} />
                    </button>
                  )}
                </div>
              </div>

              <div className="media-popover-body">
                <div className="media-popover-art" aria-hidden="true">
                  <Disc3 size={22} strokeWidth={1.8} />
                  {mediaArtSrc && (
                    <img
                      key={mediaArtSrc}
                      src={mediaArtSrc}
                      alt=""
                      className={`media-popover-art-img${
                        loadedMediaArt === mediaArtSrc ? " is-loaded" : ""
                      }`}
                      onLoad={() => setLoadedMediaArt(mediaArtSrc)}
                      onError={() => setFailedMediaArt(mediaArtSrc)}
                    />
                  )}
                </div>
                <div className="media-popover-meta" style={{ flex: 1 }}>
                  <p className="media-popover-title" title={mediaStatus.title}>
                    {mediaStatus.title}
                  </p>
                  {mediaStatus.artist && (
                    <p className="media-popover-artist" title={mediaStatus.artist}>
                      {mediaStatus.artist}
                    </p>
                  )}
                </div>
              </div>

              <div className="media-popover-progress">
                <div className="media-popover-track">
                  <div
                    className="media-popover-fill"
                    style={{
                      width: `${
                        mediaStatus.duration_secs > 0
                          ? Math.min(100, (mediaDisplayPos / mediaStatus.duration_secs) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <div className="media-popover-times">
                  <span>{formatDuration(mediaDisplayPos)}</span>
                  <span>
                    {mediaStatus.duration_secs > 0
                      ? formatDuration(mediaStatus.duration_secs)
                      : "--:--"}
                  </span>
                </div>
              </div>

              <div className="media-popover-controls">
                <button
                  type="button"
                  className="media-ctrl-btn"
                  onClick={() => handleMediaControl("prev")}
                  aria-label="Previous track"
                >
                  <SkipBack size={16} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="media-ctrl-btn media-ctrl-btn--play"
                  onClick={() => handleMediaControl("play_pause")}
                  aria-label={mediaStatus.is_playing ? "Pause" : "Play"}
                >
                  {mediaStatus.is_playing ? (
                    <Pause size={17} strokeWidth={2.2} fill="currentColor" />
                  ) : (
                    <Play size={17} strokeWidth={2.2} fill="currentColor" style={{ marginLeft: 2 }} />
                  )}
                </button>
                <button
                  type="button"
                  className="media-ctrl-btn"
                  onClick={() => handleMediaControl("next")}
                  aria-label="Next track"
                >
                  <SkipForward size={16} strokeWidth={2} />
                </button>
              </div>
            </>
          )}
        </aside>
      )}

      {/* Sound / Volume Hover Popover */}
      {activePopover === "sound" && isExpanded && (
        <aside
          className="sound-popover m3-glass"
          aria-label="Audio volume control"
          tabIndex={0}
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
          onWheel={handleVolumeWheel}
          onKeyDown={handleVolumeKeyDown}
        >
          <div className="popover-row-header">
            <span className="popover-title-group">
              <VolumeIcon size={15} strokeWidth={2.1} aria-hidden="true" />
              Sound
            </span>
            <div className="popover-actions-group">
              <span className="popover-percent-badge">
                {volume.muted ? "Muted" : `${volume.level}%`}
              </span>
              <button
                type="button"
                className={`popover-icon-btn${volume.muted ? " is-muted" : ""}`}
                onClick={handleToggleMute}
                title={volume.muted ? "Unmute" : "Mute"}
                aria-label={volume.muted ? "Unmute system audio" : "Mute system audio"}
              >
                <VolumeIcon size={15} strokeWidth={2.1} />
              </button>
            </div>
          </div>

          <div className="volume-slider-wrap">
            <input
              type="range"
              className={`volume-slider${volume.muted ? " is-muted" : ""}`}
              style={sliderStyle}
              min={0}
              max={100}
              step={1}
              value={volume.level}
              onChange={(event) => applyVolumeLevel(Number(event.target.value))}
              aria-label="Master volume"
            />
          </div>

          <p className="popover-hint">Scroll wheel or ↑ / ↓ keys to adjust</p>
        </aside>
      )}

      {/* Wi-Fi Hover Popover */}
      {activePopover === "wifi" && isExpanded && (
        <aside
          className="wifi-popover m3-glass"
          aria-label="Wi-Fi networks"
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
        >
          <div className="popover-row-header">
            <span className="popover-title-group">
              <TrayWifiIcon size={15} strokeWidth={2.1} aria-hidden="true" />
              Wi-Fi
            </span>
            <div className="popover-actions-group">
              <button
                type="button"
                className={`popover-icon-btn${isScanningWifi ? " is-spinning" : ""}`}
                onClick={() => void fetchWifi()}
                title="Refresh networks"
                aria-label="Refresh Wi-Fi networks"
              >
                <RefreshCw size={14} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={wifiState.enabled}
                aria-label="Toggle Wi-Fi"
                className={`wifi-switch${wifiState.enabled ? " is-on" : ""}`}
                onClick={() => void handleToggleWifi()}
              >
                <span className="wifi-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </div>

          {wifiNotice && <p className="wifi-notice">{wifiNotice}</p>}

          <div className="wifi-list" role="list">
            {!wifiState.enabled ? (
              <p className="wifi-empty">Wi-Fi is turned off</p>
            ) : isScanningWifi && wifiState.networks.length === 0 ? (
              <p className="wifi-empty">Scanning networks...</p>
            ) : wifiState.networks.length === 0 ? (
              <p className="wifi-empty">No networks found</p>
            ) : (
              wifiState.networks.map((net) => {
                const isConnected = wifiState.connected_ssid === net.ssid;
                const isConnecting = connectingSsid === net.ssid;
                const SignalIcon = getSignalIcon(net.signal);

                return (
                  <button
                    key={net.ssid}
                    type="button"
                    role="listitem"
                    className={`wifi-item${isConnected ? " is-connected" : ""}`}
                    onClick={() => {
                      if (!isConnected) void handleConnectWifi(net.ssid);
                    }}
                    title={
                      isConnected
                        ? `${net.ssid} (Connected • ${net.signal}%)`
                        : `Connect to ${net.ssid} (${net.signal}%)`
                    }
                  >
                    <SignalIcon size={15} strokeWidth={2.1} className="wifi-item-icon" />
                    <div className="wifi-item-info">
                      <span className="wifi-ssid">{net.ssid}</span>
                      <span className="wifi-status-text">
                        {isConnected
                          ? "Connected"
                          : isConnecting
                          ? "Connecting..."
                          : `${net.signal}% signal`}
                      </span>
                    </div>
                    {net.secured && (
                      <Lock size={12} strokeWidth={2.2} className="wifi-lock" aria-label="Secured" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            className="wifi-footer-link"
            onClick={() => openSystemUri("ms-settings:network-wifi")}
          >
            <span>More Wi-Fi settings</span>
            <span aria-hidden="true">→</span>
          </button>
        </aside>
      )}

      {/* Date & Time Hover Popover (Live Clock + Mini Month Calendar) */}
      {activePopover === "calendar" && isExpanded && (
        <aside
          className="clock-popover m3-glass"
          aria-label="Calendar and live clock"
          onMouseEnter={handlePopoverEnter}
          onMouseLeave={handlePopoverLeave}
        >
          <div className="popover-clock-header">
            <span className="popover-live-time">{formatTimeWithSeconds(popoverClock)}</span>
            <span className="popover-full-date">{formatFullDate(popoverClock)}</span>
          </div>

          <div className="calendar-nav">
            <span className="calendar-month-label">{calendarMonthLabel}</span>
            <div className="calendar-nav-btns">
              <button
                type="button"
                className="calendar-nav-btn"
                onClick={handlePrevMonth}
                aria-label="Previous month"
              >
                <ChevronLeft size={15} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                className="calendar-nav-btn"
                onClick={handleNextMonth}
                aria-label="Next month"
              >
                <ChevronRight size={15} strokeWidth={2.2} />
              </button>
            </div>
          </div>

          <div className="calendar-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day, idx) => (
              <span key={`${day}-${idx}`} className="calendar-weekday">
                {day}
              </span>
            ))}
          </div>

          <div className="calendar-grid" role="grid" aria-label={calendarMonthLabel}>
            {calendarCells.map((cell) => (
              <span
                key={cell.key}
                className={`calendar-day${cell.isOutside ? " is-outside" : ""}${
                  cell.isToday ? " is-today" : ""
                }`}
              >
                {cell.day}
              </span>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}

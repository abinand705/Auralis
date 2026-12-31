import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import {
  Calendar,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Info,
  LayoutGrid,
  Loader2,
  MapPin,
  Monitor,
  Moon,
  Music,
  Palette,
  PanelTop,
  RefreshCw,
  RotateCcw,
  Shield,
  Smartphone,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { ORGANIC_PATHS } from "./widgets/organicShapes";
import { WIDGET_SHAPE_SVG_PATHS } from "./WidgetShape";
import {
  WeatherCityAutocomplete,
  type GeocodingCityResult,
} from "./WeatherCityAutocomplete";
import { AboutSection } from "./AboutSection";
import {
  clearTransferHistory,
  formatRelativeTime,
  formatTransferSize,
  listenTransferHistory,
  loadTransferHistory,
  type DesktopTransferHistoryItem,
} from "../utils/transferHistory";
import { SHELL_EVENTS, type ThemeMode } from "../types/shell";
import {
  ACCENT_SWATCHES,
  resolveWidgetSize,
  WIDGET_SHAPE_OPTIONS,
  WIDGET_SIZE_PRESETS,
  type AuralisSettings,
  type MusicProvider,
  type NotchFormat,
  type WidgetsVisibility,
  type WidgetShapeId,
  type WidgetSizePreset,
} from "../utils/settings";
import { getMusicPlatformMeta, MUSIC_PLATFORMS } from "../utils/music";
import {
  requestResetWidgetLayout,
  useWidgetLayout,
  type WidgetId,
} from "../utils/widgetLayout";
import "./SettingsWindow.css";

interface LocalSendDevice {
  alias: string;
  ip: string;
  port: number;
  deviceModel: string;
  protocol: string;
}

interface LinkPairingInfo {
  pcName: string;
  host: string;
  port: number;
  token: string;
  qrPayload: string;
  qrSvg: string;
}

interface LinkStatusPayload {
  connected: boolean;
  deviceName: string;
}

type SettingsSection =
  | "appearance"
  | "topbar"
  | "widgets"
  | "dropzone"
  | "calendar"
  | "music"
  | "system"
  | "about";

interface NavSection {
  id: SettingsSection;
  label: string;
  icon: LucideIcon;
}

const SECTIONS: NavSection[] = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "topbar", label: "Top Bar & Notch", icon: PanelTop },
  { id: "widgets", label: "Desktop Widgets", icon: LayoutGrid },
  { id: "dropzone", label: "Phone Drop Zone", icon: Smartphone },
  { id: "calendar", label: "Calendar & Tasks", icon: Calendar },
  { id: "music", label: "Music Player", icon: Music },
  { id: "system", label: "System & Startup", icon: Shield },
  { id: "about", label: "About", icon: Info },
];

const CALENDAR_CACHE_KEY = "auralis-calendar-cache";
const REFRESH_OPTIONS = [5, 15, 30, 60];

function readCalendarSyncStatus(icsUrl: string): string {
  if (!icsUrl.trim()) return "No calendar URL set";
  try {
    const raw = window.localStorage.getItem(CALENDAR_CACHE_KEY);
    if (!raw) return "Not synced yet — click Sync Now";
    const parsed = JSON.parse(raw) as {
      timestamp?: number;
      events?: unknown[];
      lastError?: string | null;
    };
    if (parsed.lastError) return `Error: ${parsed.lastError}`;
    if (typeof parsed.timestamp === "number" && Array.isArray(parsed.events)) {
      const minsAgo = Math.max(0, Math.floor((Date.now() - parsed.timestamp) / 60_000));
      const ago = minsAgo === 0 ? "just now" : `${minsAgo}m ago`;
      const count = parsed.events.length;
      return `Synced ${ago} • ${count} upcoming ${count === 1 ? "event" : "events"}`;
    }
  } catch {
    // Ignore storage parse error.
  }
  return "Ready to sync";
}

interface RealLocationResult {
  lat: number;
  lon: number;
  city: string;
  source: "gps" | "ip";
}

const WIDGET_TOGGLES: Array<{
  key: keyof WidgetsVisibility;
  label: string;
  description: string;
}> = [
    { key: "clock", label: "Clock", description: "Scalloped analog clock & greeting" },
    { key: "media", label: "Media", description: "Live playback controls & wave" },
    { key: "weather", label: "Weather", description: "Open-Meteo & 3-day clouds" },
    { key: "upcoming", label: "Upcoming", description: "Calendar & interactive tasks" },
    { key: "system", label: "System", description: "CPU, RAM & storage rings" },
    { key: "battery", label: "Battery", description: "Live charge level & AC status" },
    { key: "notes", label: "Notes", description: "Quick frosted-glass scratchpad" },
    { key: "pomodoro", label: "Pomodoro", description: "Focus & break countdown timer" },
    { key: "quickLinks", label: "Quick Links", description: "Launch favorite sites & apps" },
  ];

function ShapePreviewGraphic({ shape }: { shape: WidgetShapeId }) {
  return (
    <svg viewBox="0 0 64 46" className="shape-preview-svg" aria-hidden="true">
      {shape === "scalloped" && (
        <g transform="translate(10, 1) scale(44, 44)">
          <path
            d={WIDGET_SHAPE_SVG_PATHS.scalloped}
            className="wp-glass-fill wp-glass-stroke"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}
      {shape === "clover" && (
        <g transform="translate(10, 1) scale(44, 44)">
          <path
            d={WIDGET_SHAPE_SVG_PATHS.clover}
            className="wp-glass-fill wp-glass-stroke"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}
      {shape === "squircle" && (
        <rect
          x="10"
          y="4"
          width="44"
          height="38"
          rx="12"
          className="wp-glass-fill wp-glass-stroke"
          strokeWidth="1.5"
        />
      )}
      {shape === "pill" && (
        <rect
          x="5"
          y="10"
          width="54"
          height="26"
          rx="13"
          className="wp-glass-fill wp-glass-stroke"
          strokeWidth="1.5"
        />
      )}
      {shape === "arch" && (
        <path
          d="M 12 24 A 20 20 0 0 1 52 24 L 52 36 A 6 6 0 0 1 46 42 L 18 42 A 6 6 0 0 1 12 36 Z"
          className="wp-glass-fill wp-glass-stroke"
          strokeWidth="1.5"
        />
      )}
      {shape === "card" && (
        <rect
          x="7"
          y="6"
          width="50"
          height="34"
          rx="7"
          className="wp-glass-fill wp-glass-stroke"
          strokeWidth="1.5"
        />
      )}
    </svg>
  );
}

function buildMiniScallopPath(): string {
  const size = 100;
  const c = size / 2;
  const baseR = 40;
  const amp = 3.2;
  const lobes = 12;
  const samples = 96;
  const pts: string[] = [];
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const r = baseR + amp * Math.cos(lobes * theta);
    const x = c + r * Math.cos(theta);
    const y = c + r * Math.sin(theta);
    pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `${pts.join(" ")} Z`;
}

const MINI_SCALLOP_PATH = buildMiniScallopPath();

function WidgetPreviewGraphic({ widgetKey }: { widgetKey: keyof WidgetsVisibility }) {
  if (widgetKey === "clock") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 120 82" className="widget-preview-svg">
          <g transform="translate(26, 2) scale(0.68)">
            <path d={MINI_SCALLOP_PATH} className="wp-glass-fill wp-glass-stroke" strokeWidth="2.2" />
            <circle cx="50" cy="19" r="3.4" fill="#7AD896" />
            <line x1="50" y1="50" x2="50" y2="26" className="wp-hand-min" strokeWidth="5.5" strokeLinecap="round" />
            <line x1="50" y1="50" x2="65" y2="42" className="wp-hand-hr" strokeWidth="5.5" strokeLinecap="round" />
            <circle cx="50" cy="50" r="2.2" className="wp-pivot" />
          </g>
          <rect x="26" y="70" width="68" height="8" rx="4" className="wp-glass-fill wp-glass-stroke" strokeWidth="1" />
          <circle cx="33" cy="74" r="1.8" fill="#7AD896" />
          <rect x="38" y="72.8" width="48" height="2.4" rx="1.2" className="wp-bar-strong" />
        </svg>
      </div>
    );
  }

  if (widgetKey === "media") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <g transform="translate(6, 5) scale(118, 72)">
            <path d={ORGANIC_PATHS.pebble} className="wp-glass-fill wp-glass-stroke" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
          </g>
          <defs>
            <linearGradient id="wp-media-art" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6bbf8a" />
              <stop offset="100%" stopColor="#5ca8d6" />
            </linearGradient>
          </defs>
          <rect x="20" y="19" width="22" height="22" rx="6" fill="url(#wp-media-art)" />
          <rect x="47" y="22" width="42" height="5" rx="2.5" className="wp-bar-strong" />
          <rect x="47" y="30" width="28" height="3.5" rx="1.75" className="wp-bar-muted" />
          <rect x="97" y="27" width="2.4" height="6" rx="1.2" fill="#7AD896" />
          <rect x="101.2" y="23" width="2.4" height="14" rx="1.2" fill="#7AD896" />
          <rect x="105.4" y="26" width="2.4" height="8" rx="1.2" fill="#7AD896" />
          <rect x="20" y="47" width="90" height="3.5" rx="1.75" className="wp-bar-muted" />
          <rect x="20" y="47" width="52" height="3.5" rx="1.75" fill="#7AD896" />
          <circle cx="46" cy="60" r="2.2" className="wp-bar-muted" />
          <circle cx="65" cy="60" r="6.5" fill="#c4eed0" />
          <polygon points="63.5,57 68.5,60 63.5,63" fill="#072711" />
          <circle cx="84" cy="60" r="2.2" className="wp-bar-muted" />
        </svg>
      </div>
    );
  }

  if (widgetKey === "weather") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <g transform="translate(6, 3) scale(118, 76)">
            <path d={ORGANIC_PATHS.cloud} className="wp-glass-fill wp-glass-stroke" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
          </g>
          <text x="20" y="33" className="wp-temp-text" fontSize="19" fontWeight="700">24°</text>
          <rect x="20" y="37" width="36" height="3.5" rx="1.75" className="wp-bar-muted" />
          <circle cx="96" cy="26" r="9.5" fill="#c2e7ff" opacity="0.7" />
          <circle cx="98" cy="23" r="4.8" fill="#f5b041" />
          <path d="M89 31h13a3.5 3.5 0 0 0-.5-7 5 5 0 0 0-9.6-1.4A4 4 0 0 0 89 31z" fill="#e2eff8" />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(${18 + i * 32}, 47)`}>
              <g transform="scale(28, 22)">
                <path d={ORGANIC_PATHS.cloudMini} className="wp-mini-pill" />
              </g>
              <rect x="8" y="6" width="12" height="2.4" rx="1.2" className="wp-bar-muted" />
              <circle cx="14" cy="12" r="2.2" fill={i === 0 ? "#f5b041" : i === 1 ? "#68a8e8" : "#7AD896"} />
              <rect x="7" y="16" width="14" height="2.2" rx="1.1" className="wp-bar-strong" />
            </g>
          ))}
        </svg>
      </div>
    );
  }

  if (widgetKey === "upcoming") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <g transform="translate(6, 4) scale(118, 74)">
            <path d={ORGANIC_PATHS.leaf} className="wp-glass-fill wp-glass-stroke" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
          </g>
          <rect x="20" y="15" width="38" height="4" rx="2" className="wp-bar-strong" />
          <rect x="94" y="15" width="16" height="4" rx="2" className="wp-bar-muted" />
          {[
            { y: 24, color: "#3c9b5d", w: 54 },
            { y: 40, color: "#4a90d9", w: 46 },
            { y: 56, color: "#8b72d6", w: 58 },
          ].map((row, idx) => (
            <g key={idx}>
              <rect
                x="18"
                y={row.y}
                width="94"
                height="13"
                rx={idx % 2 === 0 ? "6" : "4"}
                className="wp-mini-pill"
              />
              <circle cx="26" cy={row.y + 6.5} r="3.4" fill={row.color} />
              <rect x="33" y={row.y + 3.8} width={row.w} height="2.8" rx="1.4" className="wp-bar-strong" />
              <rect x="33" y={row.y + 8} width="26" height="2" rx="1" className="wp-bar-muted" />
            </g>
          ))}
        </svg>
      </div>
    );
  }

  if (widgetKey === "battery") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <rect x="10" y="14" width="110" height="54" rx="18" className="wp-glass-fill wp-glass-stroke" strokeWidth="1.4" />
          <rect x="22" y="25" width="30" height="4.5" rx="2.2" className="wp-bar-muted" />
          <rect x="80" y="23" width="28" height="9" rx="4.5" fill="#c4eed0" />
          <text x="22" y="48" className="wp-temp-text" fontSize="14" fontWeight="700">86%</text>
          <rect x="22" y="54" width="86" height="6" rx="3" className="wp-ring-track" />
          <rect x="22" y="54" width="72" height="6" rx="3" fill="#3c9b5d" />
        </svg>
      </div>
    );
  }

  if (widgetKey === "notes") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <rect x="14" y="8" width="102" height="66" rx="16" className="wp-glass-fill wp-glass-stroke" strokeWidth="1.4" />
          <rect x="26" y="18" width="28" height="4.5" rx="2.2" className="wp-bar-strong" />
          <rect x="26" y="30" width="74" height="3.2" rx="1.6" className="wp-bar-muted" />
          <rect x="26" y="40" width="66" height="3.2" rx="1.6" className="wp-bar-muted" />
          <rect x="26" y="50" width="52" height="3.2" rx="1.6" className="wp-bar-muted" />
          <rect x="26" y="60" width="36" height="3.2" rx="1.6" className="wp-bar-muted" />
        </svg>
      </div>
    );
  }

  if (widgetKey === "pomodoro") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <rect x="22" y="6" width="86" height="70" rx="20" className="wp-glass-fill wp-glass-stroke" strokeWidth="1.4" />
          <circle cx="65" cy="40" r="19" fill="none" className="wp-ring-track" strokeWidth="4" />
          <circle
            cx="65"
            cy="40"
            r="19"
            fill="none"
            stroke="#3c9b5d"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="84 120"
            transform="rotate(-90 65 40)"
          />
          <text x="65" y="43" textAnchor="middle" className="wp-temp-text" fontSize="9" fontWeight="700">25:00</text>
          <rect x="47" y="63" width="36" height="7" rx="3.5" fill="#c4eed0" />
        </svg>
      </div>
    );
  }

  if (widgetKey === "quickLinks") {
    return (
      <div className="widget-preview-stage" aria-hidden="true">
        <svg viewBox="0 0 130 82" className="widget-preview-svg">
          <rect x="10" y="10" width="110" height="62" rx="16" className="wp-glass-fill wp-glass-stroke" strokeWidth="1.4" />
          {[
            { x: 20, y: 20, c: "#6e7681" },
            { x: 52, y: 20, c: "#e5484d" },
            { x: 84, y: 20, c: "#2f7ec4" },
            { x: 20, y: 44, c: "#3c9b5d" },
            { x: 52, y: 44, c: "#c97a16" },
            { x: 84, y: 44, c: "#795bc4" },
          ].map((tile) => (
            <g key={`${tile.x}-${tile.y}`}>
              <rect x={tile.x} y={tile.y} width="26" height="19" rx="6" className="wp-mini-pill" />
              <circle cx={tile.x + 13} cy={tile.y + 9.5} r="4" fill={tile.c} />
            </g>
          ))}
        </svg>
      </div>
    );
  }

  return (
    <div className="widget-preview-stage" aria-hidden="true">
      <svg viewBox="0 0 130 82" className="widget-preview-svg">
        <g transform="translate(4, 9) scale(122, 64)">
          <path d={ORGANIC_PATHS.clover} className="wp-glass-fill wp-glass-stroke" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
        </g>
        {[
          { cx: 30, color: "#3c9b5d", dash: "44 69", label: "CPU" },
          { cx: 65, color: "#4a90d9", dash: "48 69", label: "RAM" },
          { cx: 100, color: "#8b72d6", dash: "54 69", label: "SSD" },
        ].map((ring) => (
          <g key={ring.label}>
            <circle cx={ring.cx} cy="40" r="11" fill="none" className="wp-ring-track" strokeWidth="3.5" />
            <circle
              cx={ring.cx}
              cy="40"
              r="11"
              fill="none"
              stroke={ring.color}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={ring.dash}
              transform={`rotate(-90 ${ring.cx} 40)`}
            />
            <text x={ring.cx} y="59" textAnchor="middle" className="wp-ring-label" fontSize="6.5" fontWeight="600">
              {ring.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`m3-switch${checked ? " is-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="m3-switch-thumb" aria-hidden="true" />
    </button>
  );
}

export interface SettingsWindowProps {
  settings: AuralisSettings;
  onUpdateSettings: (
    updater: Partial<AuralisSettings> | ((prev: AuralisSettings) => AuralisSettings)
  ) => void;
  onResetSettings: () => void;
  themeMode: ThemeMode;
  onSetThemeMode: (mode: ThemeMode) => void;
}

export function SettingsWindow({
  settings,
  onUpdateSettings,
  onResetSettings,
  themeMode,
  onSetThemeMode,
}: SettingsWindowProps) {
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [locationDraft, setLocationDraft] = useState(
    settings.weatherCity || settings.weatherLocation
  );
  const [isLocating, setIsLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState<{
    text: string;
    source?: "gps" | "ip";
  } | null>(null);
  const [phoneIpDraft, setPhoneIpDraft] = useState(settings.preferredPhoneIp);
  const [phoneIpSaved, setPhoneIpSaved] = useState(false);
  const [isScanningLan, setIsScanningLan] = useState(false);
  const [lanDevices, setLanDevices] = useState<LocalSendDevice[]>([]);
  const [lanStatus, setLanStatus] = useState<string | null>(null);
  const [pairedOnline, setPairedOnline] = useState<boolean | null>(null);
  const [isCheckingPaired, setIsCheckingPaired] = useState(false);
  const [pairingInfo, setPairingInfo] = useState<LinkPairingInfo | null>(null);
  const [linkConnected, setLinkConnected] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isRotatingToken, setIsRotatingToken] = useState(false);
  const [downloadAppQr, setDownloadAppQr] = useState<string | null>(null);
  const [defaultReceiveDir, setDefaultReceiveDir] = useState<string>("Downloads\\Auralis");
  const [receiveDirNotice, setReceiveDirNotice] = useState<string | null>(null);
  const [transferHistory, setTransferHistory] = useState<DesktopTransferHistoryItem[]>(
    () => loadTransferHistory()
  );
  const [autostartError, setAutostartError] = useState<string | null>(null);
  const [isUpdatingAutostart, setIsUpdatingAutostart] = useState(false);
  const [musicDraft, setMusicDraft] = useState(settings.music);
  const [musicSaved, setMusicSaved] = useState(false);
  const [calendarDraft, setCalendarDraft] = useState(settings.calendar);
  const [showIcsUrl, setShowIcsUrl] = useState(false);
  const [isSyncingCal, setIsSyncingCal] = useState(false);
  const [calStatus, setCalStatus] = useState(() =>
    readCalendarSyncStatus(settings.calendar.icsUrl)
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmLayoutReset, setConfirmLayoutReset] = useState(false);
  const {
    editMode: widgetEditMode,
    setEditMode: setWidgetEditMode,
  } = useWidgetLayout(false);

  const handleWidgetShapeOverride = (id: WidgetId, shape: WidgetShapeId | null) => {
    onUpdateSettings((prev) => {
      const nextOverrides = { ...prev.widgetOverrides };
      const existing = { ...(nextOverrides[id] ?? {}) };
      if (shape === null) delete existing.shape;
      else existing.shape = shape;
      if (!existing.shape && !existing.size) delete nextOverrides[id];
      else nextOverrides[id] = existing;
      return { ...prev, widgetOverrides: nextOverrides };
    });
  };

  // Only update widgetOverrides[id].size here — WidgetsLayer performs the actual resize
  // against the REAL desktop viewport so widgets never jump from Settings' smaller window size.
  const handleWidgetSizeOverride = (id: WidgetId, size: WidgetSizePreset) => {
    onUpdateSettings((prev) => {
      const nextOverrides = { ...prev.widgetOverrides };
      const existing = { ...(nextOverrides[id] ?? {}) };
      if (size === "md") delete existing.size;
      else existing.size = size;
      if (!existing.shape && !existing.size) delete nextOverrides[id];
      else nextOverrides[id] = existing;
      return { ...prev, widgetOverrides: nextOverrides };
    });
  };

  const hasAnyWidgetOverrides = Object.keys(settings.widgetOverrides ?? {}).length > 0;

  const handleResetLayoutClick = () => {
    if (!confirmLayoutReset) {
      setConfirmLayoutReset(true);
      window.setTimeout(() => setConfirmLayoutReset(false), 3000);
      return;
    }
    requestResetWidgetLayout();
    setConfirmLayoutReset(false);
  };

  // Sync Launch on Startup toggle with the real Windows Registry Run entry.
  useEffect(() => {
    let active = true;
    void invoke<boolean>("is_autostart_enabled")
      .then((enabled) => {
        if (active && enabled !== settings.launchOnStartup) {
          onUpdateSettings({ launchOnStartup: enabled });
        }
      })
      .catch(() => {
        // Running outside Tauri.
      });
    return () => {
      active = false;
    };
    // Run on mount to reflect the live OS state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleAutostart = async (next: boolean) => {
    setAutostartError(null);
    setIsUpdatingAutostart(true);
    try {
      const verified = await invoke<boolean>("set_autostart_enabled", {
        enabled: next,
      });
      onUpdateSettings({ launchOnStartup: verified });
    } catch (err) {
      const msg =
        typeof err === "string"
          ? err
          : "Could not update Windows startup setting.";
      setAutostartError(msg);
      // Revert to actual OS state.
      void invoke<boolean>("is_autostart_enabled")
        .then((actual) => onUpdateSettings({ launchOnStartup: actual }))
        .catch(() => { });
    } finally {
      setIsUpdatingAutostart(false);
    }
  };

  const handleChooseReceiveFolder = async () => {
    setReceiveDirNotice(null);
    try {
      const picked = await invoke<string | null>("pick_receive_folder");
      if (!picked) return;
      const saved = await invoke<string>("set_receive_dir", { path: picked });
      onUpdateSettings({ receiveDir: saved });
      setReceiveDirNotice("Save folder updated");
      window.setTimeout(() => setReceiveDirNotice(null), 2200);
    } catch (err) {
      setReceiveDirNotice(typeof err === "string" ? err : "Could not select folder.");
    }
  };

  const handleResetReceiveFolder = async () => {
    setReceiveDirNotice(null);
    try {
      await invoke<string>("set_receive_dir", { path: "" });
      onUpdateSettings({ receiveDir: undefined });
      setReceiveDirNotice("Reset to default Downloads\\Auralis");
      window.setTimeout(() => setReceiveDirNotice(null), 2200);
    } catch {
      onUpdateSettings({ receiveDir: undefined });
    }
  };

  const handleDownloadMobileApp = () => {
    const url = "https://github.com/abinand705/Auralis/releases/download/v1.0.0/app-release.apk";
    void invoke("open_external_url", { url }).catch(() => {
      window.open(url, "_blank", "noopener,noreferrer");
    });
  };

  useEffect(() => {
    setLocationDraft(settings.weatherCity || settings.weatherLocation);
  }, [settings.weatherCity, settings.weatherLocation]);

  useEffect(() => {
    setPhoneIpDraft(settings.preferredPhoneIp);
  }, [settings.preferredPhoneIp]);

  // Load Auralis Link pairing QR & subscribe to live WebSocket connection status.
  useEffect(() => {
    if (section !== "dropzone") return;
    let active = true;
    let unlisten: (() => void) | undefined;

    void invoke<LinkPairingInfo>("get_link_pairing_info")
      .then((info) => {
        if (!active) return;
        setPairingInfo(info);
        setLinkError(null);
        if (info.token && info.token !== settings.linkToken) {
          onUpdateSettings({ linkToken: info.token });
        }
      })
      .catch((err) => {
        if (!active) return;
        setLinkError(typeof err === "string" ? err : "Could not load pairing QR.");
      });

    void invoke<{ connected: boolean }>("get_link_status")
      .then((st) => {
        if (active) setLinkConnected(st.connected);
      })
      .catch(() => { });

    void invoke<string>("get_download_app_qr")
      .then((svg) => {
        if (active) setDownloadAppQr(svg);
      })
      .catch(() => { });

    void invoke<string>("get_default_receive_dir")
      .then((dir) => {
        if (active && dir) setDefaultReceiveDir(dir);
      })
      .catch(() => { });

    setTransferHistory(loadTransferHistory());
    let unlistenHistory: (() => void) | undefined;
    void listenTransferHistory((items) => {
      if (active) setTransferHistory(items);
    })
      .then((fn) => {
        if (active) unlistenHistory = fn;
        else fn();
      })
      .catch(() => { });

    void listen<LinkStatusPayload>("phone-link-status", (event) => {
      if (active && event.payload) {
        setLinkConnected(Boolean(event.payload.connected));
      }
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => { });

    return () => {
      active = false;
      if (unlisten) unlisten();
      if (unlistenHistory) unlistenHistory();
    };
  }, [onUpdateSettings, section, settings.linkToken]);

  const handleRegenerateLinkToken = async () => {
    setIsRotatingToken(true);
    try {
      const info = await invoke<LinkPairingInfo>("regenerate_link_token");
      setPairingInfo(info);
      setLinkConnected(false);
      setLinkError(null);
      if (info.token) {
        onUpdateSettings({ linkToken: info.token });
      }
    } catch (err) {
      setLinkError(typeof err === "string" ? err : "Could not rotate pairing token.");
    } finally {
      setIsRotatingToken(false);
    }
  };

  useEffect(() => {
    setMusicDraft(settings.music);
  }, [settings.music]);

  useEffect(() => {
    setCalendarDraft(settings.calendar);
    setCalStatus(readCalendarSyncStatus(settings.calendar.icsUrl));
  }, [settings.calendar]);

  const handleSaveAndSyncCalendar = async (event?: FormEvent<HTMLFormElement>) => {
    if (event) event.preventDefault();
    const cleaned = {
      ...calendarDraft,
      icsUrl: calendarDraft.icsUrl.trim(),
    };
    setCalendarDraft(cleaned);
    onUpdateSettings({ calendar: cleaned });

    if (!cleaned.icsUrl) {
      try {
        window.localStorage.removeItem(CALENDAR_CACHE_KEY);
      } catch {
        // Ignore.
      }
      setCalStatus("No calendar URL set");
      void emit(SHELL_EVENTS.CALENDAR_SYNC_NOW).catch(() => { });
      return;
    }

    setIsSyncingCal(true);
    setCalStatus("Syncing...");
    try {
      const events = await invoke<unknown[]>("fetch_calendar_events", {
        icsUrl: cleaned.icsUrl,
        maxEvents: cleaned.maxEvents,
      });
      try {
        window.localStorage.setItem(
          CALENDAR_CACHE_KEY,
          JSON.stringify({
            timestamp: Date.now(),
            icsUrl: cleaned.icsUrl,
            events,
            lastError: null,
          })
        );
      } catch {
        // Ignore.
      }
      setCalStatus(
        `Synced just now • ${events.length} upcoming ${events.length === 1 ? "event" : "events"
        }`
      );
      void emit(SHELL_EVENTS.CALENDAR_SYNC_NOW).catch(() => { });
    } catch (err) {
      const message = typeof err === "string" ? err : "Could not sync calendar feed.";
      try {
        window.localStorage.setItem(
          CALENDAR_CACHE_KEY,
          JSON.stringify({
            timestamp: Date.now(),
            icsUrl: cleaned.icsUrl,
            events: [],
            lastError: message,
          })
        );
      } catch {
        // Ignore.
      }
      setCalStatus(`Error: ${message}`);
    } finally {
      setIsSyncingCal(false);
    }
  };

  const handleSaveMusic = (event?: FormEvent<HTMLFormElement>) => {
    if (event) event.preventDefault();
    onUpdateSettings({
      music: {
        ...musicDraft,
        spotifyPlaylistOrUrl: musicDraft.spotifyPlaylistOrUrl.trim(),
        soundcloudUrl: musicDraft.soundcloudUrl.trim(),
        youtubeMusicUrl: musicDraft.youtubeMusicUrl.trim(),
      },
    });
    setMusicSaved(true);
    window.setTimeout(() => setMusicSaved(false), 1800);
  };

  const handleSelectMusicProvider = (provider: MusicProvider) => {
    const next = { ...musicDraft, provider };
    setMusicDraft(next);
    onUpdateSettings({ music: next });
  };

  const handleSaveLocation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = locationDraft.trim();
    if (!trimmed) return;
    setLocationStatus(null);
    // Clear saved coordinates so the Weather widget geocodes the manually typed city.
    onUpdateSettings({
      weatherLocation: trimmed,
      weatherCity: trimmed,
      weatherLat: undefined,
      weatherLon: undefined,
      weatherTimezone: undefined,
      weatherSource: "manual",
    });
  };

  const handleSelectCity = (item: GeocodingCityResult) => {
    const label = item.admin1 ? `${item.name}, ${item.admin1}` : item.name;
    setLocationDraft(label);
    onUpdateSettings({
      weatherLocation: label,
      weatherCity: label,
      weatherLat: item.latitude,
      weatherLon: item.longitude,
      weatherTimezone: item.timezone,
      weatherSource: "manual",
    });
    setLocationStatus({
      text: `Coordinates locked: ${item.latitude.toFixed(2)}, ${item.longitude.toFixed(2)}`,
      source: "gps",
    });
  };

  const handleSavePhoneIp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ip = phoneIpDraft.trim();
    onUpdateSettings({
      preferredPhoneIp: ip,
      pairedPhone: ip
        ? {
          alias: settings.pairedPhone?.ip === ip ? settings.pairedPhone.alias : ip,
          ip,
          port: settings.pairedPhone?.port ?? 53317,
          deviceModel: settings.pairedPhone?.ip === ip ? settings.pairedPhone.deviceModel : undefined,
          protocol: "localsend",
          lastSeen: new Date().toISOString(),
        }
        : undefined,
    });
    setPhoneIpSaved(true);
    window.setTimeout(() => setPhoneIpSaved(false), 1800);
  };

  const handleCheckPairedPhone = async () => {
    const phone = settings.pairedPhone;
    if (!phone) return;
    setIsCheckingPaired(true);
    try {
      const result = await invoke<LocalSendDevice | null>("check_paired_phone", {
        ip: phone.ip,
        port: phone.port,
      });
      if (result) {
        setPairedOnline(true);
        onUpdateSettings({
          pairedPhone: {
            alias: result.alias,
            ip: result.ip,
            port: result.port,
            deviceModel: result.deviceModel,
            protocol: "localsend",
            lastSeen: new Date().toISOString(),
          },
          preferredPhoneIp: result.ip,
        });
      } else {
        setPairedOnline(false);
      }
    } catch {
      setPairedOnline(false);
    } finally {
      setIsCheckingPaired(false);
    }
  };

  const handleUnpairPhone = () => {
    setPairedOnline(null);
    setPhoneIpDraft("");
    onUpdateSettings({ pairedPhone: undefined, preferredPhoneIp: "" });
  };

  const handleScanLanDevices = async () => {
    setIsScanningLan(true);
    setLanStatus(null);
    try {
      const devices = await invoke<LocalSendDevice[]>("discover_localsend_devices", {
        preferredIp: phoneIpDraft.trim() || null,
      });
      setLanDevices(devices);
      if (devices.length === 0) {
        setLanStatus("No LocalSend receivers found — make sure LocalSend is open on the same Wi-Fi.");
      } else {
        setLanStatus(
          `Found ${devices.length} ${devices.length === 1 ? "device" : "devices"}. Click one to fill its IP.`
        );
        if (!phoneIpDraft.trim() && devices.length === 1) {
          const d = devices[0];
          setPhoneIpDraft(d.ip);
          setPairedOnline(true);
          onUpdateSettings({
            preferredPhoneIp: d.ip,
            pairedPhone: {
              alias: d.alias,
              ip: d.ip,
              port: d.port,
              deviceModel: d.deviceModel,
              protocol: "localsend",
              lastSeen: new Date().toISOString(),
            },
          });
        }
      }
    } catch (err) {
      setLanStatus(typeof err === "string" ? err : "LAN scan failed.");
    } finally {
      setIsScanningLan(false);
    }
  };

  const handleUseMyLocation = async () => {
    setIsLocating(true);
    setLocationStatus(null);
    try {
      // Try native WebView2 Geolocation (Windows Location Services) first, strictly manual-only.
      let nativeLat: number | null = null;
      let nativeLon: number | null = null;
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 10000,
              maximumAge: 0,
            });
          });
          nativeLat = pos.coords.latitude;
          nativeLon = pos.coords.longitude;
        } catch {
          // Fall through to Rust Windows GeoCoordinateWatcher / IP fallback.
        }
      }

      const result = await invoke<RealLocationResult>("get_real_location", {
        lat: nativeLat,
        lon: nativeLon,
      });
      const city = result.city.trim();
      if (!city) {
        throw new Error("Could not determine city name.");
      }

      setLocationDraft(city);
      onUpdateSettings({
        weatherLocation: city,
        weatherCity: city,
        weatherLat: result.lat,
        weatherLon: result.lon,
        weatherSource: result.source,
      });

      if (result.source === "gps") {
        setLocationStatus({
          text: `${city} — Updated via Windows Location`,
          source: "gps",
        });
      } else {
        setLocationStatus({
          text: `IP fallback landed on approximate region (${city}). Enable Windows Settings → Privacy & security → Location (and 'Let desktop apps access your location') or search your exact town above.`,
          source: "ip",
        });
      }
    } catch (err) {
      const message =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Could not detect current location.";
      setLocationStatus({ text: message });
    } finally {
      setIsLocating(false);
    }
  };

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 3000);
      return;
    }
    onResetSettings();
    onSetThemeMode("system");
    setConfirmReset(false);
  };

  const handleQuit = () => {
    void invoke("quit_app").catch((err) => {
      console.warn("[Auralis Settings] Could not quit app:", err);
    });
  };

  return (
    <div className="settings-root">
      {/* Left Sidebar Navigation */}
      <aside className="settings-sidebar" aria-label="Settings navigation">
        <div className="settings-brand">
          <div className="settings-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3.5L4.75 19.5h3.1l1.55-3.6h5.2l1.55 3.6h3.1L12 3.5zm-1.45 9.65L12 9.65l1.45 3.5h-2.9z"
                fill="currentColor"
              />
            </svg>
          </div>
          <div className="settings-brand-text">
            <span className="settings-brand-name">Auralis</span>
            <span className="settings-brand-sub">Shell Settings</span>
          </div>
        </div>

        <nav className="settings-nav">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`settings-nav-btn${section === id ? " is-active" : ""}`}
              onClick={() => setSection(id)}
              aria-current={section === id ? "page" : undefined}
            >
              <Icon size={16} strokeWidth={2} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      {/* Right Scrollable Panel */}
      <main className="settings-content">
        {section === "appearance" && (
          <>
            <header className="settings-content-header">
              <h1 className="settings-heading">Appearance</h1>
              <p className="settings-subheading">
                Customize frosted-glass translucency, blur, theme, and Material accents across all windows.
              </p>
            </header>

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Theme Mode</span>
                  <span className="settings-row-desc">
                    Follow Windows automatically or lock Light / Dark mode
                  </span>
                </div>
                <div className="segmented-control" role="group" aria-label="Theme mode">
                  <button
                    type="button"
                    className={`segmented-btn${themeMode === "system" ? " is-active" : ""}`}
                    onClick={() => onSetThemeMode("system")}
                  >
                    <Monitor size={14} strokeWidth={2} />
                    System
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn${themeMode === "light" ? " is-active" : ""}`}
                    onClick={() => onSetThemeMode("light")}
                  >
                    <Sun size={14} strokeWidth={2} />
                    Light
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn${themeMode === "dark" ? " is-active" : ""}`}
                    onClick={() => onSetThemeMode("dark")}
                  >
                    <Moon size={14} strokeWidth={2} />
                    Dark
                  </button>
                </div>
              </div>

              <div className="settings-row settings-row--stacked">
                <div className="slider-row-head">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Glass Opacity</span>
                    <span className="settings-row-desc">
                      Adjusts frosted surface transparency for bars and widgets
                    </span>
                  </div>
                  <span className="settings-value-badge">
                    {Math.round(settings.glassOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0.35}
                  max={0.95}
                  step={0.01}
                  value={settings.glassOpacity}
                  onChange={(e) =>
                    onUpdateSettings({ glassOpacity: Number(e.target.value) })
                  }
                  aria-label="Glass opacity"
                />
              </div>

              <div className="settings-row settings-row--stacked">
                <div className="slider-row-head">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Blur Intensity</span>
                    <span className="settings-row-desc">
                      Controls backdrop blur radius behind glass panels
                    </span>
                  </div>
                  <span className="settings-value-badge">{settings.blurIntensity}px</span>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0}
                  max={36}
                  step={1}
                  value={settings.blurIntensity}
                  onChange={(e) =>
                    onUpdateSettings({ blurIntensity: Number(e.target.value) })
                  }
                  aria-label="Blur intensity"
                />
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Accent Color</span>
                  <span className="settings-row-desc">
                    Pastel highlight for active pills, buttons, and indicators
                  </span>
                </div>
                <div className="swatch-group" role="group" aria-label="Accent color">
                  {ACCENT_SWATCHES.map((swatch) => {
                    const isActive = settings.accentColor === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        className={`swatch-btn${isActive ? " is-active" : ""}`}
                        style={{ backgroundColor: swatch.swatch }}
                        onClick={() => onUpdateSettings({ accentColor: swatch.id })}
                        title={swatch.label}
                        aria-label={swatch.label}
                        aria-pressed={isActive}
                      >
                        {isActive && <Check size={15} strokeWidth={2.8} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        {section === "topbar" && (
          <>
            <header className="settings-content-header">
              <h1 className="settings-heading">Top Bar & Notch</h1>
              <p className="settings-subheading">
                Tune auto-hide behavior, reveal timing, and the collapsed notch display.
              </p>
            </header>

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Auto-hide Top Bar</span>
                  <span className="settings-row-desc">
                    Collapse into the centered notch when idle and reveal on hover
                  </span>
                </div>
                <Switch
                  checked={settings.topBarAutoHide}
                  onChange={(next) => onUpdateSettings({ topBarAutoHide: next })}
                  label="Auto-hide Top Bar"
                />
              </div>

              <div className="settings-row settings-row--stacked">
                <div className="slider-row-head">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Hide Delay</span>
                    <span className="settings-row-desc">
                      Time to wait after mouse leave before collapsing to the notch
                    </span>
                  </div>
                  <span className="settings-value-badge">
                    {settings.topBarHideDelay.toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={0.5}
                  max={5.0}
                  step={0.1}
                  value={settings.topBarHideDelay}
                  onChange={(e) =>
                    onUpdateSettings({ topBarHideDelay: Number(e.target.value) })
                  }
                  aria-label="Top bar hide delay"
                />
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Collapsed Notch Format</span>
                  <span className="settings-row-desc">
                    Choose what is shown in the compact top notch
                  </span>
                </div>
                <div className="segmented-control" role="group" aria-label="Notch format">
                  {(
                    [
                      { id: "datetime", label: "Date + Time" },
                      { id: "time", label: "Time only" },
                    ] as Array<{ id: NotchFormat; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`segmented-btn${settings.notchFormat === opt.id ? " is-active" : ""
                        }`}
                      onClick={() => onUpdateSettings({ notchFormat: opt.id })}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {section === "widgets" && (
          <>
            <header className="settings-content-header">
              <h1 className="settings-heading">Desktop Widgets</h1>
              <p className="settings-subheading">
                Toggle individual frosted-glass cards and configure your weather location.
              </p>
            </header>

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Show Desktop Widgets</span>
                  <span className="settings-row-desc">
                    Off by default so only the Top Bar Notch is visible on launch
                  </span>
                </div>
                <Switch
                  checked={settings.widgetsEnabled}
                  onChange={(next) => onUpdateSettings({ widgetsEnabled: next })}
                  label="Show desktop widgets"
                />
              </div>
            </div>

            <div className="widget-picker-grid" role="group" aria-label="Toggle desktop widgets">
              {WIDGET_TOGGLES.map((item) => {
                const enabled = settings.widgetsEnabled && settings.widgetsVisible[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`widget-picker-card${enabled ? " is-enabled" : " is-disabled"}`}
                    aria-pressed={enabled}
                    onClick={() =>
                      onUpdateSettings((prev) => {
                        const nextEnabled = !enabled;
                        return {
                          ...prev,
                          widgetsEnabled: nextEnabled ? true : prev.widgetsEnabled,
                          widgetsVisible: {
                            ...prev.widgetsVisible,
                            [item.key]: nextEnabled,
                          },
                        };
                      })
                    }
                  >
                    <span className="widget-picker-check" aria-hidden="true">
                      <Check size={12} strokeWidth={3} />
                    </span>
                    <WidgetPreviewGraphic widgetKey={item.key} />
                    <span className="widget-picker-meta">
                      <span className="widget-picker-name">{item.label}</span>
                      <span className="widget-picker-desc">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="settings-card">
              <div className="settings-row settings-row--stacked">
                <div className="settings-row-info">
                  <span className="settings-row-title">Global Widget Shape</span>
                  <span className="settings-row-desc">
                    Choose the default silhouette applied to all desktop widgets
                  </span>
                </div>
                <div className="shape-picker-grid" role="group" aria-label="Global widget shape">
                  {WIDGET_SHAPE_OPTIONS.map((opt) => {
                    const isActive = settings.widgetDefaults.globalShape === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`shape-picker-card${isActive ? " is-active" : ""}`}
                        aria-pressed={isActive}
                        onClick={() =>
                          onUpdateSettings((prev) => ({
                            ...prev,
                            widgetDefaults: {
                              ...prev.widgetDefaults,
                              globalShape: opt.id,
                            },
                          }))
                        }
                      >
                        <ShapePreviewGraphic shape={opt.id} />
                        <span className="shape-picker-label">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Widget Glass Opacity</span>
                  <span className="settings-row-desc">
                    Adjust frosted-glass fill density for desktop widgets only
                  </span>
                </div>
                <div className="slider-wrap">
                  <span className="settings-value-badge">
                    {Math.round(settings.widgetDefaults.glassOpacity * 100)}%
                  </span>
                  <input
                    type="range"
                    className="m3-slider"
                    min={0.35}
                    max={0.85}
                    step={0.01}
                    value={settings.widgetDefaults.glassOpacity}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        widgetDefaults: {
                          ...prev.widgetDefaults,
                          glassOpacity: Number(e.target.value),
                        },
                      }))
                    }
                    aria-label="Widget glass opacity"
                  />
                </div>
              </div>
            </div>

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Per-Widget Shape &amp; Size Overrides</span>
                  <span className="settings-row-desc">
                    Customize individual widget silhouettes or apply S / M / L size presets
                  </span>
                </div>
                {hasAnyWidgetOverrides && (
                  <button
                    type="button"
                    className="settings-btn settings-btn--secondary"
                    onClick={() => onUpdateSettings({ widgetOverrides: {} })}
                  >
                    <RotateCcw size={13} strokeWidth={2.2} />
                    Reset Overrides
                  </button>
                )}
              </div>

              {WIDGET_TOGGLES.map((item) => {
                const override = settings.widgetOverrides?.[item.key];
                const activeSize = resolveWidgetSize(item.key, settings);
                return (
                  <div key={item.key} className="settings-row widget-override-row">
                    <span className="widget-override-name">{item.label}</span>
                    <div className="widget-override-controls">
                      <select
                        className="settings-select"
                        aria-label={`Shape override for ${item.label}`}
                        value={override?.shape ?? "__global__"}
                        onChange={(e) =>
                          handleWidgetShapeOverride(
                            item.key,
                            e.target.value === "__global__"
                              ? null
                              : (e.target.value as WidgetShapeId)
                          )
                        }
                      >
                        <option value="__global__">
                          Global ({settings.widgetDefaults.globalShape})
                        </option>
                        {WIDGET_SHAPE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <div
                        className="segmented-control"
                        role="group"
                        aria-label={`Size preset for ${item.label}`}
                      >
                        {WIDGET_SIZE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={`segmented-btn widget-size-seg-btn${activeSize === preset.id ? " is-active" : ""
                              }`}
                            onClick={() => handleWidgetSizeOverride(item.key, preset.id)}
                            title={`${preset.label} preset`}
                          >
                            {preset.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Edit Widget Layout</span>
                  <span className="settings-row-desc">
                    Turn on to freely drag, reposition, and resize widgets on your desktop
                  </span>
                </div>
                <Switch
                  checked={widgetEditMode}
                  onChange={setWidgetEditMode}
                  label="Edit widget layout"
                />
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Reset Widget Layout</span>
                  <span className="settings-row-desc">
                    Restore all widgets to their default left/right edge positions and sizes
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-btn ${confirmLayoutReset ? "settings-btn--danger" : "settings-btn--secondary"
                    }`}
                  onClick={handleResetLayoutClick}
                >
                  <RotateCcw size={14} strokeWidth={2.2} />
                  {confirmLayoutReset ? "Click to Confirm" : "Reset Layout"}
                </button>
              </div>
            </div>

            <div className="settings-card">
              <div className="settings-row settings-row--stacked">
                <div className="settings-row-info">
                  <span className="settings-row-title">Weather Location</span>
                  <span className="settings-row-desc">
                    Uses your saved city manually — real location is only read when you click Use My Location
                  </span>
                </div>
                <form className="location-form location-form--wrap" onSubmit={handleSaveLocation}>
                  <WeatherCityAutocomplete
                    value={locationDraft}
                    onChange={setLocationDraft}
                    onSelect={handleSelectCity}
                    placeholder="Search town or city (e.g. Mananthavady)"
                    ariaLabel="Search weather location"
                  />
                  <button
                    type="button"
                    className="settings-btn settings-btn--secondary"
                    onClick={() => void handleUseMyLocation()}
                    disabled={isLocating}
                  >
                    {isLocating ? (
                      <Loader2
                        size={14}
                        strokeWidth={2.2}
                        style={{ animation: "wifiSpin 750ms linear infinite" }}
                      />
                    ) : (
                      <MapPin size={14} strokeWidth={2.2} />
                    )}
                    {isLocating ? "Detecting..." : "Use My Location"}
                  </button>
                </form>
                {locationStatus ? (
                  <span
                    className="settings-row-desc"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      fontWeight: locationStatus.source === "gps" ? 600 : 500,
                    }}
                  >
                    {locationStatus.source === "gps" && (
                      <span
                        className="paired-status-dot is-online"
                        aria-hidden="true"
                      />
                    )}
                    {locationStatus.text}
                  </span>
                ) : (
                  typeof settings.weatherLat === "number" &&
                  typeof settings.weatherLon === "number" && (
                    <span
                      className="settings-row-desc"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                        fontWeight: 600,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      <span
                        className="paired-status-dot is-online"
                        aria-hidden="true"
                      />
                      Coordinates locked: {settings.weatherLat.toFixed(2)},{" "}
                      {settings.weatherLon.toFixed(2)}
                    </span>
                  )
                )}
              </div>
            </div>
          </>
        )}

        {section === "dropzone" && (
          <>
            <header className="settings-content-header">
              <h1 className="settings-heading">Phone Drop Zone</h1>
              <p className="settings-subheading">
                Pair the Auralis Link Android app over local Wi-Fi for instant two-way file, link, and clipboard transfers — with LocalSend and QR fallbacks.
              </p>
            </header>

            {/* Auralis Link Companion App Pairing Card */}
            <div className="settings-card">
              <div className="link-pairing-row">
                <div className="link-qr-wrap">
                  {pairingInfo?.qrSvg ? (
                    <div
                      className="link-qr-box"
                      dangerouslySetInnerHTML={{ __html: pairingInfo.qrSvg }}
                      aria-label="Auralis Link pairing QR code"
                    />
                  ) : (
                    <div className="link-qr-box link-qr-box--empty">
                      {linkError ?? "Loading QR…"}
                    </div>
                  )}
                </div>

                <div className="link-pairing-info">
                  <div className="settings-row-title">
                    <span
                      className={`paired-status-dot${linkConnected ? " is-online" : ""
                        }`}
                      aria-hidden="true"
                    />
                    <span>Auralis Link Companion App</span>
                    <span className="placeholder-tag">
                      {linkConnected ? "Connected" : "Waiting"}
                    </span>
                  </div>
                  <p className="settings-row-desc" style={{ margin: "2px 0 8px" }}>
                    Open <strong>Auralis Link</strong> on your phone and scan this QR code once to pair securely over local Wi-Fi.
                  </p>
                  {pairingInfo && (
                    <div className="link-meta-grid">
                      <span>Encrypted pairing code — scan inside Auralis Link</span>
                    </div>
                  )}
                  <div className="location-form" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="settings-btn settings-btn--secondary"
                      onClick={() => void handleRegenerateLinkToken()}
                      disabled={isRotatingToken}
                    >
                      <RefreshCw
                        size={13}
                        strokeWidth={2.2}
                        style={{
                          animation: isRotatingToken
                            ? "wifiSpin 750ms linear infinite"
                            : undefined,
                        }}
                      />
                      {isRotatingToken ? "Rotating…" : "Reset Pairing QR"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="settings-row settings-row--stacked">
                <div className="settings-row-info">
                  <span className="settings-row-title">Received Files Folder</span>
                  <span className="settings-row-desc">
                    Choose where incoming files from your phone are saved
                  </span>
                </div>
                <div className="receive-dir-row">
                  <code className="receive-dir-path" title={settings.receiveDir || defaultReceiveDir}>
                    {settings.receiveDir || defaultReceiveDir}
                  </code>
                  <button
                    type="button"
                    className="settings-btn settings-btn--secondary"
                    onClick={() => void handleChooseReceiveFolder()}
                  >
                    <FolderOpen size={14} strokeWidth={2.2} />
                    Choose Folder
                  </button>
                  {settings.receiveDir && (
                    <button
                      type="button"
                      className="receive-dir-reset-link"
                      onClick={() => void handleResetReceiveFolder()}
                    >
                      Reset
                    </button>
                  )}
                </div>
                {receiveDirNotice && (
                  <span className="about-inline-toast" role="status">
                    {receiveDirNotice}
                  </span>
                )}
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Auto-open links from Phone</span>
                  <span className="settings-row-desc">
                    Automatically open URLs sent from Auralis Link in your default browser
                  </span>
                </div>
                <Switch
                  checked={settings.autoOpenPhoneUrls}
                  onChange={(next) => onUpdateSettings({ autoOpenPhoneUrls: next })}
                  label="Auto-open links received from Phone"
                />
              </div>
            </div>

            {/* Separate Get the Android App card (never mixed with pairing QR) */}
            <div className="settings-card">
              <div className="link-pairing-row" style={{ borderBottom: "none" }}>
                <div className="link-qr-wrap">
                  {downloadAppQr ? (
                    <div
                      className="link-qr-box"
                      dangerouslySetInnerHTML={{ __html: downloadAppQr }}
                      aria-label="QR code to download Auralis Mobile Application"
                    />
                  ) : (
                    <div className="link-qr-box link-qr-box--empty">
                      Loading…
                    </div>
                  )}
                </div>

                <div className="link-pairing-info">
                  <div className="settings-row-title">
                    <span>Get the Android App</span>
                  </div>
                  <p className="settings-row-desc" style={{ margin: "2px 0 10px" }}>
                    Scan this separate QR code or download the Auralis Link companion app directly in your browser.
                  </p>
                  <div className="location-form">
                    <button
                      type="button"
                      className="settings-btn about-send-btn"
                      onClick={handleDownloadMobileApp}
                    >
                      <Download size={14} strokeWidth={2.3} />
                      Download Mobile Application
                      <ExternalLink size={12} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Transfer History Card */}
            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Transfer History</span>
                  <span className="settings-row-desc">
                    Recent files sent and received via Auralis Link (stored locally)
                  </span>
                </div>
                {transferHistory.length > 0 && (
                  <button
                    type="button"
                    className="settings-btn settings-btn--secondary"
                    onClick={() => {
                      clearTransferHistory();
                      setTransferHistory([]);
                    }}
                  >
                    Clear History
                  </button>
                )}
              </div>

              {transferHistory.length === 0 ? (
                <div className="settings-row">
                  <span className="settings-row-desc">No transfers recorded yet.</span>
                </div>
              ) : (
                <div className="transfer-history-list">
                  {transferHistory.slice(0, 20).map((item) => (
                    <div key={item.id} className="transfer-history-item">
                      <span
                        className={`transfer-history-dir${
                          item.direction === "sent" ? " is-sent" : " is-received"
                        }`}
                        aria-label={item.direction === "sent" ? "Sent" : "Received"}
                      >
                        {item.direction === "sent" ? "↑" : "↓"}
                      </span>
                      <div className="transfer-history-meta">
                        <span className="transfer-history-name" title={item.fileName}>
                          {item.fileName}
                        </span>
                        <span className="transfer-history-sub">
                          {item.direction === "sent" ? "Sent" : "Received"} •{" "}
                          {formatTransferSize(item.fileSize)} •{" "}
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      </div>
                      <span
                        className={`placeholder-tag transfer-history-status${
                          item.status === "completed" ? " is-ok" : " is-fail"
                        }`}
                      >
                        {item.status === "completed" ? "Completed" : "Failed"}
                      </span>
                      {item.localPath && (
                        <button
                          type="button"
                          className="settings-btn settings-btn--secondary transfer-history-open-btn"
                          onClick={() =>
                            void invoke("open_file_location", {
                              path: item.localPath,
                            }).catch(() => {})
                          }
                          title="Open Folder"
                        >
                          Open Folder
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {settings.pairedPhone && (
              <div className="settings-card">
                <div className="settings-row">
                  <div className="settings-row-info">
                    <span className="settings-row-title">
                      <span
                        className={`paired-status-dot${pairedOnline === true
                            ? " is-online"
                            : pairedOnline === false
                              ? " is-offline"
                              : ""
                          }`}
                        aria-hidden="true"
                      />
                      {settings.pairedPhone.alias}
                      <span className="placeholder-tag">
                        {settings.pairedPhone.protocol === "localsend" ? "LocalSend" : "Web"}
                      </span>
                    </span>
                    <span className="settings-row-desc">
                      {settings.pairedPhone.ip}:{settings.pairedPhone.port}
                      {settings.pairedPhone.deviceModel
                        ? ` • ${settings.pairedPhone.deviceModel}`
                        : ""}
                      {pairedOnline === true
                        ? " • Online"
                        : pairedOnline === false
                          ? " • Offline (QR fallback active)"
                          : ""}
                    </span>
                  </div>
                  <div className="location-form">
                    <button
                      type="button"
                      className="settings-btn settings-btn--secondary"
                      onClick={() => void handleCheckPairedPhone()}
                      disabled={isCheckingPaired}
                    >
                      <RefreshCw
                        size={13}
                        strokeWidth={2.2}
                        style={{
                          animation: isCheckingPaired
                            ? "wifiSpin 750ms linear infinite"
                            : undefined,
                        }}
                      />
                      {isCheckingPaired ? "Checking..." : "Ping"}
                    </button>
                    <button
                      type="button"
                      className="settings-btn settings-btn--danger"
                      onClick={handleUnpairPhone}
                    >
                      Unpair
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Enable Notch Drop-to-Phone</span>
                  <span className="settings-row-desc">
                    Expand the collapsed top notch into a glowing drop zone when dragging files
                  </span>
                </div>
                <Switch
                  checked={settings.dropToPhoneEnabled}
                  onChange={(next) => onUpdateSettings({ dropToPhoneEnabled: next })}
                  label="Enable Notch Drop-to-Phone"
                />
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">
                    Global hotkey: Ctrl + Shift + U
                  </span>
                  <span className="settings-row-desc">
                    Send clipboard link or text to phone from anywhere in Windows
                  </span>
                </div>
                <Switch
                  checked={settings.dropZoneHotkeyEnabled}
                  onChange={(next) => onUpdateSettings({ dropZoneHotkeyEnabled: next })}
                  label="Enable Ctrl + Shift + U global hotkey"
                />
              </div>

              <div className="settings-row settings-row--stacked">
                <div className="settings-row-info">
                  <span className="settings-row-title">Preferred LocalSend Phone IP</span>
                  <span className="settings-row-desc">
                    Optional — speeds up direct sending or helps when your router blocks multicast discovery
                  </span>
                </div>
                <form className="location-form location-form--wrap" onSubmit={handleSavePhoneIp}>
                  <input
                    type="text"
                    className="settings-input"
                    value={phoneIpDraft}
                    onChange={(e) => setPhoneIpDraft(e.target.value)}
                    placeholder="192.168.1.42"
                    aria-label="Preferred LocalSend Phone IP"
                  />
                  <button type="submit" className="settings-btn">
                    {phoneIpSaved ? "Saved" : "Save"}
                  </button>
                  <button
                    type="button"
                    className="settings-btn settings-btn--secondary"
                    onClick={() => void handleScanLanDevices()}
                    disabled={isScanningLan}
                  >
                    {isScanningLan ? (
                      <Loader2
                        size={14}
                        strokeWidth={2.2}
                        style={{ animation: "wifiSpin 750ms linear infinite" }}
                      />
                    ) : (
                      <RefreshCw size={14} strokeWidth={2.2} />
                    )}
                    {isScanningLan ? "Scanning..." : "Scan LAN"}
                  </button>
                </form>

                {lanStatus && (
                  <span className="settings-row-desc" style={{ fontWeight: 550 }}>
                    {lanStatus}
                  </span>
                )}

                {lanDevices.length > 0 && (
                  <div className="dropzone-device-list" role="list">
                    {lanDevices.map((dev) => {
                      const active = phoneIpDraft.trim() === dev.ip;
                      return (
                        <button
                          key={`${dev.ip}:${dev.port}`}
                          type="button"
                          role="listitem"
                          className={`dropzone-device-chip${active ? " is-active" : ""}`}
                          onClick={() => {
                            setPhoneIpDraft(dev.ip);
                            setPairedOnline(true);
                            onUpdateSettings({
                              preferredPhoneIp: dev.ip,
                              pairedPhone: {
                                alias: dev.alias,
                                ip: dev.ip,
                                port: dev.port,
                                deviceModel: dev.deviceModel,
                                protocol: "localsend",
                                lastSeen: new Date().toISOString(),
                              },
                            });
                            setPhoneIpSaved(true);
                            window.setTimeout(() => setPhoneIpSaved(false), 1800);
                          }}
                        >
                          <Smartphone size={14} strokeWidth={2.1} />
                          <span className="dropzone-device-name">{dev.alias}</span>
                          <span className="dropzone-device-ip">
                            {dev.ip}:{dev.port}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {section === "calendar" && (
          <>
            <header className="settings-content-header">
              <h1 className="settings-heading">Calendar & Tasks</h1>
              <p className="settings-subheading">
                Sync upcoming events from Google Calendar using a private .ics feed—no OAuth or API keys required.
              </p>
            </header>

            <div className="settings-card">
              <form
                className="settings-row settings-row--stacked"
                onSubmit={(e) => void handleSaveAndSyncCalendar(e)}
              >
                <div className="settings-row-info">
                  <span className="settings-row-title">
                    Google Calendar Secret iCal URL (.ics)
                  </span>
                  <span className="settings-row-desc">
                    Google Calendar → Settings → [Your Calendar] → Integrate calendar → Secret address in iCal format
                  </span>
                </div>
                <div className="location-form" style={{ width: "100%" }}>
                  <input
                    type={showIcsUrl ? "text" : "password"}
                    className="settings-input"
                    style={{ flex: 1, width: "auto" }}
                    value={calendarDraft.icsUrl}
                    onChange={(e) =>
                      setCalendarDraft((prev) => ({
                        ...prev,
                        icsUrl: e.target.value,
                      }))
                    }
                    placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                    aria-label="Google Calendar Secret iCal URL"
                  />
                  <button
                    type="button"
                    className="settings-btn settings-btn--secondary"
                    style={{ padding: "0 10px" }}
                    onClick={() => setShowIcsUrl((prev) => !prev)}
                    aria-label={showIcsUrl ? "Hide URL" : "Show URL"}
                    title={showIcsUrl ? "Hide URL" : "Show URL"}
                  >
                    {showIcsUrl ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button type="submit" className="settings-btn" disabled={isSyncingCal}>
                    <RefreshCw
                      size={13}
                      strokeWidth={2.2}
                      style={{
                        animation: isSyncingCal ? "wifiSpin 750ms linear infinite" : undefined,
                      }}
                    />
                    {isSyncingCal ? "Syncing..." : "Sync Now"}
                  </button>
                </div>
                <span className="settings-row-desc" style={{ fontWeight: 550 }}>
                  {calStatus}
                </span>
              </form>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Auto-sync Calendar</span>
                  <span className="settings-row-desc">
                    Refresh upcoming events automatically in the background
                  </span>
                </div>
                <Switch
                  checked={calendarDraft.autoSync}
                  onChange={(next) => {
                    const updated = { ...calendarDraft, autoSync: next };
                    setCalendarDraft(updated);
                    onUpdateSettings({ calendar: updated });
                  }}
                  label="Auto-sync calendar"
                />
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Refresh Interval</span>
                  <span className="settings-row-desc">
                    How often Auralis checks your .ics feed
                  </span>
                </div>
                <div className="segmented-control" role="group" aria-label="Refresh interval">
                  {REFRESH_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={`segmented-btn${calendarDraft.refreshIntervalMins === mins ? " is-active" : ""
                        }`}
                      onClick={() => {
                        const updated = { ...calendarDraft, refreshIntervalMins: mins };
                        setCalendarDraft(updated);
                        onUpdateSettings({ calendar: updated });
                      }}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row settings-row--stacked">
                <div className="slider-row-head">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Max Events</span>
                    <span className="settings-row-desc">
                      Maximum number of upcoming calendar events shown in the widget
                    </span>
                  </div>
                  <span className="settings-value-badge">{calendarDraft.maxEvents}</span>
                </div>
                <input
                  type="range"
                  className="settings-slider"
                  min={3}
                  max={8}
                  step={1}
                  value={calendarDraft.maxEvents}
                  onChange={(e) => {
                    const updated = {
                      ...calendarDraft,
                      maxEvents: Number(e.target.value),
                    };
                    setCalendarDraft(updated);
                    onUpdateSettings({ calendar: updated });
                  }}
                  aria-label="Maximum calendar events"
                />
              </div>
            </div>
          </>
        )}

        {section === "music" && (() => {
          const meta = getMusicPlatformMeta(musicDraft.provider);
          const urlFieldKey: "spotifyPlaylistOrUrl" | "soundcloudUrl" | "youtubeMusicUrl" | null =
            musicDraft.provider === "spotify"
              ? "spotifyPlaylistOrUrl"
              : musicDraft.provider === "soundcloud"
                ? "soundcloudUrl"
                : musicDraft.provider === "youtube_music"
                  ? "youtubeMusicUrl"
                  : null;

          return (
            <>
              <header className="settings-content-header">
                <h1 className="settings-heading">Music Player</h1>
                <p className="settings-subheading">
                  Link your preferred streaming platform or fall back automatically to Windows playback (GSMTC).
                </p>
              </header>

              <div className="settings-card">
                <div className="settings-row settings-row--stacked">
                  <div className="settings-row-info">
                    <span className="settings-row-title">Preferred Platform</span>
                    <span className="settings-row-desc">{meta.helper}</span>
                  </div>
                  <div
                    className="segmented-control"
                    style={{ alignSelf: "flex-start", flexWrap: "wrap" }}
                    role="group"
                    aria-label="Music platform"
                  >
                    {MUSIC_PLATFORMS.map((platform) => (
                      <button
                        key={platform.id}
                        type="button"
                        className={`segmented-btn${musicDraft.provider === platform.id ? " is-active" : ""
                          }`}
                        onClick={() => handleSelectMusicProvider(platform.id)}
                      >
                        {platform.label}
                      </button>
                    ))}
                  </div>
                </div>

                {urlFieldKey && (
                  <form className="settings-row settings-row--stacked" onSubmit={handleSaveMusic}>
                    <div className="settings-row-info">
                      <span className="settings-row-title">
                        {meta.label} URL / Playlist
                      </span>
                      <span className="settings-row-desc">
                        Optional — leave blank to automatically control active Windows audio.
                      </span>
                    </div>
                    <div className="location-form" style={{ width: "100%" }}>
                      <input
                        type="text"
                        className="settings-input"
                        style={{ flex: 1, width: "auto" }}
                        value={musicDraft[urlFieldKey]}
                        onChange={(e) =>
                          setMusicDraft((prev) => ({
                            ...prev,
                            [urlFieldKey]: e.target.value,
                          }))
                        }
                        placeholder={meta.placeholder}
                        aria-label={`${meta.label} URL`}
                      />
                      <button type="submit" className="settings-btn">
                        {musicSaved ? "Saved!" : "Save & Sync"}
                      </button>
                    </div>
                  </form>
                )}

                <div className="settings-row">
                  <div className="settings-row-info">
                    <span className="settings-row-title">
                      Auto-fallback to Windows playback
                    </span>
                    <span className="settings-row-desc">
                      When another app plays audio on Windows, smoothly show its live GSMTC controls
                    </span>
                  </div>
                  <Switch
                    checked={musicDraft.autoFallbackToSystem}
                    onChange={(next) => {
                      const updated = { ...musicDraft, autoFallbackToSystem: next };
                      setMusicDraft(updated);
                      onUpdateSettings({ music: updated });
                    }}
                    label="Auto-fallback to Windows playback"
                  />
                </div>
              </div>
            </>
          );
        })()}

        {section === "system" && (
          <>
            <header className="settings-content-header">
              <h1 className="settings-heading">System & Startup</h1>
              <p className="settings-subheading">
                Manage Windows integration options and shell preferences.
              </p>
            </header>

            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">
                    Auto-hide notch during fullscreen apps
                  </span>
                  <span className="settings-row-desc">
                    Automatically hide Top Bar for fullscreen games, F11 browsers, and video players
                  </span>
                </div>
                <Switch
                  checked={settings.hideInFullscreen}
                  onChange={(next) => onUpdateSettings({ hideInFullscreen: next })}
                  label="Auto-hide notch during fullscreen apps"
                />
              </div>

              <div className="settings-row settings-row--stacked">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 16,
                  }}
                >
                  <div className="settings-row-info">
                    <span className="settings-row-title">
                      Launch Auralis on Windows startup
                    </span>
                    <span className="settings-row-desc">
                      Silently starts the Top Bar Notch with Windows (HKCU\...\Run)
                    </span>
                  </div>
                  <Switch
                    checked={settings.launchOnStartup}
                    onChange={(next) => {
                      if (!isUpdatingAutostart) void handleToggleAutostart(next);
                    }}
                    label="Launch Auralis on Windows startup"
                  />
                </div>
                {autostartError && (
                  <span className="about-field-error" role="alert">
                    {autostartError}
                  </span>
                )}
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="settings-row-title">Reset All Settings to Default</span>
                  <span className="settings-row-desc">
                    Restores theme, glass, auto-hide delays, and widgets
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-btn ${confirmReset ? "settings-btn--danger" : "settings-btn--secondary"
                    }`}
                  onClick={handleResetClick}
                >
                  <RotateCcw size={14} strokeWidth={2.2} />
                  {confirmReset ? "Click to Confirm" : "Reset All"}
                </button>
              </div>
            </div>
          </>
        )}

        {section === "about" && (
          <AboutSection onQuit={handleQuit} onResetSettings={onResetSettings} />
        )}
      </main>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { SHELL_EVENTS, type ResolvedTheme } from "../types/shell";

export const SETTINGS_STORAGE_KEY = "auralis-settings";

export type AccentPreset = "mint" | "blue" | "lavender" | "amber";
export type NotchFormat = "datetime" | "time";
export type MusicProvider = "system" | "spotify" | "soundcloud" | "youtube_music";
export type WidgetShapeId =
  | "scalloped"
  | "squircle"
  | "pill"
  | "clover"
  | "arch"
  | "card";
export type WidgetSizePreset = "sm" | "md" | "lg";

export interface WidgetDefaults {
  globalShape: WidgetShapeId; // default: "scalloped"
  glassOpacity: number; // 0.35 - 0.85, default: 0.62
}

export interface WidgetOverride {
  shape?: WidgetShapeId;
  size?: WidgetSizePreset;
}

export const WIDGET_SHAPE_IDS: WidgetShapeId[] = [
  "scalloped",
  "squircle",
  "pill",
  "clover",
  "arch",
  "card",
];

export const WIDGET_SHAPE_OPTIONS: Array<{
  id: WidgetShapeId;
  label: string;
  description: string;
}> = [
  { id: "scalloped", label: "Scalloped", description: "Organic flower silhouette" },
  { id: "squircle", label: "Squircle", description: "Smooth rounded square" },
  { id: "pill", label: "Pill", description: "Wide capsule shape" },
  { id: "clover", label: "Clover", description: "Soft 4-leaf mask" },
  { id: "arch", label: "Arch", description: "Curved dome & flat base" },
  { id: "card", label: "Card", description: "Minimal rounded rectangle" },
];

export const WIDGET_SIZE_PRESETS: Array<{
  id: WidgetSizePreset;
  label: string;
  shortLabel: string;
  scale: number;
}> = [
  { id: "sm", label: "Small", shortLabel: "S", scale: 0.85 },
  { id: "md", label: "Medium", shortLabel: "M", scale: 1.0 },
  { id: "lg", label: "Large", shortLabel: "L", scale: 1.2 },
];

export interface MusicSettings {
  provider: MusicProvider;
  spotifyPlaylistOrUrl: string;
  soundcloudUrl: string;
  youtubeMusicUrl: string;
  autoFallbackToSystem: boolean;
}

export interface CalendarSettings {
  icsUrl: string;
  refreshIntervalMins: number; // 5 | 15 | 30 | 60
  maxEvents: number; // 3 - 8
  autoSync: boolean;
}

export interface WidgetsVisibility {
  clock: boolean;
  media: boolean;
  weather: boolean;
  upcoming: boolean;
  system: boolean;
  battery: boolean;
  notes: boolean;
  pomodoro: boolean;
  quickLinks: boolean;
}

export interface PairedPhone {
  alias: string;
  ip: string;
  port: number;
  deviceModel?: string;
  protocol: "localsend" | "web";
  lastSeen?: string;
}

export interface AuralisSettings {
  // Appearance
  glassOpacity: number; // 0.35 - 0.95
  blurIntensity: number; // 0 - 36 px
  accentColor: AccentPreset;

  // Top Bar & Notch
  topBarAutoHide: boolean;
  topBarHideDelay: number; // 0.5 - 5.0 s
  notchFormat: NotchFormat;

  // Phone Drop Zone
  dropToPhoneEnabled: boolean;
  dropZoneHotkeyEnabled: boolean;
  autoOpenPhoneUrls: boolean;
  receiveDir?: string;
  linkToken?: string;
  preferredPhoneIp: string;
  pairedPhone?: PairedPhone;

  // Desktop Widgets
  widgetsEnabled: boolean;
  widgetsVisible: WidgetsVisibility;
  widgetDefaults: WidgetDefaults;
  widgetOverrides: Record<string, WidgetOverride>;
  weatherLocation: string;
  weatherCity?: string;
  weatherLat?: number;
  weatherLon?: number;
  weatherTimezone?: string;
  weatherSource?: "manual" | "gps" | "ip";

  // Music Player
  music: MusicSettings;

  // Calendar & Tasks
  calendar: CalendarSettings;

  // System & Startup
  launchOnStartup: boolean;
  hideInFullscreen: boolean;
}

export const ACCENT_SWATCHES: Array<{
  id: AccentPreset;
  label: string;
  swatch: string;
  light: { bg: string; hover: string; strong: string; text: string };
  dark: { bg: string; hover: string; strong: string; text: string };
}> = [
  {
    id: "mint",
    label: "Mint Green",
    swatch: "#c4eed0",
    light: {
      bg: "#c4eed0",
      hover: "#b2e6c1",
      strong: "#3c9b5d",
      text: "#072711",
    },
    dark: {
      bg: "rgba(196, 238, 208, 0.20)",
      hover: "rgba(196, 238, 208, 0.28)",
      strong: "#c4eed0",
      text: "#c4eed0",
    },
  },
  {
    id: "blue",
    label: "Soft Blue",
    swatch: "#c2e7ff",
    light: {
      bg: "#c2e7ff",
      hover: "#addcff",
      strong: "#2f7ec4",
      text: "#003355",
    },
    dark: {
      bg: "rgba(194, 231, 255, 0.20)",
      hover: "rgba(194, 231, 255, 0.28)",
      strong: "#c2e7ff",
      text: "#c2e7ff",
    },
  },
  {
    id: "lavender",
    label: "Lavender",
    swatch: "#e4d9ff",
    light: {
      bg: "#e4d9ff",
      hover: "#d6c6ff",
      strong: "#795bc4",
      text: "#2c1759",
    },
    dark: {
      bg: "rgba(228, 217, 255, 0.20)",
      hover: "rgba(228, 217, 255, 0.28)",
      strong: "#e4d9ff",
      text: "#e4d9ff",
    },
  },
  {
    id: "amber",
    label: "Warm Amber",
    swatch: "#ffe0b2",
    light: {
      bg: "#ffe0b2",
      hover: "#ffd391",
      strong: "#c97a16",
      text: "#452300",
    },
    dark: {
      bg: "rgba(255, 224, 178, 0.20)",
      hover: "rgba(255, 224, 178, 0.28)",
      strong: "#ffe0b2",
      text: "#ffe0b2",
    },
  },
];

export const DEFAULT_SETTINGS: AuralisSettings = {
  glassOpacity: 0.72,
  blurIntensity: 20,
  accentColor: "mint",

  topBarAutoHide: true,
  topBarHideDelay: 2.0,
  notchFormat: "datetime",

  dropToPhoneEnabled: true,
  dropZoneHotkeyEnabled: true,
  autoOpenPhoneUrls: false,
  preferredPhoneIp: "",

  widgetsEnabled: false,
  widgetsVisible: {
    clock: false,
    media: false,
    weather: false,
    upcoming: false,
    system: false,
    battery: false,
    notes: false,
    pomodoro: false,
    quickLinks: false,
  },
  widgetDefaults: {
    globalShape: "scalloped",
    glassOpacity: 0.62,
  },
  widgetOverrides: {},
  weatherLocation: "Wayanad, KL",

  music: {
    provider: "system",
    spotifyPlaylistOrUrl: "",
    soundcloudUrl: "",
    youtubeMusicUrl: "",
    autoFallbackToSystem: true,
  },

  calendar: {
    icsUrl: "",
    refreshIntervalMins: 15,
    maxEvents: 5,
    autoSync: true,
  },

  launchOnStartup: false,
  hideInFullscreen: true,
};

function isValidWidgetShape(value: unknown): value is WidgetShapeId {
  return (
    typeof value === "string" &&
    WIDGET_SHAPE_IDS.includes(value as WidgetShapeId)
  );
}

function isValidWidgetSize(value: unknown): value is WidgetSizePreset {
  return value === "sm" || value === "md" || value === "lg";
}

function sanitizeWidgetOverrides(raw: unknown): Record<string, WidgetOverride> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, WidgetOverride> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const entry = value as { shape?: unknown; size?: unknown };
    const clean: WidgetOverride = {};
    if (isValidWidgetShape(entry.shape)) clean.shape = entry.shape;
    if (isValidWidgetSize(entry.size)) clean.size = entry.size;
    if (clean.shape || clean.size) {
      result[key] = clean;
    }
  }
  return result;
}

export function resolveWidgetShape(
  widgetId: string,
  settings: AuralisSettings
): WidgetShapeId {
  return settings.widgetOverrides?.[widgetId]?.shape ?? settings.widgetDefaults.globalShape;
}

export function resolveWidgetSize(
  widgetId: string,
  settings: AuralisSettings
): WidgetSizePreset {
  return settings.widgetOverrides?.[widgetId]?.size ?? "md";
}

function mergeWithDefaults(raw: unknown): AuralisSettings {
  if (!raw || typeof raw !== "object") return DEFAULT_SETTINGS;
  const candidate = raw as Partial<AuralisSettings>;

  return {
    glassOpacity:
      typeof candidate.glassOpacity === "number"
        ? Math.min(0.95, Math.max(0.35, candidate.glassOpacity))
        : DEFAULT_SETTINGS.glassOpacity,
    blurIntensity:
      typeof candidate.blurIntensity === "number"
        ? Math.min(36, Math.max(0, candidate.blurIntensity))
        : DEFAULT_SETTINGS.blurIntensity,
    accentColor: ACCENT_SWATCHES.some((s) => s.id === candidate.accentColor)
      ? (candidate.accentColor as AccentPreset)
      : DEFAULT_SETTINGS.accentColor,

    topBarAutoHide:
      typeof candidate.topBarAutoHide === "boolean"
        ? candidate.topBarAutoHide
        : DEFAULT_SETTINGS.topBarAutoHide,
    topBarHideDelay:
      typeof candidate.topBarHideDelay === "number"
        ? Math.min(5.0, Math.max(0.5, candidate.topBarHideDelay))
        : DEFAULT_SETTINGS.topBarHideDelay,
    notchFormat:
      candidate.notchFormat === "time" || candidate.notchFormat === "datetime"
        ? candidate.notchFormat
        : DEFAULT_SETTINGS.notchFormat,

    dropToPhoneEnabled:
      typeof candidate.dropToPhoneEnabled === "boolean"
        ? candidate.dropToPhoneEnabled
        : DEFAULT_SETTINGS.dropToPhoneEnabled,
    dropZoneHotkeyEnabled:
      typeof candidate.dropZoneHotkeyEnabled === "boolean"
        ? candidate.dropZoneHotkeyEnabled
        : DEFAULT_SETTINGS.dropZoneHotkeyEnabled,
    autoOpenPhoneUrls:
      typeof candidate.autoOpenPhoneUrls === "boolean"
        ? candidate.autoOpenPhoneUrls
        : DEFAULT_SETTINGS.autoOpenPhoneUrls,
    receiveDir:
      typeof candidate.receiveDir === "string" && candidate.receiveDir.trim()
        ? candidate.receiveDir.trim()
        : undefined,
    linkToken:
      typeof candidate.linkToken === "string" && candidate.linkToken.trim()
        ? candidate.linkToken.trim()
        : undefined,
    preferredPhoneIp:
      typeof candidate.preferredPhoneIp === "string"
        ? candidate.preferredPhoneIp.trim()
        : DEFAULT_SETTINGS.preferredPhoneIp,
    pairedPhone:
      candidate.pairedPhone &&
      typeof candidate.pairedPhone === "object" &&
      typeof candidate.pairedPhone.ip === "string" &&
      candidate.pairedPhone.ip.trim().length > 0
        ? {
            alias:
              typeof candidate.pairedPhone.alias === "string" &&
              candidate.pairedPhone.alias.trim()
                ? candidate.pairedPhone.alias.trim()
                : candidate.pairedPhone.ip.trim(),
            ip: candidate.pairedPhone.ip.trim(),
            port:
              typeof candidate.pairedPhone.port === "number" &&
              Number.isFinite(candidate.pairedPhone.port)
                ? Math.max(1, Math.min(65535, Math.round(candidate.pairedPhone.port)))
                : 53317,
            deviceModel:
              typeof candidate.pairedPhone.deviceModel === "string" &&
              candidate.pairedPhone.deviceModel.trim()
                ? candidate.pairedPhone.deviceModel.trim()
                : undefined,
            protocol:
              candidate.pairedPhone.protocol === "web" ? "web" : "localsend",
            lastSeen:
              typeof candidate.pairedPhone.lastSeen === "string"
                ? candidate.pairedPhone.lastSeen
                : undefined,
          }
        : undefined,

    widgetsEnabled:
      typeof candidate.widgetsEnabled === "boolean"
        ? candidate.widgetsEnabled
        : DEFAULT_SETTINGS.widgetsEnabled,
    widgetsVisible: {
      ...DEFAULT_SETTINGS.widgetsVisible,
      ...(candidate.widgetsVisible && typeof candidate.widgetsVisible === "object"
        ? candidate.widgetsVisible
        : {}),
    },
    widgetDefaults: {
      globalShape: isValidWidgetShape(candidate.widgetDefaults?.globalShape)
        ? candidate.widgetDefaults.globalShape
        : DEFAULT_SETTINGS.widgetDefaults.globalShape,
      glassOpacity:
        typeof candidate.widgetDefaults?.glassOpacity === "number" &&
        Number.isFinite(candidate.widgetDefaults.glassOpacity)
          ? Math.min(0.85, Math.max(0.35, candidate.widgetDefaults.glassOpacity))
          : DEFAULT_SETTINGS.widgetDefaults.glassOpacity,
    },
    widgetOverrides: sanitizeWidgetOverrides(candidate.widgetOverrides),
    weatherLocation:
      typeof candidate.weatherLocation === "string" && candidate.weatherLocation.trim()
        ? candidate.weatherLocation.trim()
        : typeof candidate.weatherCity === "string" && candidate.weatherCity.trim()
        ? candidate.weatherCity.trim()
        : DEFAULT_SETTINGS.weatherLocation,
    weatherCity:
      typeof candidate.weatherCity === "string" && candidate.weatherCity.trim()
        ? candidate.weatherCity.trim()
        : typeof candidate.weatherLocation === "string" && candidate.weatherLocation.trim()
        ? candidate.weatherLocation.trim()
        : undefined,
    weatherLat:
      typeof candidate.weatherLat === "number" && Number.isFinite(candidate.weatherLat)
        ? candidate.weatherLat
        : undefined,
    weatherLon:
      typeof candidate.weatherLon === "number" && Number.isFinite(candidate.weatherLon)
        ? candidate.weatherLon
        : undefined,
    weatherTimezone:
      typeof candidate.weatherTimezone === "string" && candidate.weatherTimezone.trim()
        ? candidate.weatherTimezone.trim()
        : undefined,
    weatherSource:
      candidate.weatherSource === "manual" ||
      candidate.weatherSource === "gps" ||
      candidate.weatherSource === "ip"
        ? candidate.weatherSource
        : undefined,

    music: {
      provider:
        candidate.music?.provider === "spotify" ||
        candidate.music?.provider === "soundcloud" ||
        candidate.music?.provider === "youtube_music" ||
        candidate.music?.provider === "system"
          ? candidate.music.provider
          : DEFAULT_SETTINGS.music.provider,
      spotifyPlaylistOrUrl:
        typeof candidate.music?.spotifyPlaylistOrUrl === "string"
          ? candidate.music.spotifyPlaylistOrUrl
          : DEFAULT_SETTINGS.music.spotifyPlaylistOrUrl,
      soundcloudUrl:
        typeof candidate.music?.soundcloudUrl === "string"
          ? candidate.music.soundcloudUrl
          : DEFAULT_SETTINGS.music.soundcloudUrl,
      youtubeMusicUrl:
        typeof candidate.music?.youtubeMusicUrl === "string"
          ? candidate.music.youtubeMusicUrl
          : DEFAULT_SETTINGS.music.youtubeMusicUrl,
      autoFallbackToSystem:
        typeof candidate.music?.autoFallbackToSystem === "boolean"
          ? candidate.music.autoFallbackToSystem
          : DEFAULT_SETTINGS.music.autoFallbackToSystem,
    },

    calendar: {
      icsUrl:
        typeof candidate.calendar?.icsUrl === "string"
          ? candidate.calendar.icsUrl
          : DEFAULT_SETTINGS.calendar.icsUrl,
      refreshIntervalMins:
        typeof candidate.calendar?.refreshIntervalMins === "number" &&
        [5, 15, 30, 60].includes(candidate.calendar.refreshIntervalMins)
          ? candidate.calendar.refreshIntervalMins
          : DEFAULT_SETTINGS.calendar.refreshIntervalMins,
      maxEvents:
        typeof candidate.calendar?.maxEvents === "number"
          ? Math.min(8, Math.max(3, Math.round(candidate.calendar.maxEvents)))
          : DEFAULT_SETTINGS.calendar.maxEvents,
      autoSync:
        typeof candidate.calendar?.autoSync === "boolean"
          ? candidate.calendar.autoSync
          : DEFAULT_SETTINGS.calendar.autoSync,
    },

    launchOnStartup:
      typeof candidate.launchOnStartup === "boolean"
        ? candidate.launchOnStartup
        : DEFAULT_SETTINGS.launchOnStartup,
    hideInFullscreen:
      typeof candidate.hideInFullscreen === "boolean"
        ? candidate.hideInFullscreen
        : DEFAULT_SETTINGS.hideInFullscreen,
  };
}

export function loadSettings(): AuralisSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return mergeWithDefaults(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AuralisSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Applies live Appearance settings (glass opacity, blur intensity, accent swatch)
 * directly to CSS custom properties on `:root` for instant updates across windows.
 */
export function applyAppearanceSettings(
  settings: AuralisSettings,
  resolvedTheme: ResolvedTheme
): void {
  const root = document.documentElement;
  const isDark = resolvedTheme === "dark";

  // Dark glass subtly lowers base opacity slightly relative to light mode so it matches default 0.72 / 0.68 feel.
  const opacity = isDark
    ? Math.max(0.28, Math.min(0.94, settings.glassOpacity - 0.04))
    : settings.glassOpacity;

  const glassBg = isDark
    ? `rgba(28, 34, 40, ${opacity.toFixed(2)})`
    : `rgba(240, 244, 248, ${opacity.toFixed(2)})`;

  const widgetBaseOpacity = settings.widgetDefaults?.glassOpacity ?? 0.62;
  const widgetOpacity = isDark
    ? Math.max(0.28, Math.min(0.85, widgetBaseOpacity - 0.04))
    : Math.max(0.35, Math.min(0.85, widgetBaseOpacity));
  const widgetGlassBg = isDark
    ? `rgba(28, 34, 40, ${widgetOpacity.toFixed(2)})`
    : `rgba(240, 244, 248, ${widgetOpacity.toFixed(2)})`;

  const swatch =
    ACCENT_SWATCHES.find((s) => s.id === settings.accentColor) ?? ACCENT_SWATCHES[0];
  const palette = isDark ? swatch.dark : swatch.light;

  root.style.setProperty("--glass-bg", glassBg);
  root.style.setProperty("--widget-glass-bg", widgetGlassBg);
  root.style.setProperty("--glass-blur", `${settings.blurIntensity}px`);
  root.style.setProperty("--accent-mint", palette.bg);
  root.style.setProperty("--accent-mint-hover", palette.hover);
  root.style.setProperty("--accent-mint-strong", palette.strong);
  root.style.setProperty("--accent-mint-text", palette.text);
}

function broadcastSettings(next: AuralisSettings): void {
  void emit<AuralisSettings>(SHELL_EVENTS.SETTINGS_CHANGED, next).catch(() => {
    // Running outside Tauri (e.g., plain browser preview).
  });
}

export function useSettings() {
  const [settings, setSettingsState] = useState<AuralisSettings>(() => loadSettings());

  useEffect(() => {
    let isMounted = true;
    let unlisten: (() => void) | undefined;

    void listen<AuralisSettings>(SHELL_EVENTS.SETTINGS_CHANGED, (event) => {
      if (!isMounted) return;
      const merged = mergeWithDefaults(event.payload);
      saveSettings(merged);
      setSettingsState(merged);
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
  }, []);

  const updateSettings = useCallback(
    (updater: Partial<AuralisSettings> | ((prev: AuralisSettings) => AuralisSettings)) => {
      setSettingsState((prev) => {
        const nextRaw = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        const next = mergeWithDefaults(nextRaw);
        saveSettings(next);
        broadcastSettings(next);
        return next;
      });
    },
    []
  );

  const resetSettings = useCallback(() => {
    const fresh = mergeWithDefaults(DEFAULT_SETTINGS);
    saveSettings(fresh);
    setSettingsState(fresh);
    broadcastSettings(fresh);
  }, []);

  return {
    settings,
    updateSettings,
    resetSettings,
  };
}

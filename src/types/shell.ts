export type WorkspaceTab = "home" | "files" | "phone" | "settings";

export type ThemeMode = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export interface ThemeChangePayload {
  mode: ThemeMode;
  resolved: ResolvedTheme;
}

export interface SystemStatus {
  wifiConnected: boolean;
  volumePercent: number;
  isMuted: boolean;
  batteryPercent: number;
}

export interface MediaStatus {
  title: string;
  artist: string;
  source_app: string;
  is_playing: boolean;
  position_secs: number;
  duration_secs: number;
  thumbnail_base64: string | null;
}

export const SHELL_EVENTS = {
  THEME_CHANGED: "theme-changed",
  SETTINGS_CHANGED: "settings-changed",
  MEDIA_STATUS_CHANGED: "media-status-changed",
  WIDGET_LAYOUT_CHANGED: "widget-layout-changed",
  WIDGET_LAYOUT_RESET: "widget-layout-reset",
  WIDGET_EDIT_MODE_CHANGED: "widget-edit-mode-changed",
  CALENDAR_SYNC_NOW: "calendar-sync-now",
  BATTERY_STATUS: "battery-status",
  CONNECTIVITY_EVENT: "connectivity-event",
} as const;

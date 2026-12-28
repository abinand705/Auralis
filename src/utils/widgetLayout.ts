import { useCallback, useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { SHELL_EVENTS } from "../types/shell";
import type { WidgetSizePreset } from "./settings";

export const WIDGET_LAYOUT_STORAGE_KEY = "auralis-widget-layout";

export type WidgetId =
  | "clock"
  | "media"
  | "weather"
  | "upcoming"
  | "system"
  | "battery"
  | "notes"
  | "pomodoro"
  | "quickLinks";

export interface WidgetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WidgetLayoutMap = Record<WidgetId, WidgetRect>;

export const WIDGET_IDS: WidgetId[] = [
  "clock",
  "media",
  "weather",
  "upcoming",
  "system",
  "battery",
  "notes",
  "pomodoro",
  "quickLinks",
];

export const SIZE_PRESET_MULTIPLIERS: Record<WidgetSizePreset, number> = {
  sm: 0.85,
  md: 1.0,
  lg: 1.2,
};

export const WIDGET_CONSTRAINTS: Record<
  WidgetId,
  { minWidth: number; minHeight: number; baseWidth: number; baseHeight: number; label: string }
> = {
  clock: { minWidth: 185, minHeight: 118, baseWidth: 276, baseHeight: 152, label: "Clock & Greeting" },
  media: { minWidth: 220, minHeight: 144, baseWidth: 276, baseHeight: 190, label: "Media Player" },
  weather: { minWidth: 210, minHeight: 142, baseWidth: 288, baseHeight: 176, label: "Weather" },
  upcoming: { minWidth: 210, minHeight: 132, baseWidth: 288, baseHeight: 188, label: "Upcoming Events" },
  system: { minWidth: 210, minHeight: 126, baseWidth: 288, baseHeight: 152, label: "System Monitor" },
  battery: { minWidth: 190, minHeight: 108, baseWidth: 276, baseHeight: 126, label: "Battery Status" },
  notes: { minWidth: 190, minHeight: 128, baseWidth: 248, baseHeight: 168, label: "Quick Notes" },
  pomodoro: { minWidth: 190, minHeight: 136, baseWidth: 236, baseHeight: 168, label: "Pomodoro Timer" },
  quickLinks: { minWidth: 196, minHeight: 118, baseWidth: 248, baseHeight: 144, label: "Quick Links" },
};

export function getPresetWidgetSize(
  id: WidgetId,
  preset: WidgetSizePreset
): { width: number; height: number } {
  const { baseWidth, baseHeight, minWidth, minHeight } = WIDGET_CONSTRAINTS[id];
  const scale = SIZE_PRESET_MULTIPLIERS[preset];
  return {
    width: Math.max(minWidth, Math.round(baseWidth * scale)),
    height: Math.max(minHeight, Math.round(baseHeight * scale)),
  };
}

const EDGE_X = 24;
const EDGE_Y = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampWidgetRect(
  id: WidgetId,
  rect: WidgetRect,
  viewportWidth = window.innerWidth || 1440,
  viewportHeight = window.innerHeight || 720
): WidgetRect {
  const { minWidth, minHeight } = WIDGET_CONSTRAINTS[id];
  const width = Math.round(clamp(rect.width, minWidth, Math.max(minWidth, viewportWidth - 16)));
  const height = Math.round(clamp(rect.height, minHeight, Math.max(minHeight, viewportHeight - 16)));
  const x = Math.round(clamp(rect.x, 0, Math.max(0, viewportWidth - width)));
  const y = Math.round(clamp(rect.y, 0, Math.max(0, viewportHeight - height)));
  return { x, y, width, height };
}

/**
 * Generates clean initial edge-column positions leaving the center wallpaper clear.
 */
export function getDefaultWidgetLayout(
  viewportWidth = typeof window !== "undefined" ? window.innerWidth || 1440 : 1440,
  viewportHeight = typeof window !== "undefined" ? window.innerHeight || 720 : 720
): WidgetLayoutMap {
  const leftW = Math.round(clamp(viewportWidth * 0.21, 256, 296));
  const rightW = Math.round(clamp(viewportWidth * 0.22, 268, 308));
  const innerW = Math.round(clamp(viewportWidth * 0.175, 218, 252));
  const rightX = Math.max(EDGE_X, viewportWidth - EDGE_X - rightW);
  const leftInnerX = EDGE_X + leftW + 16;
  const rightInnerX = Math.max(EDGE_X, rightX - 16 - innerW);

  const usableH = Math.max(480, viewportHeight - EDGE_Y * 2);
  const clockH = Math.min(152, Math.round(usableH * 0.24));
  const mediaH = Math.min(190, Math.round(usableH * 0.30));
  const batteryH = Math.min(126, Math.max(112, usableH - clockH - mediaH - 28));
  const batteryY = Math.round(EDGE_Y + clockH + Math.max(12, (usableH - clockH - mediaH - batteryH) / 2));

  const weatherH = Math.min(176, Math.round(usableH * 0.28));
  const systemH = Math.min(152, Math.round(usableH * 0.24));
  const upcomingH = Math.min(192, Math.max(146, usableH - weatherH - systemH - 28));
  const upcomingY = Math.round(EDGE_Y + weatherH + Math.max(12, (usableH - weatherH - systemH - upcomingH) / 2));

  const notesH = Math.min(168, Math.round(usableH * 0.26));
  const pomodoroH = Math.min(168, Math.round(usableH * 0.26));
  const quickLinksH = Math.min(144, Math.round(usableH * 0.23));

  return {
    clock: clampWidgetRect("clock", { x: EDGE_X, y: EDGE_Y, width: leftW, height: clockH }, viewportWidth, viewportHeight),
    battery: clampWidgetRect("battery", { x: EDGE_X, y: batteryY, width: leftW, height: batteryH }, viewportWidth, viewportHeight),
    media: clampWidgetRect("media", { x: EDGE_X, y: viewportHeight - EDGE_Y - mediaH, width: leftW, height: mediaH }, viewportWidth, viewportHeight),
    pomodoro: clampWidgetRect("pomodoro", { x: leftInnerX, y: EDGE_Y, width: innerW, height: pomodoroH }, viewportWidth, viewportHeight),
    notes: clampWidgetRect("notes", { x: leftInnerX, y: viewportHeight - EDGE_Y - notesH, width: innerW, height: notesH }, viewportWidth, viewportHeight),
    weather: clampWidgetRect("weather", { x: rightX, y: EDGE_Y, width: rightW, height: weatherH }, viewportWidth, viewportHeight),
    upcoming: clampWidgetRect("upcoming", { x: rightX, y: upcomingY, width: rightW, height: upcomingH }, viewportWidth, viewportHeight),
    system: clampWidgetRect("system", { x: rightX, y: viewportHeight - EDGE_Y - systemH, width: rightW, height: systemH }, viewportWidth, viewportHeight),
    quickLinks: clampWidgetRect("quickLinks", { x: rightInnerX, y: viewportHeight - EDGE_Y - quickLinksH, width: innerW, height: quickLinksH }, viewportWidth, viewportHeight),
  };
}

function isValidRect(value: unknown): value is WidgetRect {
  if (!value || typeof value !== "object") return false;
  const r = value as Partial<WidgetRect>;
  return (
    typeof r.x === "number" &&
    Number.isFinite(r.x) &&
    typeof r.y === "number" &&
    Number.isFinite(r.y) &&
    typeof r.width === "number" &&
    Number.isFinite(r.width) &&
    typeof r.height === "number" &&
    Number.isFinite(r.height)
  );
}

/**
 * Loads saved widget layout from `localStorage`. Never overwrites valid saved
 * entries; only fills in missing widget IDs from defaults.
 */
export function loadWidgetLayout(): WidgetLayoutMap {
  const defaults = getDefaultWidgetLayout();
  try {
    const raw = window.localStorage.getItem(WIDGET_LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<WidgetId, unknown>>;
    if (!parsed || typeof parsed !== "object") return defaults;

    const merged = { ...defaults };
    for (const id of WIDGET_IDS) {
      if (isValidRect(parsed[id])) {
        merged[id] = clampWidgetRect(id, parsed[id] as WidgetRect);
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveWidgetLayout(layout: WidgetLayoutMap): void {
  try {
    window.localStorage.setItem(WIDGET_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota errors.
  }
}

export function broadcastWidgetLayout(layout: WidgetLayoutMap): void {
  void emit<WidgetLayoutMap>(SHELL_EVENTS.WIDGET_LAYOUT_CHANGED, layout).catch(() => {
    // Running outside Tauri.
  });
}

export function broadcastWidgetEditMode(enabled: boolean): void {
  void emit<boolean>(SHELL_EVENTS.WIDGET_EDIT_MODE_CHANGED, enabled).catch(() => {
    // Running outside Tauri.
  });
}

export function requestResetWidgetLayout(): void {
  void emit(SHELL_EVENTS.WIDGET_LAYOUT_RESET).catch(() => {
    // Running outside Tauri.
  });
}

export function useWidgetLayout(isWidgetsWindow = false) {
  const [layout, setLayoutState] = useState<WidgetLayoutMap>(() => loadWidgetLayout());
  const [editMode, setEditModeState] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const unlistenFns: Array<() => void> = [];

    const setup = async () => {
      try {
        const stopLayout = await listen<WidgetLayoutMap>(
          SHELL_EVENTS.WIDGET_LAYOUT_CHANGED,
          (event) => {
            if (!isMounted || !event.payload) return;
            const next = { ...getDefaultWidgetLayout() };
            for (const id of WIDGET_IDS) {
              if (isValidRect(event.payload[id])) {
                next[id] = clampWidgetRect(id, event.payload[id]);
              }
            }
            saveWidgetLayout(next);
            setLayoutState(next);
          }
        );
        if (isMounted) unlistenFns.push(stopLayout);
        else stopLayout();

        const stopEdit = await listen<boolean>(
          SHELL_EVENTS.WIDGET_EDIT_MODE_CHANGED,
          (event) => {
            if (isMounted && typeof event.payload === "boolean") {
              setEditModeState(event.payload);
            }
          }
        );
        if (isMounted) unlistenFns.push(stopEdit);
        else stopEdit();

        if (isWidgetsWindow) {
          const stopReset = await listen(SHELL_EVENTS.WIDGET_LAYOUT_RESET, () => {
            if (!isMounted) return;
            const fresh = getDefaultWidgetLayout(window.innerWidth, window.innerHeight);
            saveWidgetLayout(fresh);
            setLayoutState(fresh);
            broadcastWidgetLayout(fresh);
          });
          if (isMounted) unlistenFns.push(stopReset);
          else stopReset();
        }
      } catch {
        // Running outside Tauri.
      }
    };

    void setup();

    return () => {
      isMounted = false;
      unlistenFns.forEach((fn) => fn());
    };
  }, [isWidgetsWindow]);

  const updateWidgetRect = useCallback((id: WidgetId, rect: WidgetRect, broadcast = true) => {
    setLayoutState((prev) => {
      const clamped = clampWidgetRect(id, rect);
      const next: WidgetLayoutMap = { ...prev, [id]: clamped };
      saveWidgetLayout(next);
      if (broadcast) broadcastWidgetLayout(next);
      return next;
    });
  }, []);

  const resetLayout = useCallback(() => {
    const fresh = getDefaultWidgetLayout();
    saveWidgetLayout(fresh);
    setLayoutState(fresh);
    broadcastWidgetLayout(fresh);
  }, []);

  const setEditMode = useCallback((enabled: boolean) => {
    setEditModeState(enabled);
    broadcastWidgetEditMode(enabled);
  }, []);

  return {
    layout,
    editMode,
    updateWidgetRect,
    resetLayout,
    setEditMode,
  };
}

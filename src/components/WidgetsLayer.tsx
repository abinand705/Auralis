import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MoveDiagonal2 } from "lucide-react";
import { SplashScreen, shouldPlayLaunchAnimation } from "./SplashScreen";
import { ClockWidget } from "./widgets/ClockWidget";
import { MediaWidget } from "./widgets/MediaWidget";
import { SystemWidget } from "./widgets/SystemWidget";
import { UpcomingWidget } from "./widgets/UpcomingWidget";
import { WeatherWidget } from "./widgets/WeatherWidget";
import type { ResolvedTheme } from "../types/shell";
import { DEFAULT_SETTINGS, type AuralisSettings } from "../utils/settings";
import {
  clampWidgetRect,
  useWidgetLayout,
  WIDGET_CONSTRAINTS,
  type WidgetId,
  type WidgetRect,
} from "../utils/widgetLayout";
import "./widgets/widgets.css";

interface DragState {
  id: WidgetId;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  startRect: WidgetRect;
}

export interface WidgetsLayerProps {
  settings?: AuralisSettings;
  resolvedTheme?: ResolvedTheme;
}

export function WidgetsLayer({
  settings = DEFAULT_SETTINGS,
  resolvedTheme = "light",
}: WidgetsLayerProps) {
  const { widgetsVisible, weatherLocation, music, calendar, showLaunchAnimation } = settings;
  const { layout, editMode, updateWidgetRect, setEditMode } = useWidgetLayout(true);

  const [isLaunchEntering, setIsLaunchEntering] = useState<boolean>(() =>
    shouldPlayLaunchAnimation(showLaunchAnimation)
  );
  const [activeId, setActiveId] = useState<WidgetId | null>(null);
  const [liveRect, setLiveRect] = useState<WidgetRect | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    if (!isLaunchEntering) return;
    const timer = window.setTimeout(() => {
      setIsLaunchEntering(false);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [isLaunchEntering]);

  // Sync visible widget rects to Rust for 50ms Win32 click-through hit-testing.
  useEffect(() => {
    const syncHitRegions = () => {
      const visibleIds: WidgetId[] = [
        ...(widgetsVisible.clock ? (["clock"] as const) : []),
        ...(widgetsVisible.media ? (["media"] as const) : []),
        ...(widgetsVisible.weather ? (["weather"] as const) : []),
        ...(widgetsVisible.upcoming ? (["upcoming"] as const) : []),
        ...(widgetsVisible.system ? (["system"] as const) : []),
      ];

      const rects = visibleIds.map((id) => {
        const r = activeId === id && liveRect ? liveRect : layout[id];
        return {
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
        };
      });

      void invoke("update_widgets_hit_regions", {
        rects,
        editMode,
      }).catch(() => {
        // Running outside Tauri.
      });
    };

    syncHitRegions();
    window.addEventListener("resize", syncHitRegions);
    return () => window.removeEventListener("resize", syncHitRegions);
  }, [activeId, editMode, layout, liveRect, widgetsVisible]);

  const beginInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    id: WidgetId,
    mode: "move" | "resize"
  ) => {
    if (!editMode || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const startRect = layout[id];
    dragRef.current = {
      id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      startRect,
    };
    setActiveId(id);
    setLiveRect(startRect);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    const candidate: WidgetRect =
      drag.mode === "move"
        ? {
            x: drag.startRect.x + dx,
            y: drag.startRect.y + dy,
            width: drag.startRect.width,
            height: drag.startRect.height,
          }
        : {
            x: drag.startRect.x,
            y: drag.startRect.y,
            width: drag.startRect.width + dx,
            height: drag.startRect.height + dy,
          };

    const clamped = clampWidgetRect(drag.id, candidate);
    setLiveRect(clamped);
  };

  const endInteraction = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const finalRect = liveRect ?? drag.startRect;
    updateWidgetRect(drag.id, finalRect, true);

    dragRef.current = null;
    setActiveId(null);
    setLiveRect(null);
  };

  const widgetItems: Array<{ id: WidgetId; visible: boolean; node: ReactNode }> = [
    { id: "clock", visible: widgetsVisible.clock, node: <ClockWidget /> },
    {
      id: "media",
      visible: widgetsVisible.media,
      node: <MediaWidget music={music} resolvedTheme={resolvedTheme} />,
    },
    {
      id: "weather",
      visible: widgetsVisible.weather,
      node: <WeatherWidget location={weatherLocation} />,
    },
    {
      id: "upcoming",
      visible: widgetsVisible.upcoming,
      node: <UpcomingWidget calendar={calendar} />,
    },
    { id: "system", visible: widgetsVisible.system, node: <SystemWidget /> },
  ];

  return (
    <div
      className={`widgets-canvas${editMode ? " is-editing" : ""}`}
      aria-label="Auralis desktop widgets"
    >
      <SplashScreen enabled={showLaunchAnimation} />

      {editMode && (
        <div className="widgets-edit-banner m3-glass" role="status">
          <span>Widget Edit Mode — Drag to move • Corner to resize</span>
          <button
            type="button"
            className="widgets-edit-banner-btn"
            onClick={() => setEditMode(false)}
          >
            Done
          </button>
        </div>
      )}

      {widgetItems.map(({ id, visible, node }, index) => {
        if (!visible) return null;
        const rect = activeId === id && liveRect ? liveRect : layout[id];
        const isInteracting = activeId === id;
        const frameStyle = {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          ...(isLaunchEntering ? { "--launch-delay": `${index * 60}ms` } : {}),
        } as CSSProperties;

        return (
          <div
            key={id}
            className={`widget-frame${isInteracting ? " is-interacting" : ""}${
              isLaunchEntering ? " is-launch-entering" : ""
            }`}
            style={frameStyle}
          >
            {node}

            {editMode && (
              <>
                <div
                  className="widget-drag-overlay"
                  onPointerDown={(e) => beginInteraction(e, id, "move")}
                  onPointerMove={handlePointerMove}
                  onPointerUp={endInteraction}
                  onPointerCancel={endInteraction}
                  title={`Drag to move ${WIDGET_CONSTRAINTS[id].label}`}
                />
                <span className="widget-edit-badge">{WIDGET_CONSTRAINTS[id].label}</span>
                {isInteracting && (
                  <span className="widget-size-badge">
                    {rect.width} × {rect.height}
                  </span>
                )}
                <button
                  type="button"
                  className="widget-resize-handle"
                  onPointerDown={(e) => beginInteraction(e, id, "resize")}
                  onPointerMove={handlePointerMove}
                  onPointerUp={endInteraction}
                  onPointerCancel={endInteraction}
                  aria-label={`Resize ${WIDGET_CONSTRAINTS[id].label}`}
                  title="Drag to resize"
                >
                  <MoveDiagonal2 size={12} strokeWidth={2.4} />
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

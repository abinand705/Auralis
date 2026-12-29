import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MoveDiagonal2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { BatteryWidget } from "./widgets/BatteryWidget";
import { ClockWidget } from "./widgets/ClockWidget";
import { MediaWidget } from "./widgets/MediaWidget";
import { NotesWidget } from "./widgets/NotesWidget";
import { PomodoroWidget } from "./widgets/PomodoroWidget";
import { QuickLinksWidget } from "./widgets/QuickLinksWidget";
import { SystemWidget } from "./widgets/SystemWidget";
import { UpcomingWidget } from "./widgets/UpcomingWidget";
import { WeatherWidget } from "./widgets/WeatherWidget";
import type { ResolvedTheme } from "../types/shell";
import {
  DEFAULT_SETTINGS,
  resolveWidgetShape,
  resolveWidgetSize,
  WIDGET_SHAPE_OPTIONS,
  WIDGET_SIZE_PRESETS,
  type AuralisSettings,
  type WidgetShapeId,
  type WidgetSizePreset,
} from "../utils/settings";
import {
  clampWidgetRect,
  getPresetWidgetSize,
  useWidgetLayout,
  WIDGET_CONSTRAINTS,
  WIDGET_IDS,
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

interface ContextMenuState {
  id: WidgetId;
  x: number;
  y: number;
}

export interface WidgetsLayerProps {
  settings?: AuralisSettings;
  onUpdateSettings?: (
    updater: Partial<AuralisSettings> | ((prev: AuralisSettings) => AuralisSettings)
  ) => void;
  resolvedTheme?: ResolvedTheme;
}

export function WidgetsLayer({
  settings = DEFAULT_SETTINGS,
  onUpdateSettings,
  resolvedTheme = "light",
}: WidgetsLayerProps) {
  const {
    widgetsEnabled,
    widgetsVisible,
    weatherLocation,
    music,
    calendar,
  } = settings;
  const anyWidgetVisible =
    widgetsEnabled && WIDGET_IDS.some((id) => widgetsVisible[id]);
  const { layout, editMode, updateWidgetRect, setEditMode } = useWidgetLayout(true);

  const [activeId, setActiveId] = useState<WidgetId | null>(null);
  const [liveRect, setLiveRect] = useState<WidgetRect | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  // Dismiss context menu on Escape or click outside.
  useEffect(() => {
    if (!contextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextMenu(null);
    };
    const onClick = () => setContextMenu(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onClick);
    };
  }, [contextMenu]);

  // Sync visible widget rects to Rust for 50ms Win32 click-through hit-testing.
  useEffect(() => {
    const syncHitRegions = () => {
      if (!anyWidgetVisible) {
        void invoke("update_widgets_hit_regions", {
          rects: [],
          editMode: false,
        }).catch(() => {});
        void invoke("set_widgets_window_visible", { visible: false }).catch(() => {});
        return;
      }

      const visibleIds = WIDGET_IDS.filter((id) => widgetsVisible[id]);

      const rects = visibleIds.map((id) => {
        const r = activeId === id && liveRect ? liveRect : layout[id];
        return {
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
        };
      });

      if (contextMenu) {
        rects.push({
          x: contextMenu.x,
          y: contextMenu.y,
          width: 232,
          height: 312,
        });
      }

      void invoke("set_widgets_window_visible", { visible: true }).catch(() => {});
      void invoke("update_widgets_hit_regions", {
        rects,
        editMode: editMode || Boolean(contextMenu),
      }).catch(() => {
        // Running outside Tauri.
      });
    };

    syncHitRegions();
    window.addEventListener("resize", syncHitRegions);
    return () => window.removeEventListener("resize", syncHitRegions);
  }, [activeId, anyWidgetVisible, contextMenu, editMode, layout, liveRect, widgetsVisible]);

  const applyShapeOverride = (id: WidgetId, shape: WidgetShapeId | null) => {
    if (!onUpdateSettings) return;
    onUpdateSettings((prev) => {
      const nextOverrides = { ...prev.widgetOverrides };
      const existing = { ...(nextOverrides[id] ?? {}) };
      if (shape === null) {
        delete existing.shape;
      } else {
        existing.shape = shape;
      }
      if (!existing.shape && !existing.size) {
        delete nextOverrides[id];
      } else {
        nextOverrides[id] = existing;
      }
      return { ...prev, widgetOverrides: nextOverrides };
    });
  };

  const applySizeOverride = (id: WidgetId, size: WidgetSizePreset) => {
    const target = getPresetWidgetSize(id, size);
    const current = layout[id];
    const nextRect = clampWidgetRect(id, {
      x: current.x,
      y: current.y,
      width: target.width,
      height: target.height,
    });
    updateWidgetRect(id, nextRect, true);

    if (!onUpdateSettings) return;
    onUpdateSettings((prev) => {
      const nextOverrides = { ...prev.widgetOverrides };
      const existing = { ...(nextOverrides[id] ?? {}) };
      if (size === "md") {
        delete existing.size;
      } else {
        existing.size = size;
      }
      if (!existing.shape && !existing.size) {
        delete nextOverrides[id];
      } else {
        nextOverrides[id] = existing;
      }
      return { ...prev, widgetOverrides: nextOverrides };
    });
  };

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

  const handleRemoveWidget = (id: WidgetId) => {
    setContextMenu(null);
    if (!onUpdateSettings) return;
    onUpdateSettings((prev) => ({
      ...prev,
      widgetsVisible: {
        ...prev.widgetsVisible,
        [id]: false,
      },
    }));
  };

  const handleEditWidget = () => {
    if (!editMode) {
      setEditMode(true);
    }
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLElement>, id: WidgetId) => {
    event.preventDefault();
    event.stopPropagation();
    const maxX = Math.max(8, (window.innerWidth || 1440) - 244);
    const maxY = Math.max(8, (window.innerHeight || 720) - 320);
    setContextMenu({
      id,
      x: Math.min(maxX, Math.max(8, event.clientX)),
      y: Math.min(maxY, Math.max(8, event.clientY)),
    });
  };

  const shapeFor = (id: WidgetId) => resolveWidgetShape(id, settings);

  const widgetItems: Array<{ id: WidgetId; visible: boolean; node: ReactNode }> = [
    { id: "clock", visible: widgetsVisible.clock, node: <ClockWidget shape={shapeFor("clock")} /> },
    {
      id: "media",
      visible: widgetsVisible.media,
      node: (
        <MediaWidget
          music={music}
          resolvedTheme={resolvedTheme}
          shape={shapeFor("media")}
        />
      ),
    },
    {
      id: "weather",
      visible: widgetsVisible.weather,
      node: (
        <WeatherWidget
          location={settings.weatherCity || weatherLocation}
          latitude={settings.weatherLat}
          longitude={settings.weatherLon}
          shape={shapeFor("weather")}
        />
      ),
    },
    {
      id: "upcoming",
      visible: widgetsVisible.upcoming,
      node: <UpcomingWidget calendar={calendar} shape={shapeFor("upcoming")} />,
    },
    {
      id: "system",
      visible: widgetsVisible.system,
      node: <SystemWidget shape={shapeFor("system")} />,
    },
    {
      id: "battery",
      visible: widgetsVisible.battery,
      node: <BatteryWidget shape={shapeFor("battery")} />,
    },
    {
      id: "notes",
      visible: widgetsVisible.notes,
      node: <NotesWidget shape={shapeFor("notes")} />,
    },
    {
      id: "pomodoro",
      visible: widgetsVisible.pomodoro,
      node: <PomodoroWidget shape={shapeFor("pomodoro")} />,
    },
    {
      id: "quickLinks",
      visible: widgetsVisible.quickLinks,
      node: <QuickLinksWidget shape={shapeFor("quickLinks")} />,
    },
  ];

  if (!anyWidgetVisible) {
    return null;
  }

  return (
    <div
      className={`widgets-canvas${editMode ? " is-editing" : ""}`}
      aria-label="Auralis desktop widgets"
    >
      {editMode && (
        <div className="widgets-edit-banner m3-glass" role="status">
          <span>Widget Edit Mode — Drag to move • Corner to resize • Pick shape &amp; size</span>
          <button
            type="button"
            className="widgets-edit-banner-btn"
            onClick={() => setEditMode(false)}
          >
            Done
          </button>
        </div>
      )}

      {widgetItems.map(({ id, visible, node }) => {
        if (!visible) return null;
        const rect = activeId === id && liveRect ? liveRect : layout[id];
        const isInteracting = activeId === id;
        const hasShapeOverride = Boolean(settings.widgetOverrides?.[id]?.shape);
        const activeShape = shapeFor(id);
        const activeSize = resolveWidgetSize(id, settings);

        const frameStyle = {
          left: `${rect.x}px`,
          top: `${rect.y}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
        } as CSSProperties;

        return (
          <div
            key={id}
            className={`widget-frame${isInteracting ? " is-interacting" : ""}`}
            style={frameStyle}
            onContextMenu={(e) => handleContextMenu(e, id)}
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

                {onUpdateSettings && (
                  <div
                    className="widget-edit-toolbar"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <select
                      className="widget-edit-select"
                      aria-label={`Shape for ${WIDGET_CONSTRAINTS[id].label}`}
                      value={hasShapeOverride ? activeShape : "__global__"}
                      onChange={(e) =>
                        applyShapeOverride(
                          id,
                          e.target.value === "__global__"
                            ? null
                            : (e.target.value as WidgetShapeId)
                        )
                      }
                    >
                      <option value="__global__">Global</option>
                      {WIDGET_SHAPE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <div
                      className="widget-edit-sizes"
                      role="group"
                      aria-label={`Size for ${WIDGET_CONSTRAINTS[id].label}`}
                    >
                      {WIDGET_SIZE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`widget-edit-size-btn${
                            activeSize === preset.id ? " is-active" : ""
                          }`}
                          onClick={() => applySizeOverride(id, preset.id)}
                          title={`${preset.label} preset`}
                        >
                          {preset.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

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

      {contextMenu && (
        <div
          className="widget-context-menu m3-glass"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          role="menu"
          aria-label={`${WIDGET_CONSTRAINTS[contextMenu.id].label} options`}
        >
          <div className="widget-ctx-header">
            <span>{WIDGET_CONSTRAINTS[contextMenu.id].label}</span>
            {settings.widgetOverrides?.[contextMenu.id]?.shape && (
              <button
                type="button"
                className="widget-ctx-reset"
                onClick={() => applyShapeOverride(contextMenu.id, null)}
                title="Use global shape"
              >
                <RotateCcw size={11} strokeWidth={2.3} />
              </button>
            )}
          </div>

          <div className="widget-ctx-actions">
            <button
              type="button"
              className="widget-ctx-action"
              onClick={handleEditWidget}
              role="menuitem"
            >
              <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
              <span>{editMode ? "Editing Active" : "Edit Widget"}</span>
            </button>
            <button
              type="button"
              className="widget-ctx-action is-danger"
              onClick={() => handleRemoveWidget(contextMenu.id)}
              role="menuitem"
            >
              <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
              <span>Remove Widget</span>
            </button>
          </div>

          <div className="widget-ctx-label">Shape</div>
          <div className="widget-ctx-shapes">
            {WIDGET_SHAPE_OPTIONS.map((opt) => {
              const isSelected = shapeFor(contextMenu.id) === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`widget-ctx-chip${isSelected ? " is-active" : ""}`}
                  onClick={() => applyShapeOverride(contextMenu.id, opt.id)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="widget-ctx-label">Size Preset</div>
          <div className="widget-ctx-sizes">
            {WIDGET_SIZE_PRESETS.map((preset) => {
              const isSelected = resolveWidgetSize(contextMenu.id, settings) === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`widget-ctx-chip${isSelected ? " is-active" : ""}`}
                  onClick={() => applySizeOverride(contextMenu.id, preset.id)}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

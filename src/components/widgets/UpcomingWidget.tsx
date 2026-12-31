import type { FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Calendar, Check, Plus, X } from "lucide-react";
import { SHELL_EVENTS } from "../../types/shell";
import { DEFAULT_SETTINGS, type CalendarSettings, type WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

interface AgendaEvent {
  id: string;
  title: string;
  time: string;
  color: string;
  completed: boolean;
  source: "local" | "calendar";
}

interface CalendarTask {
  id: string;
  title: string;
  time_label: string;
  start_iso: string;
  is_all_day: boolean;
}

interface CalendarCache {
  timestamp: number;
  icsUrl: string;
  events: CalendarTask[];
  lastError?: string | null;
}

const LOCAL_TASKS_KEY = "auralis:upcoming-events";
const MINI_TODOS_KEY = "auralis-mini-todos";
const COMPLETED_KEY = "auralis-completed-tasks";
const CALENDAR_CACHE_KEY = "auralis-calendar-cache";
const DOT_COLORS = ["#3c9b5d", "#4a90d9", "#8b72d6", "#d97757"];

const DEFAULT_LOCAL_TASKS: Array<{ id: string; title: string; time: string; color: string }> = [
  { id: "standup", title: "Design Review & Polish", time: "10:30 AM", color: "#3c9b5d" },
  { id: "sync", title: "Lunch Walk", time: "1:00 PM", color: "#4a90d9" },
  { id: "build", title: "Ship Auralis v0.2", time: "4:15 PM", color: "#8b72d6" },
];

function loadLocalTasks(): AgendaEvent[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_TASKS_KEY);
    if (!raw) {
      return DEFAULT_LOCAL_TASKS.map((t) => ({ ...t, completed: false, source: "local" }));
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter(
          (item) =>
            typeof item?.id === "string" &&
            typeof item?.title === "string" &&
            typeof item?.time === "string"
        )
        .map((item) => ({
          id: item.id,
          title: item.title,
          time: item.time,
          color: typeof item.color === "string" ? item.color : DOT_COLORS[0],
          completed: Boolean(item.completed),
          source: "local" as const,
        }));
    }
  } catch {
    // Ignore storage read errors.
  }
  return [];
}

function loadCompletedIds(): string[] {
  try {
    const raw = window.localStorage.getItem(COMPLETED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function loadCachedCalendarEvents(icsUrl: string): CalendarTask[] {
  if (!icsUrl.trim()) return [];
  try {
    const raw = window.localStorage.getItem(CALENDAR_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CalendarCache;
    if (parsed.icsUrl === icsUrl.trim() && Array.isArray(parsed.events)) {
      return parsed.events;
    }
  } catch {
    // Ignore storage read errors.
  }
  return [];
}

export interface UpcomingWidgetProps {
  calendar?: CalendarSettings;
  shape?: WidgetShapeId;
}

export function UpcomingWidget({
  calendar = DEFAULT_SETTINGS.calendar,
  shape = "scalloped",
}: UpcomingWidgetProps) {
  const [localTasks, setLocalTasks] = useState<AgendaEvent[]>(() => loadLocalTasks());
  const [calendarEvents, setCalendarEvents] = useState<CalendarTask[]>(() =>
    loadCachedCalendarEvents(calendar.icsUrl)
  );
  const [completedIds, setCompletedIds] = useState<string[]>(() => loadCompletedIds());
  const [isAdding, setIsAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("");
  const skipNextPhoneSyncRef = useRef(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(localTasks));
      const miniTodos = localTasks.map((t) => ({
        id: t.id,
        title: t.title,
        completed: t.completed,
      }));
      window.localStorage.setItem(MINI_TODOS_KEY, JSON.stringify(miniTodos));
      if (skipNextPhoneSyncRef.current) {
        skipNextPhoneSyncRef.current = false;
      } else {
        void invoke("sync_todos_to_phone", { items: miniTodos }).catch(() => {});
      }
    } catch {
      // Ignore storage write errors.
    }
  }, [localTasks]);

  // Receive real-time mini checklist updates from Auralis Link Android app.
  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen<Array<{ id?: string; title?: string; completed?: boolean }>>(
      "phone-link-todos-sync",
      (event) => {
        if (!active || !Array.isArray(event.payload)) return;
        const incoming = event.payload
          .filter(
            (item) =>
              typeof item?.id === "string" &&
              typeof item?.title === "string" &&
              item.title.trim().length > 0
          )
          .map((item, idx) => ({
            id: item.id as string,
            title: (item.title as string).trim(),
            time: "Synced",
            color: DOT_COLORS[idx % DOT_COLORS.length],
            completed: Boolean(item.completed),
            source: "local" as const,
          }));
        skipNextPhoneSyncRef.current = true;
        setLocalTasks(incoming);
      }
    )
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(COMPLETED_KEY, JSON.stringify(completedIds));
    } catch {
      // Ignore storage write errors.
    }
  }, [completedIds]);

  const fetchCalendar = useCallback(async () => {
    const url = calendar.icsUrl.trim();
    if (!url) {
      setCalendarEvents([]);
      return;
    }

    try {
      const events = await invoke<CalendarTask[]>("fetch_calendar_events", {
        icsUrl: url,
        maxEvents: calendar.maxEvents,
      });
      setCalendarEvents(events);
      try {
        const cache: CalendarCache = {
          timestamp: Date.now(),
          icsUrl: url,
          events,
          lastError: null,
        };
        window.localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify(cache));
      } catch {
        // Ignore quota errors.
      }
    } catch (err) {
      const message = typeof err === "string" ? err : "Could not sync calendar.";
      console.warn("[Auralis Calendar]", message);
      try {
        const cached = loadCachedCalendarEvents(url);
        window.localStorage.setItem(
          CALENDAR_CACHE_KEY,
          JSON.stringify({
            timestamp: Date.now(),
            icsUrl: url,
            events: cached,
            lastError: message,
          })
        );
      } catch {
        // Ignore.
      }
    }
  }, [calendar.icsUrl, calendar.maxEvents]);

  // Initial load, interval polling, and immediate sync on Settings updates.
  useEffect(() => {
    setCalendarEvents(loadCachedCalendarEvents(calendar.icsUrl));
    if (!calendar.icsUrl.trim()) return;

    void fetchCalendar();

    let intervalId: number | undefined;
    if (calendar.autoSync) {
      const ms = Math.max(5, calendar.refreshIntervalMins) * 60_000;
      intervalId = window.setInterval(() => void fetchCalendar(), ms);
    }

    let isMounted = true;
    let unlisten: (() => void) | undefined;

    void listen(SHELL_EVENTS.CALENDAR_SYNC_NOW, () => {
      if (isMounted) void fetchCalendar();
    })
      .then((fn) => {
        if (isMounted) unlisten = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (intervalId !== undefined) window.clearInterval(intervalId);
      if (unlisten) unlisten();
    };
  }, [calendar.autoSync, calendar.icsUrl, calendar.refreshIntervalMins, fetchCalendar]);

  const handleToggleCompleted = (id: string, isCalendar: boolean) => {
    if (isCalendar) {
      setCompletedIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
      return;
    }

    setLocalTasks((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
  };

  const handleDeleteLocal = (id: string) => {
    setLocalTasks((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) return;

    const nextItem: AgendaEvent = {
      id: `${Date.now()}`,
      title: trimmedTitle,
      time: newTime.trim() || "Today",
      color: DOT_COLORS[localTasks.length % DOT_COLORS.length],
      completed: false,
      source: "local",
    };

    setLocalTasks((prev) => [nextItem, ...prev]);
    setNewTitle("");
    setNewTime("");
    setIsAdding(false);
  };

  const syncedItems: AgendaEvent[] = calendarEvents.map((ev, idx) => ({
    id: ev.id,
    title: ev.title,
    time: ev.time_label,
    color: DOT_COLORS[idx % DOT_COLORS.length],
    completed: completedIds.includes(ev.id),
    source: "calendar",
  }));

  const combinedItems: AgendaEvent[] = calendar.icsUrl.trim()
    ? [...syncedItems, ...localTasks.filter((t) => !DEFAULT_LOCAL_TASKS.some((d) => d.id === t.id))]
    : localTasks;

  const visibleEvents = combinedItems.slice(0, Math.max(5, calendar.maxEvents + 2));

  return (
    <WidgetShape
      shape={shape}
      organicVariant="leaf"
      className="upcoming-widget"
      contentClassName="upcoming-organic-content"
      ariaLabel="Upcoming events"
    >
      <div className="widget-header">
        <h2 className="widget-title">Upcoming</h2>
        <button
          type="button"
          className="widget-link-btn"
          onClick={() => setIsAdding((prev) => !prev)}
          aria-expanded={isAdding}
        >
          {isAdding ? (
            <>Cancel</>
          ) : (
            <>
              <Plus size={12} strokeWidth={2.4} aria-hidden="true" />
              Add
            </>
          )}
        </button>
      </div>

      {isAdding && (
        <form className="upcoming-form" onSubmit={handleAddSubmit}>
          <input
            type="text"
            className="upcoming-input"
            placeholder="New task or event..."
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            autoFocus
            aria-label="Event title"
          />
          <div className="upcoming-form-row">
            <input
              type="text"
              className="upcoming-input upcoming-input--time"
              placeholder="Time (e.g. 5:30 PM)"
              value={newTime}
              onChange={(event) => setNewTime(event.target.value)}
              aria-label="Event time"
            />
            <button type="submit" className="upcoming-submit-btn">
              Add
            </button>
          </div>
        </form>
      )}

      <div className="upcoming-list" role="list">
        {visibleEvents.length === 0 ? (
          <p className="upcoming-empty">
            {calendar.icsUrl.trim()
              ? "No upcoming events"
              : "Paste your .ics URL in Settings"}
          </p>
        ) : (
          visibleEvents.map((item, idx) => (
            <div
              key={item.id}
              className={`upcoming-item upcoming-item--wavy ${
                idx % 2 === 0 ? "is-wave-a" : "is-wave-b"
              }${item.completed ? " is-completed" : ""}`}
              role="listitem"
            >
              <button
                type="button"
                className="upcoming-check"
                style={{
                  borderColor: item.completed ? "var(--accent-mint-strong)" : item.color,
                  backgroundColor: item.completed ? "var(--accent-mint-strong)" : "transparent",
                }}
                onClick={() => handleToggleCompleted(item.id, item.source === "calendar")}
                aria-label={
                  item.completed
                    ? `Mark "${item.title}" incomplete`
                    : `Mark "${item.title}" complete`
                }
                aria-pressed={item.completed}
              >
                {item.completed && <Check size={10} strokeWidth={3} color="#ffffff" />}
              </button>

              <div
                className="upcoming-content"
                onClick={() => handleToggleCompleted(item.id, item.source === "calendar")}
              >
                <span className="upcoming-title" title={item.title}>
                  {item.title}
                </span>
                <span className="upcoming-time">
                  {item.source === "calendar" && (
                    <Calendar
                      size={9.5}
                      strokeWidth={2.2}
                      style={{ marginRight: 3, verticalAlign: "-1px", opacity: 0.75 }}
                      aria-hidden="true"
                    />
                  )}
                  {item.time}
                </span>
              </div>

              {item.source === "local" && (
                <button
                  type="button"
                  className="upcoming-remove"
                  onClick={() => handleDeleteLocal(item.id)}
                  aria-label={`Remove "${item.title}"`}
                >
                  <X size={12} strokeWidth={2.2} />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </WidgetShape>
  );
}

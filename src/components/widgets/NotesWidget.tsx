import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Trash2 } from "lucide-react";
import type { WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

const NOTES_STORAGE_KEY = "auralis:quick-notes";
const DEFAULT_NOTE = "• Finish polishing desktop widgets\n• Try out the new shape presets";

function loadNote(): string {
  try {
    const saved = window.localStorage.getItem(NOTES_STORAGE_KEY);
    return saved !== null ? saved : DEFAULT_NOTE;
  } catch {
    return DEFAULT_NOTE;
  }
}

export interface NotesWidgetProps {
  shape?: WidgetShapeId;
}

export function NotesWidget({ shape = "scalloped" }: NotesWidgetProps) {
  const [text, setText] = useState<string>(() => loadNote());
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(NOTES_STORAGE_KEY, text);
        setSavedFlag(true);
      } catch {
        // Ignore storage quota errors.
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!savedFlag) return;
    const hide = window.setTimeout(() => setSavedFlag(false), 1200);
    return () => window.clearTimeout(hide);
  }, [savedFlag]);

  // Receive quick notes pushed from Auralis Link Android app.
  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void listen<string>("phone-link-note", (event) => {
      if (!active || typeof event.payload !== "string") return;
      const incoming = event.payload.trim();
      if (!incoming) return;
      setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n• ${incoming}` : `• ${incoming}`));
    })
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

  const handleClear = () => {
    setText("");
  };

  const charCount = text.length;

  return (
    <WidgetShape
      shape={shape}
      organicVariant="leaf"
      className="notes-widget"
      contentClassName="notes-widget-content"
      ariaLabel="Quick notes"
    >
      <div className="widget-header">
        <h2 className="widget-title">Notes</h2>
        <div className="notes-header-actions">
          <span className="notes-meta">
            {savedFlag ? "Saved" : `${charCount}`}
          </span>
          {charCount > 0 && (
            <button
              type="button"
              className="widget-link-btn notes-clear-btn"
              onClick={handleClear}
              title="Clear note"
              aria-label="Clear note"
            >
              <Trash2 size={11.5} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>

      <textarea
        className="notes-textarea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Jot down a quick thought…"
        spellCheck={false}
        aria-label="Quick note text"
      />
    </WidgetShape>
  );
}

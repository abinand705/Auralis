import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Code2,
  Folder,
  Globe,
  Link2,
  PlaySquare,
  Plus,
  Terminal,
  X,
} from "lucide-react";
import type { WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

interface QuickLinkItem {
  id: string;
  label: string;
  target: string;
  accent: string;
}

const QUICK_LINKS_STORAGE_KEY = "auralis:quick-links";

const DEFAULT_LINKS: QuickLinkItem[] = [
  { id: "github", label: "GitHub", target: "https://github.com", accent: "#6e7681" },
  { id: "youtube", label: "YouTube", target: "https://www.youtube.com", accent: "#e5484d" },
  { id: "vscode", label: "VS Code", target: "code", accent: "#2f7ec4" },
  { id: "terminal", label: "Terminal", target: "wt.exe", accent: "#3c9b5d" },
  { id: "files", label: "Files", target: "explorer.exe", accent: "#c97a16" },
  { id: "web", label: "Google", target: "https://google.com", accent: "#795bc4" },
];

const ACCENT_PALETTE = ["#3c9b5d", "#2f7ec4", "#795bc4", "#c97a16", "#e5484d", "#52a39e"];

function loadLinks(): QuickLinkItem[] {
  try {
    const raw = window.localStorage.getItem(QUICK_LINKS_STORAGE_KEY);
    if (!raw) return DEFAULT_LINKS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (item): item is QuickLinkItem =>
          item &&
          typeof item.id === "string" &&
          typeof item.label === "string" &&
          typeof item.target === "string"
      );
      if (valid.length > 0) return valid;
    }
  } catch {
    // Ignore storage read errors.
  }
  return DEFAULT_LINKS;
}

function renderLinkIcon(target: string) {
  const lower = target.toLowerCase();
  if (lower === "code") return <Code2 size={15} strokeWidth={2.1} />;
  if (lower === "wt.exe" || lower === "powershell.exe") {
    return <Terminal size={15} strokeWidth={2.1} />;
  }
  if (lower === "explorer.exe") return <Folder size={15} strokeWidth={2.1} />;
  if (lower.includes("youtube.com")) return <PlaySquare size={15} strokeWidth={2.1} />;
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    return <Globe size={15} strokeWidth={2.1} />;
  }
  return <Link2 size={15} strokeWidth={2.1} />;
}

function normalizeTarget(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    ["code", "wt.exe", "explorer.exe", "powershell.exe", "notepad.exe"].includes(trimmed)
  ) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export interface QuickLinksWidgetProps {
  shape?: WidgetShapeId;
}

export function QuickLinksWidget({ shape = "scalloped" }: QuickLinksWidgetProps) {
  const [links, setLinks] = useState<QuickLinkItem[]>(() => loadLinks());
  const [isAdding, setIsAdding] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const [targetDraft, setTargetDraft] = useState("");

  useEffect(() => {
    try {
      window.localStorage.setItem(QUICK_LINKS_STORAGE_KEY, JSON.stringify(links));
    } catch {
      // Ignore storage write errors.
    }
  }, [links]);

  const handleOpen = (target: string) => {
    void invoke("launch_app", { target }).catch(() => {
      if (target.startsWith("http://") || target.startsWith("https://")) {
        window.open(target, "_blank", "noopener,noreferrer");
      }
    });
  };

  const handleAdd = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const label = labelDraft.trim();
    const target = normalizeTarget(targetDraft);
    if (!label || !target) return;

    const next: QuickLinkItem = {
      id: `link-${Date.now()}`,
      label,
      target,
      accent: ACCENT_PALETTE[links.length % ACCENT_PALETTE.length],
    };
    setLinks((prev) => [...prev, next].slice(0, 8));
    setLabelDraft("");
    setTargetDraft("");
    setIsAdding(false);
  };

  const handleRemove = (id: string) => {
    setLinks((prev) => prev.filter((l) => l.id !== id));
  };

  return (
    <WidgetShape
      shape={shape}
      organicVariant="clover"
      className="quicklinks-widget"
      contentClassName="quicklinks-widget-content"
      ariaLabel="Quick links launcher"
    >
      <div className="widget-header">
        <h2 className="widget-title">Quick Links</h2>
        <button
          type="button"
          className="widget-link-btn"
          onClick={() => setIsAdding((prev) => !prev)}
          aria-expanded={isAdding}
        >
          {isAdding ? (
            "Done"
          ) : (
            <>
              <Plus size={12} strokeWidth={2.4} aria-hidden="true" />
              Add
            </>
          )}
        </button>
      </div>

      {isAdding ? (
        <form className="quicklinks-form" onSubmit={handleAdd}>
          <input
            type="text"
            className="upcoming-input"
            placeholder="Label (e.g. Figma)"
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            autoFocus
            aria-label="Quick link label"
          />
          <div className="upcoming-form-row">
            <input
              type="text"
              className="upcoming-input upcoming-input--time"
              placeholder="URL or app (code, wt.exe)"
              value={targetDraft}
              onChange={(e) => setTargetDraft(e.target.value)}
              aria-label="Quick link URL or app"
            />
            <button type="submit" className="upcoming-submit-btn">
              Add
            </button>
          </div>
        </form>
      ) : (
        <div className="quicklinks-grid" role="list">
          {links.map((item) => (
            <div key={item.id} className="quicklink-chip-wrap" role="listitem">
              <button
                type="button"
                className="quicklink-chip"
                onClick={() => handleOpen(item.target)}
                title={`${item.label} — ${item.target}`}
              >
                <span
                  className="quicklink-icon"
                  style={{ color: item.accent }}
                  aria-hidden="true"
                >
                  {renderLinkIcon(item.target)}
                </span>
                <span className="quicklink-label">{item.label}</span>
              </button>
              <button
                type="button"
                className="quicklink-remove"
                onClick={() => handleRemove(item.id)}
                aria-label={`Remove ${item.label}`}
              >
                <X size={10} strokeWidth={2.5} />
              </button>
            </div>
          ))}
        </div>
      )}
    </WidgetShape>
  );
}

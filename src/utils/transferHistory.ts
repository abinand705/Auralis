import { emit, listen } from "@tauri-apps/api/event";

export const TRANSFER_HISTORY_KEY = "auralis-transfer-history";
export const TRANSFER_HISTORY_EVENT = "transfer-history-updated";
const MAX_HISTORY_ITEMS = 50;

export interface DesktopTransferHistoryItem {
  id: string;
  fileName: string;
  fileSize: number;
  direction: "sent" | "received";
  status: "completed" | "failed";
  timestamp: string;
  localPath?: string;
}

export function loadTransferHistory(): DesktopTransferHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(TRANSFER_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is DesktopTransferHistoryItem =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.fileName === "string" &&
        typeof item.direction === "string" &&
        typeof item.status === "string"
    );
  } catch {
    return [];
  }
}

export function appendTransferHistory(
  entry: DesktopTransferHistoryItem
): DesktopTransferHistoryItem[] {
  const existing = loadTransferHistory();
  const deduped = existing.filter((item) => item.id !== entry.id);
  const next = [entry, ...deduped].slice(0, MAX_HISTORY_ITEMS);
  try {
    window.localStorage.setItem(TRANSFER_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors.
  }
  void emit(TRANSFER_HISTORY_EVENT, next).catch(() => {});
  return next;
}

export function clearTransferHistory(): void {
  try {
    window.localStorage.removeItem(TRANSFER_HISTORY_KEY);
  } catch {
    // Ignore.
  }
  void emit(TRANSFER_HISTORY_EVENT, [] as DesktopTransferHistoryItem[]).catch(() => {});
}

export function listenTransferHistory(
  callback: (items: DesktopTransferHistoryItem[]) => void
): Promise<() => void> {
  return listen<DesktopTransferHistoryItem[]>(TRANSFER_HISTORY_EVENT, (event) => {
    if (Array.isArray(event.payload)) {
      callback(event.payload);
    }
  });
}

export function formatTransferSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let idx = 0;
  while (size >= 1024 && idx < units.length - 1) {
    size /= 1024;
    idx += 1;
  }
  return `${size.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const date = new Date(ms);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

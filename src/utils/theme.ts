import { useCallback, useEffect, useRef, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  SHELL_EVENTS,
  type ResolvedTheme,
  type ThemeChangePayload,
  type ThemeMode,
} from "../types/shell";

export const THEME_STORAGE_KEY = "auralis-theme-mode";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

function isResolvedTheme(value: unknown): value is ResolvedTheme {
  return value === "light" || value === "dark";
}

export function getStoredThemeMode(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(saved)) return saved;
  } catch {
    // Ignore storage access errors.
  }
  return "system";
}

export function persistThemeMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors.
  }
}

export function getSystemTheme(): ResolvedTheme {
  try {
    return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function resolveTheme(
  mode: ThemeMode,
  systemTheme: ResolvedTheme = getSystemTheme()
): ResolvedTheme {
  return mode === "system" ? systemTheme : mode;
}

export function applyTheme(resolved: ResolvedTheme): void {
  document.documentElement.setAttribute("data-theme", resolved);
}

export function getNextThemeMode(current: ThemeMode): ThemeMode {
  if (current === "system") return "light";
  if (current === "light") return "dark";
  return "system";
}

/**
 * Synchronously reads saved mode, resolves OS theme when set to "system",
 * and applies `data-theme` before React paints to avoid any color flash.
 */
export function initThemeBeforePaint(): ThemeChangePayload {
  const mode = getStoredThemeMode();
  const resolved = resolveTheme(mode);
  applyTheme(resolved);
  return { mode, resolved };
}

function broadcastTheme(payload: ThemeChangePayload): void {
  void emit<ThemeChangePayload>(SHELL_EVENTS.THEME_CHANGED, payload).catch(() => {
    // Running outside Tauri (e.g., plain browser preview).
  });
}

export function useTheme() {
  const [mode, setModeState] = useState<ThemeMode>(() => getStoredThemeMode());
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(getStoredThemeMode())
  );

  const modeRef = useRef<ThemeMode>(mode);
  const resolvedRef = useRef<ResolvedTheme>(resolved);

  useEffect(() => {
    modeRef.current = mode;
    resolvedRef.current = resolved;
  }, [mode, resolved]);

  const setMode = useCallback((nextMode: ThemeMode) => {
    const nextResolved = resolveTheme(nextMode);
    modeRef.current = nextMode;
    resolvedRef.current = nextResolved;
    persistThemeMode(nextMode);
    applyTheme(nextResolved);
    setModeState(nextMode);
    setResolved(nextResolved);
    broadcastTheme({ mode: nextMode, resolved: nextResolved });
  }, []);

  const cycleMode = useCallback(() => {
    setMode(getNextThemeMode(modeRef.current));
  }, [setMode]);

  useEffect(() => {
    let isMounted = true;
    const unlistenFns: Array<() => void> = [];

    const handleSystemThemeUpdate = (nextSystem: ResolvedTheme) => {
      if (!isMounted || modeRef.current !== "system") return;
      if (resolvedRef.current === nextSystem) return;
      resolvedRef.current = nextSystem;
      applyTheme(nextSystem);
      setResolved(nextSystem);
      broadcastTheme({ mode: "system", resolved: nextSystem });
    };

    // 1. Live OS listener via matchMedia
    let mediaQuery: MediaQueryList | null = null;
    const handleMediaChange = (event: MediaQueryListEvent) => {
      handleSystemThemeUpdate(event.matches ? "dark" : "light");
    };

    try {
      mediaQuery = window.matchMedia(DARK_QUERY);
      mediaQuery.addEventListener("change", handleMediaChange);
    } catch {
      mediaQuery = null;
    }

    // 2. Tauri native theme detection + live listener + cross-window event sync
    const setupTauriListeners = async () => {
      try {
        const currentWindow = getCurrentWebviewWindow();

        // Confirm OS theme immediately via Tauri if following system default.
        if (modeRef.current === "system") {
          const nativeTheme = await currentWindow.theme();
          if (nativeTheme === "dark" || nativeTheme === "light") {
            handleSystemThemeUpdate(nativeTheme);
          }
        }

        const stopOsTheme = await currentWindow.onThemeChanged((event) => {
          if (event.payload === "dark" || event.payload === "light") {
            handleSystemThemeUpdate(event.payload);
          }
        });
        if (isMounted) unlistenFns.push(stopOsTheme);
        else stopOsTheme();
      } catch {
        // Running outside Tauri or OS theme API unavailable.
      }

      try {
        const stopBroadcast = await listen<ThemeChangePayload>(
          SHELL_EVENTS.THEME_CHANGED,
          (event) => {
            const payload = event.payload;
            if (!payload || !isThemeMode(payload.mode)) return;

            const nextResolved = isResolvedTheme(payload.resolved)
              ? payload.resolved
              : resolveTheme(payload.mode);

            modeRef.current = payload.mode;
            resolvedRef.current = nextResolved;
            persistThemeMode(payload.mode);
            applyTheme(nextResolved);
            setModeState(payload.mode);
            setResolved(nextResolved);
          }
        );
        if (isMounted) unlistenFns.push(stopBroadcast);
        else stopBroadcast();
      } catch {
        // Running outside Tauri.
      }
    };

    void setupTauriListeners();

    return () => {
      isMounted = false;
      if (mediaQuery) {
        mediaQuery.removeEventListener("change", handleMediaChange);
      }
      unlistenFns.forEach((fn) => fn());
    };
  }, []);

  return {
    mode,
    resolved,
    setMode,
    cycleMode,
  };
}

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { SettingsWindow } from "./components/SettingsWindow";
import { TopBar } from "./components/TopBar";
import { WidgetsLayer } from "./components/WidgetsLayer";
import { type WorkspaceTab } from "./types/shell";
import { applyAppearanceSettings, useSettings } from "./utils/settings";
import { useTheme } from "./utils/theme";
import {
  appendTransferHistory,
  type DesktopTransferHistoryItem,
} from "./utils/transferHistory";

function getWindowLabel(): string {
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    // Fallback for plain browser preview (`npm run dev`).
    return "main";
  }
}

export function App() {
  const [windowLabel] = useState<string>(() => getWindowLabel());
  const { mode: themeMode, resolved: resolvedTheme, setMode, cycleMode } = useTheme();
  const { settings, updateSettings, resetSettings } = useSettings();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("home");

  // Keep glass opacity, blur intensity, and accent swatch synced whenever theme or settings change.
  useEffect(() => {
    applyAppearanceSettings(settings, resolvedTheme);
  }, [settings, resolvedTheme]);

  // Keep Rust fullscreen auto-hide flag synced from the main window.
  useEffect(() => {
    if (windowLabel !== "main") return;
    void invoke("set_hide_in_fullscreen", {
      enabled: settings.hideInFullscreen,
    }).catch(() => {
      // Running outside Tauri.
    });
  }, [windowLabel, settings.hideInFullscreen]);

  // Keep global Ctrl+Shift+U hotkey synced from the main window.
  useEffect(() => {
    if (windowLabel !== "main") return;
    void invoke("set_dropzone_hotkey_enabled", {
      enabled: settings.dropToPhoneEnabled && settings.dropZoneHotkeyEnabled,
    }).catch((err) => {
      console.warn("[Auralis Hotkey]", err);
    });
  }, [windowLabel, settings.dropToPhoneEnabled, settings.dropZoneHotkeyEnabled]);

  // Keep Auralis Link auto-open URLs preference synced from the main window.
  useEffect(() => {
    if (windowLabel !== "main") return;
    void invoke("set_link_auto_open_urls", {
      enabled: settings.autoOpenPhoneUrls,
    }).catch(() => {
      // Running outside Tauri.
    });
  }, [windowLabel, settings.autoOpenPhoneUrls]);

  // Keep custom receive folder synced to Rust Link server.
  useEffect(() => {
    if (windowLabel !== "main") return;
    void invoke("set_receive_dir", {
      path: settings.receiveDir ?? "",
    }).catch(() => {
      // Running outside Tauri.
    });
  }, [windowLabel, settings.receiveDir]);

  // Keep widgets window hidden unless explicitly enabled with at least one widget active.
  useEffect(() => {
    if (windowLabel !== "main") return;
    const anyVisible =
      settings.widgetsEnabled &&
      Object.values(settings.widgetsVisible).some(Boolean);
    void invoke("set_widgets_window_visible", {
      visible: anyVisible,
    }).catch(() => {
      // Running outside Tauri.
    });
  }, [windowLabel, settings.widgetsEnabled, settings.widgetsVisible]);

  // Persist LAN file transfer history even when Settings window is closed.
  useEffect(() => {
    if (windowLabel !== "main") return;
    let active = true;
    let unlisten: (() => void) | undefined;

    void listen<DesktopTransferHistoryItem>("phone-link-history-event", (event) => {
      if (!active || !event.payload) return;
      appendTransferHistory(event.payload);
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
  }, [windowLabel]);

  const handleSearch = (query: string) => {
    // Ready to wire up to Tauri backend commands (apps, files, web search).
    console.info("[Auralis Search]", query);
  };

  if (windowLabel === "settings") {
    return (
      <SettingsWindow
        settings={settings}
        onUpdateSettings={updateSettings}
        onResetSettings={resetSettings}
        themeMode={themeMode}
        onSetThemeMode={setMode}
      />
    );
  }

  if (windowLabel === "widgets") {
    return (
      <main className="auralis-shell" style={{ background: "transparent" }}>
        <WidgetsLayer
          settings={settings}
          onUpdateSettings={updateSettings}
          resolvedTheme={resolvedTheme}
        />
      </main>
    );
  }

  return (
    <main className="auralis-shell" style={{ background: "transparent" }}>
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onSearch={handleSearch}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        onToggleTheme={cycleMode}
        autoHide={settings.topBarAutoHide}
        hideDelayMs={settings.topBarHideDelay * 1000}
        notchFormat={settings.notchFormat}
        dropToPhoneEnabled={settings.dropToPhoneEnabled}
        preferredPhoneIp={settings.pairedPhone?.ip || settings.preferredPhoneIp}
        pairedPhone={settings.pairedPhone}
        music={settings.music}
      />
    </main>
  );
}

export default App;

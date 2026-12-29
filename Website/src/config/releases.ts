/**
 * Single source of truth for Auralis & Auralis Link release metadata.
 * Replace the placeholder URLs below with real GitHub Release or hosted
 * installer (.exe / .msi) and APK links when publishing a build.
 */

export interface ReleaseAsset {
  name: string;
  version: string;
  label: string;
  size: string;
  fileName: string;
  url: string;
  sha256: string;
  isPlaceholder: boolean;
}

export const SITE_META = {
  brand: "Auralis",
  author: "Abinand",
  githubUrl: "https://github.com/abinand705",
  githubLabel: "github.com/abinand705",
};

export const RELEASES: {
  windows: ReleaseAsset;
  windowsMsi: ReleaseAsset;
  android: ReleaseAsset;
} = {
  windows: {
    name: "Auralis for Windows",
    version: "v1.0.0",
    label: "v1.0.0 • Installer (.exe)",
    size: "~15 MB",
    fileName: "Auralis_1.0.0_x64-setup.exe",
    url: "https://github.com/abinand705/Auralis/releases/download/v1.0.0/Auralis_1.0.0_x64-setup.exe",
    sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 (placeholder)",
    isPlaceholder: false,
  },
  windowsMsi: {
    name: "Auralis for Windows (MSI)",
    version: "v1.0.0",
    label: "v1.0.0 • MSI Package",
    size: "~15 MB",
    fileName: "Auralis_1.0.0_x64_en-US.msi",
    url: "#download-windows-msi",
    sha256: "placeholder-sha256-msi-checksum",
    isPlaceholder: true,
  },
  android: {
    name: "Auralis Link for Android",
    version: "v1.0.0",
    label: "v1.0.0 (APK)",
    size: "~20 MB",
    fileName: "app-release.apk",
    url: "https://github.com/abinand705/Auralis/releases/download/v1.0.0/app-release.apk",
    sha256: "placeholder-sha256-apk-checksum",
    isPlaceholder: false,
  },
};

export const RELEASE_NOTES = [
  {
    version: "v1.0.0 — Release",
    date: "Dec 2026",
    highlights: [
      "Hover-activated Top Bar notch with centered date/time pill, auto-hide, charging arc, and live Wi-Fi/Bluetooth marquee alerts.",
      "Customizable desktop widgets with 6 selectable shapes, size presets, glass opacity, and dynamic click-through.",
      "Unified local app & file search with Google fallback.",
      "Notch Drop Zone supporting encrypted QR pairing, custom save folder, URLs, clipboard text, and Ctrl + Shift + U hotkey.",
      "Single-instance protection, Windows startup toggle, Light/Dark/System theme sync, and Google Calendar .ics feed support.",
    ],
  },
];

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
    version: "v0.1.0",
    label: "v0.1.0 • Coming Soon",
    size: "~15 MB",
    fileName: "Auralis_0.1.0_x64-setup.exe",
    url: "#download-windows",
    sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 (placeholder)",
    isPlaceholder: true,
  },
  windowsMsi: {
    name: "Auralis for Windows (MSI)",
    version: "v0.1.0",
    label: "v0.1.0 • MSI Package",
    size: "~15 MB",
    fileName: "Auralis_0.1.0_x64_en-US.msi",
    url: "#download-windows-msi",
    sha256: "placeholder-sha256-msi-checksum",
    isPlaceholder: true,
  },
  android: {
    name: "Auralis Link for Android",
    version: "v0.1.0",
    label: "v0.1.0 (APK)",
    size: "~20 MB",
    fileName: "auralis-link.apk",
    url: "#download-android-apk",
    sha256: "placeholder-sha256-apk-checksum",
    isPlaceholder: true,
  },
};

export const RELEASE_NOTES = [
  {
    version: "v0.1.0 — Early Access",
    date: "Dec 2026",
    highlights: [
      "Hover-activated Top Bar notch with centered date/time pill and auto-hide.",
      "Five organic scalloped desktop widgets (Clock, Weather, Media, Upcoming, System) with dynamic click-through.",
      "Unified local app & file search with Google fallback.",
      "Notch Drop Zone supporting LocalSend v2, instant QR fallback, URLs, clipboard text, and Ctrl + Shift + U hotkey.",
      "Single-instance protection, Light/Dark/System theme sync, and Google Calendar .ics feed support.",
    ],
  },
];

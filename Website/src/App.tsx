import { useState } from "react";
import {
  ArrowDownToLine,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  LayoutGrid,
  Monitor,
  PanelTop,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { HeroMockup } from "./components/HeroMockup";
import { Modal, type ModalInfo } from "./components/Modal";
import { Navbar } from "./components/Navbar";
import { RELEASE_NOTES, RELEASES, SITE_META } from "./config/releases";

const FEATURES = [
  {
    icon: PanelTop,
    title: "Hover Top Notch",
    description:
      "Centered date/time pill that auto-hides and expands into your control hub on hover.",
  },
  {
    icon: LayoutGrid,
    title: "Scalloped Desktop Widgets",
    description:
      "Locally saved, resizable widgets (Clock, Weather, Media, Upcoming, System) that stay pinned above desktop layers without blocking icons.",
  },
  {
    icon: Search,
    title: "Unified Local + Web Search",
    description:
      "Instant search for installed apps and local files with Google fallback.",
  },
  {
    icon: Send,
    title: "Notch Drop Zone",
    description:
      "Drag files straight onto the top notch to send them to your phone over local Wi-Fi—zero cloud required.",
  },
  {
    icon: Smartphone,
    title: "Auralis Link (Companion App)",
    description:
      "One-time QR pairing for two-way file transfers, completion confirmations, and clipboard sharing.",
  },
  {
    icon: ShieldCheck,
    title: "Private & Lightweight",
    description:
      "Built on Tauri v2 + Rust for low RAM usage, silent startup, single-instance locking, and local-only data.",
  },
];

const DESKTOP_SPECS = [
  { label: "Platform", value: "Windows 10 / 11 (64-bit)" },
  { label: "Architecture", value: "Tauri v2, Rust, React, TypeScript" },
  { label: "Current Version", value: `${RELEASES.windows.version} (Early Access)` },
  { label: "Approx. Size", value: RELEASES.windows.size },
  { label: "License", value: "Free / Personal Build" },
  { label: "Requirements", value: "WebView2 Runtime (built into Windows 11)" },
];

const ANDROID_SPECS = [
  { label: "Platform", value: "Android 10+" },
  {
    label: "Transfer Protocol",
    value: "Local Wi-Fi (HTTP / WebSocket + LocalSend v2 fallback)",
  },
  { label: "Current Version", value: RELEASES.android.label },
  { label: "Approx. Size", value: RELEASES.android.size },
  {
    label: "Privacy",
    value: "Zero cloud servers, zero accounts, LAN-only pairing",
  },
];

export function App() {
  const [modal, setModal] = useState<ModalInfo | null>(null);

  const openWindowsDownload = () => {
    if (!RELEASES.windows.isPlaceholder) {
      window.open(RELEASES.windows.url, "_blank", "noopener,noreferrer");
      return;
    }
    setModal({
      badge: "Placeholder Link",
      title: "Auralis for Windows (.exe / .msi)",
      subtitle: `${RELEASES.windows.fileName} • ${RELEASES.windows.size}`,
      body: "Placeholder download link — replace with your GitHub Release or hosted .exe URL in src/config/releases.ts.",
      codeBlock: "src/config/releases.ts → RELEASES.windows.url",
    });
  };

  const openAndroidDownload = () => {
    if (!RELEASES.android.isPlaceholder) {
      window.open(RELEASES.android.url, "_blank", "noopener,noreferrer");
      return;
    }
    setModal({
      badge: "Placeholder APK Link",
      title: "Auralis Link for Android",
      subtitle: `${RELEASES.android.fileName} • ${RELEASES.android.size}`,
      body: "Placeholder APK link — replace with your hosted .apk file URL in src/config/releases.ts.",
      codeBlock: "src/config/releases.ts → RELEASES.android.url",
    });
  };

  const openChecksumModal = () => {
    setModal({
      badge: "Integrity Check",
      title: "SHA-256 Checksum (Placeholder)",
      subtitle: RELEASES.windows.fileName,
      body: "Verify the downloaded installer hash against your official GitHub Release checksum before publishing.",
      codeBlock: RELEASES.windows.sha256,
    });
  };

  const openReleaseNotesModal = () => {
    const latest = RELEASE_NOTES[0];
    setModal({
      badge: latest.date,
      title: latest.version,
      body: "Summary of what is included in the initial Early Access release of Auralis:",
      listItems: latest.highlights,
    });
  };

  return (
    <div className="min-h-screen">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        {/* Hero Section */}
        <section className="pt-16 pb-16 text-center sm:pt-24 sm:pb-24">
          <div className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1 text-[12px] font-medium text-[#9AA8A1] backdrop-blur-md">
            <Sparkles size={13} className="text-[#7AD896]" aria-hidden="true" />
            <span>Tauri v2 + Rust &bull; {RELEASES.windows.version} Early Access</span>
          </div>

          <h1 className="animate-fade-up animate-delay-1 mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-[-0.035em] text-[#EDF2F0] sm:text-6xl sm:leading-[1.06]">
            A calmer, smarter shell for{" "}
            <span className="text-[#7AD896]">Windows.</span>
          </h1>

          <p className="animate-fade-up animate-delay-2 mx-auto mt-5 max-w-2xl text-[15.5px] leading-relaxed text-[#9AA8A1] sm:text-[17.5px]">
            Replace clutter with a hover-activated top notch, scalloped desktop
            widgets, unified local search, and instant LAN file drops to your
            phone.
          </p>

          <div className="animate-fade-up animate-delay-3 mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={openWindowsDownload}
              className="inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-[#7AD896] px-7 text-[14.5px] font-semibold text-[#0A1B10] shadow-[0_8px_28px_rgba(122,216,150,0.22)] transition-all hover:bg-[#8FE0A7] hover:shadow-[0_10px_34px_rgba(122,216,150,0.32)] active:scale-[0.98] sm:w-auto"
            >
              <Download size={17} strokeWidth={2.3} />
              <span>Download for Windows</span>
              <span className="rounded-full bg-[#0A1B10]/12 px-2 py-0.5 text-[11px] font-semibold">
                {RELEASES.windows.version}
              </span>
            </button>

            <a
              href="#mobile-app"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-white/14 bg-white/[0.04] px-6 text-[14.5px] font-medium text-[#EDF2F0] backdrop-blur-xl transition-all hover:border-[#7AD896]/40 hover:bg-white/[0.08] active:scale-[0.98] sm:w-auto"
            >
              <Smartphone size={16} strokeWidth={2} />
              Get Android App (APK)
            </a>
          </div>

          <p className="mt-3 text-[12px] text-[#9AA8A1]/80">
            {RELEASES.windows.label} &bull; Windows 10 / 11 (x64)
          </p>

          <HeroMockup />
        </section>

        {/* Features Grid */}
        <section id="features" className="scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[12px] font-semibold tracking-wider text-[#7AD896] uppercase">
              Core Capabilities
            </span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[#EDF2F0] sm:text-4xl">
              Thoughtful tools, out of your way
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#9AA8A1]">
              Every surface stays transparent, fast, and strictly local to your desk.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <article
                key={title}
                className="glass-card glass-card-interactive flex flex-col gap-3.5 rounded-[22px] p-6"
              >
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#7AD896]/20 bg-[#7AD896]/12 text-[#7AD896]">
                  <Icon size={20} strokeWidth={1.9} />
                </div>
                <h3 className="text-[16.5px] font-semibold tracking-tight text-[#EDF2F0]">
                  {title}
                </h3>
                <p className="text-[13.5px] leading-relaxed text-[#9AA8A1]">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Software Details & Specs */}
        <section id="specs" className="scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[12px] font-semibold tracking-wider text-[#7AD896] uppercase">
              Specifications
            </span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[#EDF2F0] sm:text-4xl">
              Built light from the ground up
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Desktop Specs Card */}
            <div className="glass-card rounded-[24px] p-6 sm:p-7">
              <div className="mb-5 flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.05] text-[#7AD896]">
                  <Monitor size={19} strokeWidth={1.9} />
                </span>
                <div>
                  <h3 className="text-[17px] font-semibold text-[#EDF2F0]">
                    Desktop App (Auralis)
                  </h3>
                  <p className="text-[12.5px] text-[#9AA8A1]">
                    Native Windows shell overlay
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-white/[0.08]">
                {DESKTOP_SPECS.map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <dt className="text-[13px] font-medium text-[#9AA8A1]">
                      {row.label}
                    </dt>
                    <dd className="text-[13.5px] font-medium text-[#EDF2F0] sm:text-right">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Companion Specs Card */}
            <div className="glass-card rounded-[24px] p-6 sm:p-7">
              <div className="mb-5 flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.05] text-[#7AD896]">
                  <Cpu size={19} strokeWidth={1.9} />
                </span>
                <div>
                  <h3 className="text-[17px] font-semibold text-[#EDF2F0]">
                    Companion App (Auralis Link)
                  </h3>
                  <p className="text-[12.5px] text-[#9AA8A1]">
                    Zero-cloud mobile pairing
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-white/[0.08]">
                {ANDROID_SPECS.map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <dt className="text-[13px] font-medium text-[#9AA8A1]">
                      {row.label}
                    </dt>
                    <dd className="text-[13.5px] font-medium text-[#EDF2F0] sm:text-right">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* Download Hub */}
        <section id="download" className="scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[12px] font-semibold tracking-wider text-[#7AD896] uppercase">
              Download Hub
            </span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[#EDF2F0] sm:text-4xl">
              Get Auralis on your desk &amp; phone
            </h2>
            <p className="mt-3 text-[15px] text-[#9AA8A1]">
              Placeholder installer links are wired to{" "}
              <code className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[12.5px] text-[#EDF2F0]">
                src/config/releases.ts
              </code>{" "}
              for one-edit publishing.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Card 1: Windows */}
            <article className="glass-card flex flex-col justify-between rounded-[26px] p-7">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.05] text-[#7AD896]">
                    <Monitor size={22} strokeWidth={1.85} />
                  </span>
                  <span className="rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-[11.5px] font-semibold text-[#9AA8A1]">
                    {RELEASES.windows.version} &bull; {RELEASES.windows.size}
                  </span>
                </div>

                <h3 className="mt-5 text-[22px] font-semibold tracking-tight text-[#EDF2F0]">
                  Auralis for Windows
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#9AA8A1]">
                  Installer (<code className="text-[#EDF2F0]/90">.exe</code> /{" "}
                  <code className="text-[#EDF2F0]/90">.msi</code>) for Windows
                  10/11 (x64). Includes the hover notch, organic widgets, unified
                  search, and Drop Zone.
                </p>
              </div>

              <div className="mt-7">
                <button
                  type="button"
                  onClick={openWindowsDownload}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#7AD896] px-6 text-[14.5px] font-semibold text-[#0A1B10] transition-all hover:bg-[#8FE0A7] active:scale-[0.98]"
                >
                  <ArrowDownToLine size={17} strokeWidth={2.2} />
                  Install for Windows (.exe)
                </button>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] text-[#9AA8A1]">
                  <button
                    type="button"
                    onClick={openChecksumModal}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-[#EDF2F0]"
                  >
                    <FileCode2 size={13} />
                    SHA-256 Checksum
                  </button>
                  <button
                    type="button"
                    onClick={openReleaseNotesModal}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-[#EDF2F0]"
                  >
                    <ExternalLink size={13} />
                    Release Notes
                  </button>
                </div>
              </div>
            </article>

            {/* Card 2: Android Companion App */}
            <article
              id="mobile-app"
              className="glass-card scroll-mt-24 flex flex-col justify-between rounded-[26px] border-[#7AD896]/35 p-7 shadow-[0_18px_50px_rgba(0,0,0,0.42),0_0_0_1px_rgba(122,216,150,0.14)]"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7AD896]/30 bg-[#7AD896]/15 text-[#7AD896]">
                    <Smartphone size={22} strokeWidth={1.85} />
                  </span>
                  <span className="rounded-full border border-[#7AD896]/30 bg-[#7AD896]/12 px-3 py-1 text-[11.5px] font-semibold text-[#7AD896]">
                    Android 10+ &bull; {RELEASES.android.version}
                  </span>
                </div>

                <h3 className="mt-5 text-[22px] font-semibold tracking-tight text-[#EDF2F0]">
                  Auralis Link for Android
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#9AA8A1]">
                  Direct APK download for fast LAN pairing, two-way file
                  transfers, clipboard sharing, and instant completion alerts.
                </p>

                <button
                  type="button"
                  onClick={openAndroidDownload}
                  className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#7AD896]/45 bg-[#7AD896]/15 px-6 text-[14.5px] font-semibold text-[#EDF2F0] transition-all hover:bg-[#7AD896] hover:text-[#0A1B10] active:scale-[0.98]"
                >
                  <Download size={17} strokeWidth={2.2} />
                  Download APK
                </button>
              </div>

              {/* 3-step install guide */}
              <ol className="mt-6 space-y-2.5 rounded-2xl border border-white/[0.08] bg-black/25 p-4 text-[12.5px] leading-relaxed text-[#9AA8A1]">
                {[
                  <>
                    Download{" "}
                    <code className="text-[#EDF2F0]/90">
                      {RELEASES.android.fileName}
                    </code>{" "}
                    on your phone.
                  </>,
                  <>
                    Open the file and allow{" "}
                    <em className="text-[#EDF2F0]/90 not-italic font-medium">
                      Install from this source
                    </em>{" "}
                    if prompted.
                  </>,
                  <>
                    Open{" "}
                    <strong className="font-semibold text-[#EDF2F0]/95">
                      Auralis Settings &rarr; Phone Drop Zone
                    </strong>{" "}
                    on your PC and scan the pairing QR code.
                  </>,
                ].map((step, index) => (
                  <li key={index} className="flex items-start gap-2.5">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7AD896]/18 text-[11px] font-bold text-[#7AD896]">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </article>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-white/[0.08] px-4 py-10 text-center sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4">
          <p className="text-[13.5px] text-[#9AA8A1]">
            {SITE_META.brand} &mdash; Built by {SITE_META.author}{" "}
            <a
              href={SITE_META.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#EDF2F0] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#7AD896] hover:decoration-[#7AD896]/60"
            >
              ({SITE_META.githubLabel})
            </a>
          </p>
          <nav
            className="flex items-center gap-6 text-[13px] text-[#9AA8A1]"
            aria-label="Footer navigation"
          >
            <a href="#features" className="transition-colors hover:text-[#EDF2F0]">
              Features
            </a>
            <a href="#specs" className="transition-colors hover:text-[#EDF2F0]">
              Specs
            </a>
            <a href="#download" className="transition-colors hover:text-[#EDF2F0]">
              Download
            </a>
          </nav>
        </div>
      </footer>

      <Modal info={modal} onClose={() => setModal(null)} />
    </div>
  );
}

export default App;

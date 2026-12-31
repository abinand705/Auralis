import { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  Camera,
  Download,
  ExternalLink,
  FileCode2,
  History,
  Monitor,
  Presentation,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { DocsSection } from "./components/DocsSection";
import { FeatureShowcases } from "./components/FeatureShowcases";
import { HeroEcosystemPreview } from "./components/HeroEcosystemPreview";
import { HowItWorks } from "./components/HowItWorks";
import { Modal, type ModalInfo } from "./components/Modal";
import { Navbar } from "./components/Navbar";
import { RELEASE_NOTES, RELEASES, SITE_META } from "./config/releases";

const BENTO_WINS = [
  {
    icon: ShieldCheck,
    title: "Zero Cloud / Local-First",
    tag: "LAN • Port 53318",
    description: "Files, notes, and clipboard stay strictly on your private Wi-Fi.",
  },
  {
    icon: Share2,
    title: "Multi-File Queue & Share Sheet",
    tag: "Android SEND",
    description: "Queue multiple files or share straight from Gallery and any app.",
  },
  {
    icon: History,
    title: "Transfer History on Both Devices",
    tag: "Local logs",
    description: "See every sent and received file with size, time, and quick open.",
  },
  {
    icon: Camera,
    title: "Camera → PC Instant Capture",
    tag: "One-tap upload",
    description: "Snap a photo or document straight into your Windows receive folder.",
  },
  {
    icon: Presentation,
    title: "Presentation Slide Remote",
    tag: "← Prev / Next →",
    description: "Control PowerPoint, Google Slides, or video seeking + mini trackpad.",
  },
  {
    icon: RefreshCw,
    title: "Signed Auto-Updates",
    tag: "GitHub Releases",
    description: "Tauri v2 Updater delivers verified signed updates seamlessly.",
  },
];

function getInitialTheme(): "dark" | "light" {
  try {
    const saved = window.localStorage.getItem("auralis-site-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Ignore storage read errors.
  }
  return "light";
}

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => getInitialTheme());
  const [modal, setModal] = useState<ModalInfo | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("auralis-site-theme", theme);
    } catch {
      // Ignore storage write errors.
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#0B0F0D" : "#F8FAF9");
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const openChecksumModal = () => {
    setModal({
      badge: "Integrity Check",
      title: "SHA-256 Checksum",
      subtitle: RELEASES.windows.fileName,
      body: "Verify the downloaded installer hash against your official GitHub Release checksum.",
      codeBlock: RELEASES.windows.sha256,
    });
  };

  const openReleaseNotesModal = () => {
    const latest = RELEASE_NOTES[0];
    setModal({
      badge: latest.date,
      title: latest.version,
      body: "Summary of what is included in the latest Auralis release:",
      listItems: latest.highlights,
    });
  };

  return (
    <div className="relative min-h-screen overflow-x-clip">
      {/* Drifting Pastel Aurora Background Blobs */}
      <div className="aurora-layer" aria-hidden="true">
        <span className="aurora-blob aurora-blob-mint" />
        <span className="aurora-blob aurora-blob-violet" />
        <span className="aurora-blob aurora-blob-coral" />
      </div>

      <div className="relative z-10">
        <Navbar theme={theme} onToggleTheme={toggleTheme} />

      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        {/* Hero Section */}
        <section className="pt-14 pb-16 text-center sm:pt-22 sm:pb-22">
          <div className="animate-fade-up mono-tag inline-flex items-center gap-2 rounded-full border border-[var(--violet-border)] bg-[var(--violet-soft)] px-3.5 py-1 text-[11.5px] font-semibold text-[var(--violet)] backdrop-blur-md">
            <Sparkles size={13} aria-hidden="true" />
            <span>Tauri v2 + Flutter &bull; {RELEASES.windows.version}</span>
          </div>

          <h1 className="animate-fade-up animate-delay-1 mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-[-0.035em] text-[var(--text-primary)] sm:text-6xl sm:leading-[1.06]">
            Your phone and PC,{" "}
            <span className="gradient-headline">seamlessly linked.</span>
          </h1>

          <p className="animate-fade-up animate-delay-2 mx-auto mt-5 max-w-2xl text-[15.5px] leading-relaxed text-[var(--text-muted)] sm:text-[17.5px]">
            A lightweight Windows notch, customizable desktop widgets, and instant
            local-network transfers — zero cloud required.
          </p>

          <div className="animate-fade-up animate-delay-3 mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={RELEASES.windows.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary-glow inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full px-7 text-[14.5px] font-semibold sm:w-auto"
            >
              <Download size={17} strokeWidth={2.3} />
              <span>Download for Windows</span>
              <span className="mono-tag rounded-full bg-[#0A1B10]/12 px-2 py-0.5 text-[11px] font-semibold">
                .exe
              </span>
            </a>

            <a
              href={RELEASES.android.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[var(--glass-border-strong)] bg-[var(--subtle-fill)] px-6 text-[14.5px] font-medium text-[var(--text-primary)] backdrop-blur-xl transition-all hover:border-[var(--accent-border)] hover:bg-[var(--subtle-fill-strong)] active:scale-[0.98] sm:w-auto"
            >
              <Smartphone size={16} strokeWidth={2} />
              Download Android APK
            </a>
          </div>

          <HeroEcosystemPreview />
        </section>

        {/* 5 Interactive Animated Feature Showcases */}
        <FeatureShowcases />

        {/* How It Works Animated Timeline */}
        <HowItWorks />

        {/* Bento Feature Grid (Quick Glance) */}
        <section className="py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="mono-tag text-[11.5px] font-semibold tracking-wider text-[var(--accent)] uppercase">
              At a Glance
            </span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
              Everything you need over local Wi-Fi
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BENTO_WINS.map(({ icon: Icon, title, tag, description }) => (
              <article
                key={title}
                className="glass-card glass-card-interactive flex flex-col gap-3 rounded-[24px] p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <Icon size={18} strokeWidth={1.9} />
                  </span>
                  <span className="mono-tag rounded-full border border-[var(--glass-border)] bg-[var(--subtle-fill)] px-2.5 py-0.5 text-[10.5px] font-medium text-[var(--text-muted)]">
                    {tag}
                  </span>
                </div>
                <h3 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {title}
                </h3>
                <p className="text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Download Hub */}
        <section id="download" className="scroll-mt-24 py-14 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="mono-tag text-[11.5px] font-semibold tracking-wider text-[var(--accent)] uppercase">
              Download Hub
            </span>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
              Get Auralis on your desk &amp; phone
            </h2>
            <p className="mt-3 text-[15px] text-[var(--text-muted)]">
              Direct GitHub Release downloads for Windows and Android.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <article className="glass-card flex flex-col justify-between rounded-[24px] p-7">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--subtle-fill)] text-[var(--accent)]">
                    <Monitor size={22} strokeWidth={1.85} />
                  </span>
                  <span className="mono-tag rounded-full border border-[var(--glass-border)] bg-[var(--subtle-fill)] px-3 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
                    {RELEASES.windows.version} &bull; {RELEASES.windows.size}
                  </span>
                </div>

                <h3 className="mt-5 text-[21px] font-semibold tracking-tight text-[var(--text-primary)]">
                  Auralis for Windows
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">
                  Installer (<code className="mono-tag text-[var(--text-primary)]">.exe</code>)
                  for Windows 10/11 (x64) with the top notch, 6 widget shapes,
                  unified search, and local Drop Zone.
                </p>
              </div>

              <div className="mt-7">
                <a
                  href={RELEASES.windows.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary-glow inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[14.5px] font-semibold"
                >
                  <ArrowDownToLine size={17} strokeWidth={2.2} />
                  Install for Windows (.exe)
                </a>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] text-[var(--text-muted)]">
                  <button
                    type="button"
                    onClick={openChecksumModal}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--text-primary)]"
                  >
                    <FileCode2 size={13} />
                    SHA-256 Checksum
                  </button>
                  <button
                    type="button"
                    onClick={openReleaseNotesModal}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--text-primary)]"
                  >
                    <ExternalLink size={13} />
                    Release Notes
                  </button>
                </div>
              </div>
            </article>

            <article
              id="mobile-app"
              className="glass-card scroll-mt-24 flex flex-col justify-between rounded-[24px] border-[var(--accent-border)] p-7"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                    <Smartphone size={22} strokeWidth={1.85} />
                  </span>
                  <span className="mono-tag rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)]">
                    Android 10+ &bull; {RELEASES.android.version}
                  </span>
                </div>

                <h3 className="mt-5 text-[21px] font-semibold tracking-tight text-[var(--text-primary)]">
                  Auralis Link for Android
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">
                  Direct APK download for QR pairing, multi-file LAN transfers,
                  Camera → PC, PC remote controls, and synced checklists.
                </p>

                <a
                  href={RELEASES.android.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-6 text-[14.5px] font-semibold text-[var(--text-primary)] transition-all hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] active:scale-[0.98]"
                >
                  <Download size={17} strokeWidth={2.2} />
                  Download Android APK
                </a>
              </div>

              <ol className="mt-6 space-y-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--subtle-fill)] p-4 text-[12.5px] text-[var(--text-muted)]">
                <li>1. Download <code className="mono-tag text-[var(--text-primary)]">{RELEASES.android.fileName}</code>.</li>
                <li>2. Open it and allow install from this source if prompted.</li>
                <li>3. Scan the QR code in <strong className="text-[var(--text-primary)]">Auralis Settings &rarr; Phone Drop Zone</strong>.</li>
              </ol>
            </article>
          </div>
        </section>

        {/* Docs, Privacy Policy & Terms */}
        <DocsSection />
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[var(--divider)] px-4 py-10 text-center sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4">
          <div className="flex flex-wrap items-center justify-center gap-3 text-[13px] text-[var(--text-muted)]">
            <span className="mono-tag rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              {RELEASES.windows.version}
            </span>
            <a
              href={SITE_META.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--text-primary)] underline decoration-[var(--glass-border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent)]"
            >
              {SITE_META.githubLabel}
            </a>
          </div>
          <nav
            className="flex flex-wrap items-center justify-center gap-6 text-[13px] text-[var(--text-muted)]"
            aria-label="Footer navigation"
          >
            <a href="#features" className="transition-colors hover:text-[var(--text-primary)]">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[var(--text-primary)]">
              How It Works
            </a>
            <a href="#download" className="transition-colors hover:text-[var(--text-primary)]">
              Download
            </a>
            <a href="#docs" className="transition-colors hover:text-[var(--text-primary)]">
              Docs &amp; Legal
            </a>
          </nav>
          <p className="text-[12.5px] text-[var(--text-muted)]">
            &copy; 2026 Auralis by Abinand E S
          </p>
        </div>
      </footer>

      <Modal info={modal} onClose={() => setModal(null)} />
      </div>
    </div>
  );
}

export default App;

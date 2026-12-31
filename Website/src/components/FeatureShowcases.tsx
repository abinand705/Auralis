import { useEffect, useState } from "react";
import {
  Check,
  CloudSun,
  FileVideo,
  Lock,
  Pause,
  Play,
  Smartphone,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { useReveal } from "../hooks/useReveal";

const WIDGET_SHAPES: Array<{ id: string; label: string; radius: string }> = [
  { id: "scalloped", label: "Scalloped", radius: "38% 62% 54% 46% / 48% 42% 58% 52%" },
  { id: "squircle", label: "Squircle", radius: "30px" },
  { id: "pill", label: "Pill", radius: "9999px" },
  { id: "clover", label: "Clover", radius: "42% 42% 42% 42% / 42% 42% 42% 42%" },
  { id: "arch", label: "Arch", radius: "999px 999px 22px 22px" },
  { id: "card", label: "Card", radius: "18px" },
];

const WIDGET_SIZES: Array<{ id: string; label: string; width: string }> = [
  { id: "sm", label: "Small", width: "136px" },
  { id: "md", label: "Medium", width: "176px" },
  { id: "lg", label: "Large", width: "212px" },
];

const TRANSFER_PHASES = [
  { status: "Preparing...", detail: "video_4k.mp4", progress: 8 },
  { status: "42% • 18.4 MB/s • ~12s left", detail: "video_4k.mp4 • Chunked LAN", progress: 42 },
  { status: "84% • 21.2 MB/s • ~3s left", detail: "video_4k.mp4 • Chunked LAN", progress: 84 },
  { status: "Completed ✓", detail: "No 512 MB cap", progress: 100 },
];

export function FeatureShowcases() {
  const { ref, visible } = useReveal<HTMLElement>(0.1);

  // Card 2: QR pairing cycle
  const [paired, setPaired] = useState(false);
  // Card 3: File transfer status cycle
  const [phaseIdx, setPhaseIdx] = useState(1);
  // Card 4: Widget shape + size morph
  const [shapeIdx, setShapeIdx] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(1);
  // Card 5: Interactive PC remote + synced checklist
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [volume, setVolume] = useState(68);
  const [todoDone, setTodoDone] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const qrTimer = window.setInterval(() => {
      setPaired((prev) => !prev);
    }, 3200);

    const transferTimer = window.setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % TRANSFER_PHASES.length);
    }, 2100);

    const shapeTimer = window.setInterval(() => {
      setShapeIdx((prev) => (prev + 1) % WIDGET_SHAPES.length);
    }, 2200);

    const todoTimer = window.setInterval(() => {
      setTodoDone((prev) => !prev);
    }, 3000);

    return () => {
      window.clearInterval(qrTimer);
      window.clearInterval(transferTimer);
      window.clearInterval(shapeTimer);
      window.clearInterval(todoTimer);
    };
  }, []);

  const currentShape = WIDGET_SHAPES[shapeIdx];
  const currentSize = WIDGET_SIZES[sizeIdx];
  const currentPhase = TRANSFER_PHASES[phaseIdx];

  return (
    <section
      id="features"
      ref={ref}
      className="scroll-mt-24 py-16 sm:py-22"
    >
      <div
        className={`reveal mx-auto max-w-2xl text-center ${
          visible ? "is-visible" : ""
        }`}
      >
        <span className="mono-tag text-[11.5px] font-semibold tracking-wider text-[var(--accent)] uppercase">
          Interactive Showcases
        </span>
        <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
          Built to feel alive, without getting in the way
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-muted)]">
          Every feature runs locally over Wi-Fi with GPU-smooth feedback across Windows and Android.
        </p>
      </div>

      <div className="mt-11 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Top-Bar Notch & Live Progress Edge */}
        <article
          className={`glass-card glass-card-interactive reveal group flex flex-col justify-between rounded-[24px] p-6 sm:p-7 ${
            visible ? "is-visible" : ""
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="mono-tag rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                01 &bull; Windows Notch
              </span>
              <span className="text-[11.5px] text-[var(--text-muted)]">Hover to expand</span>
            </div>
            <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              Top-Bar Notch &amp; Live Progress Edge
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
              A mint progress stroke traces all three edges of the notch during transfers, with smooth marquee connectivity alerts.
            </p>
          </div>

          <div className="mt-6 flex h-36 items-center justify-center rounded-[20px] border border-black/10 bg-[#0D1411] p-4 shadow-inner">
            <div className="relative flex h-11 w-[240px] items-center gap-2 overflow-hidden rounded-b-2xl rounded-t-md border border-white/14 bg-[#141B17] px-3.5 transition-all duration-300 ease-out group-hover:h-14 group-hover:w-[290px]">
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 280 52"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="card-notch-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#00D67D" />
                    <stop offset="100%" stopColor="#7C5CFC" />
                  </linearGradient>
                </defs>
                <path
                  d="M2,0 L2,36 Q2,50 16,50 L264,50 Q278,50 278,36 L278,0"
                  fill="none"
                  stroke="url(#card-notch-grad)"
                  strokeWidth="2.8"
                  pathLength="100"
                  className="notch-progress-stroke"
                />
              </svg>
              <Wifi size={14} className="shrink-0 text-[#00D67D]" />
              <div className="marquee-mask min-w-0 flex-1 overflow-hidden">
                <div className="marquee-track text-[12px] font-medium text-[#F3F6F4]">
                  <span className="pr-8">Connected to Android &bull; Auralis Link</span>
                  <span className="pr-8" aria-hidden="true">
                    Connected to Android &bull; Auralis Link
                  </span>
                </div>
              </div>
            </div>
          </div>
        </article>

        {/* 2. Opaque QR Pairing (Zero Cloud) */}
        <article
          className={`glass-card glass-card-interactive reveal flex flex-col justify-between rounded-[24px] p-6 sm:p-7 ${
            visible ? "is-visible" : ""
          }`}
          style={{ transitionDelay: "60ms" }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="badge-coral mono-tag rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                02 &bull; Zero Cloud
              </span>
              <span className="mono-tag text-[11px] text-[var(--text-muted)]">auralis://pair</span>
            </div>
            <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              Opaque QR Pairing
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
              Scan once in Auralis Settings to verify a cryptographic local token—no accounts, no raw IP exposed in plain text.
            </p>
          </div>

          <div className="mt-6 flex h-36 items-center justify-center gap-6 rounded-[20px] border border-black/10 bg-[#0D1411] p-4 shadow-inner">
            {/* QR Frame with Vibrant Violet sweeping laser */}
            <div className="relative h-24 w-24 overflow-hidden rounded-2xl border border-[#7C5CFC]/50 bg-[#141B17] p-2.5">
              <div className="grid h-full w-full grid-cols-5 gap-1">
                {[1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1].map(
                  (cell, i) => (
                    <span
                      key={i}
                      className={`rounded-[2px] ${
                        cell ? "bg-[#F3F6F4]/88" : "bg-transparent"
                      }`}
                    />
                  )
                )}
              </div>
              <div
                className="qr-laser absolute inset-x-1 top-1 h-0.5 rounded-full bg-[#7C5CFC] shadow-[0_0_12px_#7C5CFC]"
                aria-hidden="true"
              />
            </div>

            {/* Wi-Fi arc + Paired badge */}
            <div className="flex flex-col items-start gap-2">
              <div className="relative flex h-10 w-10 items-center justify-center">
                {paired && (
                  <span
                    className="wifi-ping-ring absolute inset-0 rounded-full border border-[#00D67D]"
                    aria-hidden="true"
                  />
                )}
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#00D67D]/40 bg-[#00D67D]/15 text-[#00D67D]">
                  {paired ? <Check size={18} strokeWidth={2.8} /> : <Wifi size={18} />}
                </span>
              </div>
              <span
                className={`mono-tag rounded-full border px-3 py-1 text-[11px] font-semibold transition-all duration-300 ${
                  paired
                    ? "border-[#00D67D]/45 bg-[#00D67D]/18 text-[#00D67D]"
                    : "border-white/12 bg-white/[0.06] text-[#8FA097]"
                }`}
              >
                {paired ? "Paired ✓" : "Scanning..."}
              </span>
            </div>
          </div>
        </article>

        {/* 3. High-Speed Two-Way File Transfer */}
        <article
          className={`glass-card glass-card-interactive reveal flex flex-col justify-between rounded-[24px] p-6 sm:p-7 ${
            visible ? "is-visible" : ""
          }`}
          style={{ transitionDelay: "120ms" }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="badge-violet mono-tag rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                03 &bull; Chunked LAN
              </span>
              <span className="badge-coral mono-tag rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold">
                No 512 MB cap
              </span>
            </div>
            <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              High-Speed Two-Way Transfer
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
              Stream multi-GB videos, photos, and documents directly to disk with live speed, ETA, and an instant preparing state.
            </p>
          </div>

          <div className="mt-6 flex h-36 flex-col justify-center gap-3 rounded-[20px] border border-black/10 bg-[#0D1411] p-4 shadow-inner">
            <div className="relative flex items-center justify-between px-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/14 bg-[#141B17] text-[#F3F6F4]">
                <Smartphone size={18} />
              </span>

              <div className="relative mx-3 flex h-1 flex-1 items-center justify-center rounded-full bg-white/10">
                <span className="file-glide-pill inline-flex items-center gap-1 rounded-full bg-[#00D67D] px-2.5 py-1 text-[10.5px] font-bold text-[#041D11] shadow-[0_0_16px_rgba(0,214,125,0.55)]">
                  <FileVideo size={11} />
                  4K
                </span>
              </div>

              <span className="mono-tag flex h-10 w-10 items-center justify-center rounded-xl border border-white/14 bg-[#141B17] text-[11px] font-bold text-[#00D67D]">
                PC
              </span>
            </div>

            <div className="space-y-1.5 px-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#00D67D] transition-all duration-700 ease-out"
                  style={{ width: `${currentPhase.progress}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="mono-tag truncate font-semibold text-[#F3F6F4]">
                  {currentPhase.status}
                </span>
                <span className="shrink-0 text-[#8FA097]">{currentPhase.detail}</span>
              </div>
            </div>
          </div>
        </article>

        {/* 4. Customizable Desktop Widgets */}
        <article
          className={`glass-card glass-card-interactive reveal flex flex-col justify-between rounded-[24px] p-6 sm:p-7 ${
            visible ? "is-visible" : ""
          }`}
          style={{ transitionDelay: "180ms" }}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="mono-tag rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                04 &bull; 6 Shapes &bull; 3 Sizes
              </span>
              <span className="text-[11.5px] text-[var(--text-muted)]">Click to morph</span>
            </div>
            <h3 className="mt-4 text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              Customizable Desktop Widgets
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
              Morph Clock, Weather, Notes, Checklist, and Media widgets across organic silhouettes and size presets without shifting neighbors.
            </p>
          </div>

          <div className="mt-6 flex h-36 flex-col items-center justify-center gap-3 rounded-[20px] border border-[var(--glass-border)] bg-[var(--subtle-fill)] p-3">
            <div
              className="flex h-[74px] items-center justify-center gap-2.5 border border-[var(--violet-border)] bg-[var(--glass-bg-elevated)] px-4 shadow-[0_12px_28px_-10px_rgba(124,92,252,0.22)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                borderRadius: currentShape.radius,
                width: currentSize.width,
              }}
            >
              <CloudSun size={22} className="shrink-0 text-[var(--violet)]" />
              <div className="min-w-0 leading-tight">
                <p className="text-[15px] font-bold text-[var(--text-primary)]">24°C</p>
                <p className="truncate text-[10.5px] font-semibold text-[var(--violet)]">
                  {currentShape.label} &bull; {currentSize.label}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {WIDGET_SIZES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSizeIdx(idx)}
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    sizeIdx === idx
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "bg-[var(--subtle-fill-strong)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {s.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShapeIdx((prev) => (prev + 1) % WIDGET_SHAPES.length)}
                className="rounded-full border border-[var(--glass-border)] bg-[var(--subtle-fill)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
              >
                Next Shape
              </button>
            </div>
          </div>
        </article>

        {/* 5. PC Remote & Synced Notes/Checklist (Full width on lg) */}
        <article
          className={`glass-card glass-card-interactive reveal rounded-[24px] p-6 sm:p-7 lg:col-span-2 ${
            visible ? "is-visible" : ""
          }`}
          style={{ transitionDelay: "220ms" }}
        >
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1fr_1.35fr]">
            <div>
              <span className="mono-tag rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                05 &bull; WebSocket Remote &amp; Sync
              </span>
              <h3 className="mt-4 text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                PC Remote &amp; Synced Notes / Checklist
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                Try the live preview controls: toggle playback, slide master volume, pulse Lock PC / Mute, and watch checklist items stay aligned across phone and desktop instantly.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-[20px] border border-[var(--glass-border)] bg-[var(--subtle-fill)] p-4 sm:grid-cols-2">
              {/* Interactive Media + PC Actions */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-elevated)] p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="btn-primary-glow inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold"
                  >
                    {playing ? <Pause size={13} /> : <Play size={13} />}
                    {playing ? "Pause" : "Play"}
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                        muted
                          ? "border-[var(--coral-border)] bg-[var(--coral-soft)] text-[var(--coral)]"
                          : "border-[var(--glass-border)] bg-[var(--subtle-fill)] text-[var(--text-primary)]"
                      }`}
                      aria-label={muted ? "Unmute" : "Mute"}
                    >
                      {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocked((l) => !l)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                        locked
                          ? "border-[var(--violet-border)] bg-[var(--violet-soft)] text-[var(--violet)]"
                          : "border-[var(--glass-border)] bg-[var(--subtle-fill)] text-[var(--text-primary)]"
                      }`}
                      aria-label="Lock PC preview"
                    >
                      <Lock size={14} />
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-[11px] text-[var(--text-muted)]">
                  <span>Vol</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      setMuted(false);
                      setVolume(Number(e.target.value));
                    }}
                    className="h-1.5 flex-1 cursor-pointer accent-[#00D67D]"
                  />
                  <span className="mono-tag w-8 text-right text-[var(--text-primary)]">
                    {muted ? 0 : volume}%
                  </span>
                </label>
              </div>

              {/* Synced Checklist Preview */}
              <button
                type="button"
                onClick={() => setTodoDone((d) => !d)}
                className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-elevated)] p-3.5 text-left shadow-sm transition-colors hover:border-[var(--violet-border)]"
              >
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Synced Checklist
                  </span>
                  <span className="mono-tag text-[10px] text-[var(--accent)]">
                    Phone ↔ PC
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      todoDone
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "border-[var(--glass-border-strong)] bg-transparent"
                    }`}
                  >
                    {todoDone && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span
                    className={`text-[12.5px] font-medium transition-all ${
                      todoDone
                        ? "text-[var(--text-muted)] line-through"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    Send presentation slides to PC
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)]">
                  {locked ? "Lock PC pulse triggered" : "Tap to toggle synced state"}
                </p>
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}

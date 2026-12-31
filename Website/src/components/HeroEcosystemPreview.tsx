import { Check, Laptop, Smartphone, Wifi, Zap } from "lucide-react";

export function HeroEcosystemPreview() {
  return (
    <div className="animate-fade-up animate-delay-3 relative mx-auto mt-14 max-w-4xl">
      {/* Ambient Mint Glow behind Ecosystem Preview */}
      <div
        className="pointer-events-none absolute inset-x-10 -top-6 h-56 rounded-full bg-[var(--accent)]/15 blur-[80px]"
        aria-hidden="true"
      />

      <div className="glass-card relative overflow-hidden rounded-[28px] p-5 sm:p-8">
        {/* Status Pill */}
        <div className="mb-7 flex flex-wrap items-center justify-center gap-2">
          <span className="mono-tag inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1 text-[11.5px] font-semibold text-[var(--accent)]">
            <span className="pulse-dot h-2 w-2 rounded-full bg-[var(--accent)]" />
            LAN &bull; Port 53318 &bull; Connected
          </span>
        </div>

        {/* Desktop Notch + Pulse Line + Phone Silhouette */}
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[1.25fr_auto_0.75fr]">
          {/* High-contrast dark Windows Desktop Frame with Top-Bar Notch */}
          <div className="relative overflow-hidden rounded-[22px] border border-black/15 bg-[#0D1411] p-4 shadow-[0_18px_40px_-14px_rgba(13,20,17,0.45)] sm:p-5">
            {/* Top-Bar Notch Pill */}
            <div className="relative mx-auto flex h-9 max-w-[260px] items-center justify-between rounded-b-2xl rounded-t-md border border-white/14 bg-[#141B17] px-3.5 shadow-md">
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 260 36"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="hero-notch-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#00D67D" />
                    <stop offset="100%" stopColor="#7C5CFC" />
                  </linearGradient>
                </defs>
                <path
                  d="M2,0 L2,22 Q2,34 14,34 L246,34 Q258,34 258,22 L258,0"
                  fill="none"
                  stroke="url(#hero-notch-grad)"
                  strokeWidth="2.5"
                  pathLength="100"
                  className="notch-progress-stroke"
                />
              </svg>
              <span className="text-[11px] font-semibold text-[#F3F6F4]">
                Thu, 31 Dec &bull; 8:42 pm
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#00D67D]">
                <Wifi size={11} />
                <Zap size={11} />
              </span>
            </div>

            {/* Mini Desktop Widgets Preview */}
            <div className="mt-5 grid grid-cols-2 gap-3 text-left">
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3">
                <p className="text-[10.5px] font-medium text-[#8FA097]">Weather</p>
                <p className="mt-1 text-[20px] font-bold tracking-tight text-[#F3F6F4]">
                  24°C
                </p>
                <p className="text-[10.5px] text-[#00D67D]">Partly cloudy</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3">
                <p className="text-[10.5px] font-medium text-[#8FA097]">Now Playing</p>
                <p className="mt-1 truncate text-[12.5px] font-semibold text-[#F3F6F4]">
                  Midnight Drift
                </p>
                <div className="mt-2 flex h-3.5 items-end gap-1" aria-hidden="true">
                  <span className="eq-bar h-3 w-1 rounded-full bg-[#00D67D]" />
                  <span
                    className="eq-bar h-3.5 w-1 rounded-full bg-[#7C5CFC]"
                    style={{ animationDelay: "160ms" }}
                  />
                  <span
                    className="eq-bar h-2.5 w-1 rounded-full bg-[#FF6B9D]"
                    style={{ animationDelay: "320ms" }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between text-[11px] text-[#8FA097]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Laptop size={13} className="text-[#00D67D]" />
                Windows 11 &bull; Auralis
              </span>
              <span className="mono-tag text-[10.5px] text-[#00D67D]">v1.1.0</span>
            </div>
          </div>

          {/* Animated Mint + Violet Pulse Connector */}
          <div className="flex flex-col items-center justify-center gap-2 py-1 md:w-28">
            <div className="relative h-0.5 w-28 overflow-hidden rounded-full bg-[var(--glass-border-strong)] md:w-full">
              <div
                className="pulse-line-bead absolute inset-y-0 left-0 w-1/2 rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, #00D67D, #7C5CFC, transparent)",
                }}
              />
            </div>
            <span className="badge-coral mono-tag rounded-full px-2.5 py-0.5 text-[10px] font-semibold">
              LAN Fast
            </span>
          </div>

          {/* Floating Phone Silhouette */}
          <div className="mx-auto w-full max-w-[196px] rounded-[28px] border border-black/15 bg-[#121A16] p-2.5 shadow-[0_18px_40px_-14px_rgba(124,92,252,0.32)]">
            <div className="rounded-[22px] border border-white/10 bg-[#0D1411] p-3.5 text-left">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15" />
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#F3F6F4]">
                  Auralis Link
                </span>
                <span className="h-2 w-2 rounded-full bg-[#00D67D]" />
              </div>

              <div className="mt-3 rounded-2xl border border-[#00D67D]/35 bg-[#00D67D]/15 p-3 text-center">
                <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-full bg-[#00D67D] text-[#041D11]">
                  <Check size={14} strokeWidth={3} />
                </div>
                <p className="mt-1.5 text-[11px] font-semibold text-[#F3F6F4]">
                  Ready to Drop
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between text-[10px] text-[#8FA097]">
                <span className="inline-flex items-center gap-1">
                  <Smartphone size={11} className="text-[#00D67D]" />
                  Android
                </span>
                <span className="mono-tag text-[#00D67D]">18.4 MB/s</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

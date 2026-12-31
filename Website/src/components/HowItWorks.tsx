import { Download, QrCode, Send } from "lucide-react";
import { useReveal } from "../hooks/useReveal";

const STEPS = [
  {
    step: "01",
    icon: Download,
    title: "Install Both",
    description: "Windows .exe shell + Auralis Link Android .apk from GitHub Releases.",
  },
  {
    step: "02",
    icon: QrCode,
    title: "Scan Once",
    description: "Point Auralis Link at the opaque QR code inside Settings → Phone Drop Zone.",
  },
  {
    step: "03",
    icon: Send,
    title: "Drop & Control",
    description: "Stream large files, sync notes, and control media strictly over local Wi-Fi.",
  },
];

export function HowItWorks() {
  const { ref, visible } = useReveal<HTMLElement>(0.22);

  return (
    <section id="how-it-works" ref={ref} className="scroll-mt-24 py-16 sm:py-22">
      <div
        className={`reveal mx-auto max-w-2xl text-center ${
          visible ? "is-visible" : ""
        }`}
      >
        <span className="mono-tag text-[11.5px] font-semibold tracking-wider text-[var(--accent)] uppercase">
          How It Works
        </span>
        <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
          Up and linked in under a minute
        </h2>
      </div>

      <div className="relative mt-12">
        {/* Animated dashed mint beam (desktop horizontal) */}
        <svg
          className="pointer-events-none absolute top-11 left-[14%] hidden h-2 w-[72%] md:block"
          viewBox="0 0 600 8"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1="0"
            y1="4"
            x2="600"
            y2="4"
            stroke="currentColor"
            strokeOpacity="0.14"
            strokeWidth="2"
            strokeDasharray="8 8"
          />
          <line
            x1="0"
            y1="4"
            x2="600"
            y2="4"
            stroke="#7AD896"
            strokeWidth="2"
            strokeDasharray="8 6"
            className={visible ? "timeline-beam-dash" : ""}
            style={{
              opacity: visible ? 0.9 : 0,
              transition: "opacity 600ms ease",
            }}
          />
        </svg>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {STEPS.map(({ step, icon: Icon, title, description }, idx) => (
            <article
              key={step}
              className={`glass-card glass-card-interactive reveal relative rounded-[24px] p-6 text-center ${
                visible ? "is-visible" : ""
              }`}
              style={{ transitionDelay: `${idx * 90}ms` }}
            >
              <div className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <Icon size={21} strokeWidth={2} />
                <span className="mono-tag absolute -top-2 -right-2 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-ink)]">
                  {step}
                </span>
              </div>
              <h3 className="mt-5 text-[17.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                {title}
              </h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                {description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

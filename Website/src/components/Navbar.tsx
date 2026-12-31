import { useState } from "react";
import { Menu, X } from "lucide-react";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#specs", label: "Specs" },
  { href: "#download", label: "Download" },
  { href: "#docs", label: "Docs" },
  { href: "#mobile-app", label: "Connect Phone" },
];

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 px-4 pt-3.5 sm:px-6">
      <div className="glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-4 sm:px-5">
        {/* Brand */}
        <a
          href="#"
          className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#EDF2F0] transition-opacity hover:opacity-90"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#7AD896]/15 text-[#7AD896]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3.5L4.75 19.5h3.1l1.55-3.6h5.2l1.55 3.6h3.1L12 3.5zm-1.45 9.65L12 9.65l1.45 3.5h-2.9z"
                fill="currentColor"
              />
            </svg>
          </span>
          <span className="flex items-center gap-1.5">
            Auralis
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#7AD896]"
              style={{ animation: "softPulse 2.8s ease-in-out infinite" }}
              aria-hidden="true"
            />
          </span>
        </a>

        {/* Desktop Links */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-1.5 text-[13.5px] font-medium text-[#9AA8A1] transition-colors hover:bg-white/[0.06] hover:text-[#EDF2F0]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <a
            href="#download"
            className="hidden rounded-full bg-[#7AD896] px-4 py-1.5 text-[13px] font-semibold text-[#0A1B10] transition-all hover:bg-[#8FE0A7] active:scale-[0.97] sm:inline-flex"
          >
            Download
          </a>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#EDF2F0] transition-colors hover:bg-white/[0.09] md:hidden"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {menuOpen && (
        <nav
          className="glass-nav mx-auto mt-2 flex max-w-6xl flex-col gap-1 rounded-[22px] p-3 md:hidden"
          aria-label="Mobile navigation"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3.5 py-2.5 text-[14px] font-medium text-[#EDF2F0]/85 transition-colors hover:bg-white/[0.06] hover:text-[#EDF2F0]"
            >
              {link.label}
            </a>
          ))}
          <a
            href="#download"
            onClick={() => setMenuOpen(false)}
            className="mt-1 rounded-full bg-[#7AD896] px-4 py-2.5 text-center text-[14px] font-semibold text-[#0A1B10] transition-colors hover:bg-[#8FE0A7]"
          >
            Download
          </a>
        </nav>
      )}
    </header>
  );
}

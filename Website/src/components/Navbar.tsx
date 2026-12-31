import { useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#docs", label: "Docs & Legal" },
];

export interface NavbarProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
}

export function Navbar({ theme, onToggleTheme }: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 px-4 pt-3.5 sm:px-6">
      <div className="glass-nav mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full px-4 sm:px-5">
        {/* Brand */}
        <a
          href="#"
          className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[var(--text-primary)] transition-opacity hover:opacity-85"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3.5L4.75 19.5h3.1l1.55-3.6h5.2l1.55 3.6h3.1L12 3.5zm-1.45 9.65L12 9.65l1.45 3.5h-2.9z"
                fill="currentColor"
              />
            </svg>
          </span>
          <span className="flex items-center gap-1.5">
            Auralis
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          </span>
        </a>

        {/* Desktop Links */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--subtle-fill-strong)] hover:text-[var(--text-primary)]"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--subtle-fill)] text-[var(--text-primary)] transition-colors hover:border-[var(--glass-border-hover)] hover:bg-[var(--subtle-fill-strong)]"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <Sun size={16} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
          </button>

          <a
            href="#download"
            className="btn-primary-glow hidden rounded-full px-4 py-1.5 text-[13px] font-semibold sm:inline-flex"
          >
            Download
          </a>

          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--glass-border)] bg-[var(--subtle-fill)] text-[var(--text-primary)] transition-colors hover:bg-[var(--subtle-fill-strong)] md:hidden"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <nav
          className="glass-nav mx-auto mt-2 flex max-w-6xl flex-col gap-1 rounded-[24px] p-3 md:hidden"
          aria-label="Mobile navigation"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3.5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--subtle-fill-strong)]"
            >
              {link.label}
            </a>
          ))}
          <a
            href="#download"
            onClick={() => setMenuOpen(false)}
            className="btn-primary-glow mt-1 rounded-full px-4 py-2.5 text-center text-[14px] font-semibold"
          >
            Download
          </a>
        </nav>
      )}
    </header>
  );
}

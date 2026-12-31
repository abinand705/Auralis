import { useState } from "react";
import {
  BookOpen,
  Database,
  FileText,
  Info,
  Layers,
  ShieldCheck,
} from "lucide-react";
import { AURALIS_DOCS, type AuralisDocId } from "../data/auralisDocs";

const DOC_ICONS: Record<AuralisDocId, typeof Info> = {
  about: Info,
  how: BookOpen,
  features: Layers,
  data: Database,
  privacy: ShieldCheck,
  terms: FileText,
};

export function DocsSection() {
  const [activeId, setActiveId] = useState<AuralisDocId>("about");
  const activeDoc =
    AURALIS_DOCS.find((doc) => doc.id === activeId) ?? AURALIS_DOCS[0];

  return (
    <section id="docs" className="scroll-mt-24 py-16 sm:py-22">
      <div className="mx-auto max-w-2xl text-center">
        <span className="mono-tag text-[11.5px] font-semibold tracking-wider text-[var(--accent)] uppercase">
          Docs &amp; Legal
        </span>
        <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] sm:text-4xl">
          How it works &amp; privacy details
        </h2>
        <p className="mt-3 text-[15px] text-[var(--text-muted)]">
          Synced documentation across Auralis Desktop, Auralis Link, and the web.
        </p>
      </div>

      {/* Tab Navigation */}
      <div
        className="mt-8 flex flex-wrap items-center justify-center gap-2"
        role="tablist"
        aria-label="Auralis documentation tabs"
      >
        {AURALIS_DOCS.map((doc) => {
          const Icon = DOC_ICONS[doc.id];
          const active = doc.id === activeId;
          return (
            <button
              key={doc.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveId(doc.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium transition-all ${
                active
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--glass-border)] bg-[var(--subtle-fill)] text-[var(--text-muted)] hover:border-[var(--glass-border-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={14} strokeWidth={2.1} aria-hidden="true" />
              {doc.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Active Document Panel */}
      <article
        className="glass-card mx-auto mt-6 max-w-4xl rounded-[24px] p-6 sm:p-8"
        role="tabpanel"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--divider)] pb-4">
          <h3 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)] sm:text-[22px]">
            {activeDoc.title}
          </h3>
          {activeDoc.effectiveDate && (
            <span className="mono-tag rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)]">
              Effective Date: {activeDoc.effectiveDate}
            </span>
          )}
        </div>

        <div className="mt-5 space-y-6 text-[14px] leading-relaxed text-[var(--text-secondary)]">
          {activeDoc.blocks.map((block, bIdx) => (
            <div key={bIdx} className="space-y-3">
              {block.heading && (
                <h4 className="text-[15px] font-semibold text-[var(--accent)]">
                  {block.heading}
                </h4>
              )}

              {block.paragraphs?.map((para, pIdx) => (
                <p key={pIdx} className="text-[var(--text-secondary)]">
                  {para}
                </p>
              ))}

              {block.bullets && block.bullets.length > 0 && (
                <ul className="space-y-2.5">
                  {block.bullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                        aria-hidden="true"
                      />
                      <span className="text-[var(--text-secondary)]">{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}

              {block.numbered && block.numbered.length > 0 && (
                <ol className="space-y-4">
                  {block.numbered.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[12px] font-bold text-[var(--accent)]">
                        {idx + 1}
                      </span>
                      <div className="space-y-1">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        {item.body.split("\n").map((line, lIdx) => (
                          <p key={lIdx} className="text-[var(--text-muted)]">
                            {line}
                          </p>
                        ))}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}

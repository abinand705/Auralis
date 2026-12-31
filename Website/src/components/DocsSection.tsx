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
    <section id="docs" className="scroll-mt-24 py-14 sm:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <span className="text-[12px] font-semibold tracking-wider text-[#7AD896] uppercase">
          Docs &amp; Legal
        </span>
        <h2 className="mt-2.5 text-3xl font-semibold tracking-[-0.025em] text-[#EDF2F0] sm:text-4xl">
          How it works &amp; privacy details
        </h2>
        <p className="mt-3 text-[15px] text-[#9AA8A1]">
          Transparent documentation for Auralis Desktop and Auralis Link.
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
                  ? "border-[#7AD896]/40 bg-[#7AD896]/16 text-[#7AD896]"
                  : "border-white/10 bg-white/[0.03] text-[#9AA8A1] hover:border-white/20 hover:bg-white/[0.06] hover:text-[#EDF2F0]"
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
        className="glass-card mx-auto mt-6 max-w-4xl rounded-[26px] p-6 sm:p-8"
        role="tabpanel"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <h3 className="text-[20px] font-semibold tracking-tight text-[#EDF2F0] sm:text-[22px]">
            {activeDoc.title}
          </h3>
          {activeDoc.effectiveDate && (
            <span className="rounded-full border border-[#7AD896]/25 bg-[#7AD896]/12 px-3 py-1 text-[11.5px] font-semibold text-[#7AD896]">
              Effective Date: {activeDoc.effectiveDate}
            </span>
          )}
        </div>

        <div className="mt-5 space-y-6 text-[14px] leading-relaxed text-[#C7D3CC]">
          {activeDoc.blocks.map((block, bIdx) => (
            <div key={bIdx} className="space-y-3">
              {block.heading && (
                <h4 className="text-[15px] font-semibold text-[#7AD896]">
                  {block.heading}
                </h4>
              )}

              {block.paragraphs?.map((para, pIdx) => (
                <p key={pIdx} className="text-[#B8C5BE]">
                  {para}
                </p>
              ))}

              {block.bullets && block.bullets.length > 0 && (
                <ul className="space-y-2.5">
                  {block.bullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7AD896]"
                        aria-hidden="true"
                      />
                      <span className="text-[#C7D3CC]">{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}

              {block.numbered && block.numbered.length > 0 && (
                <ol className="space-y-4">
                  {block.numbered.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#7AD896]/15 text-[12px] font-bold text-[#7AD896]">
                        {idx + 1}
                      </span>
                      <div className="space-y-1">
                        <p className="font-semibold text-[#EDF2F0]">
                          {item.title}
                        </p>
                        {item.body.split("\n").map((line, lIdx) => (
                          <p key={lIdx} className="text-[#A8B6AE]">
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

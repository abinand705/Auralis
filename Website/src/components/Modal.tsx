import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";

export interface ModalInfo {
  title: string;
  subtitle?: string;
  body: string;
  codeBlock?: string;
  listItems?: string[];
  badge?: string;
}

export function Modal({
  info,
  onClose,
}: {
  info: ModalInfo | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!info) return;
    setCopied(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [info, onClose]);

  if (!info) return null;

  const handleCopy = async () => {
    if (!info.codeBlock) return;
    try {
      await navigator.clipboard.writeText(info.codeBlock);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts.
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onClose}
    >
      <div
        className="glass-card relative w-full max-w-md rounded-[24px] p-6"
        style={{ background: "rgba(22, 26, 24, 0.90)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[#9AA8A1] transition-colors hover:bg-white/[0.09] hover:text-[#EDF2F0]"
          aria-label="Close modal"
        >
          <X size={15} />
        </button>

        {info.badge && (
          <span className="mb-3 inline-flex items-center rounded-full border border-[#7AD896]/30 bg-[#7AD896]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#7AD896]">
            {info.badge}
          </span>
        )}

        <h3
          id="modal-title"
          className="pr-8 text-[18px] font-semibold tracking-tight text-[#EDF2F0]"
        >
          {info.title}
        </h3>
        {info.subtitle && (
          <p className="mt-1 text-[12.5px] font-medium text-[#9AA8A1]">{info.subtitle}</p>
        )}
        <p className="mt-3 text-[13.5px] leading-relaxed text-[#9AA8A1]">{info.body}</p>

        {info.codeBlock && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/35 px-3.5 py-2.5">
            <code className="min-w-0 truncate text-[12px] text-[#EDF2F0]/90">
              {info.codeBlock}
            </code>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-[#EDF2F0] transition-colors hover:bg-white/[0.12]"
            >
              {copied ? <Check size={12} className="text-[#7AD896]" /> : <Copy size={12} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}

        {info.listItems && (
          <ul className="mt-4 space-y-2 text-[13px] leading-relaxed text-[#EDF2F0]/85">
            {info.listItems.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7AD896]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#7AD896] px-5 py-2 text-[13px] font-semibold text-[#0A1B10] transition-colors hover:bg-[#8FE0A7]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

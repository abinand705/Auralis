import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  BookOpen,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  Info,
  Layers,
  Loader2,
  Mail,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  AURALIS_DOCS,
  type AuralisDocId,
  type AuralisDocPage,
} from "../data/auralisDocs";

const DOC_ICONS: Record<AuralisDocId, typeof Info> = {
  about: Info,
  how: BookOpen,
  features: Layers,
  data: Database,
  privacy: ShieldCheck,
  terms: FileText,
};

const FORMCONNECT_API_URL = (
  import.meta.env.VITE_FORMCONNECT_API_URL || "https://formconnect.onrender.com"
).replace(/\/+$/, "");
const FORMCONNECT_API_KEY = import.meta.env.VITE_FORMCONNECT_API_KEY || "";

type FeedbackCategory =
  | "Bug Report"
  | "Feature Request"
  | "General Feedback"
  | "Other";

const FEEDBACK_CATEGORIES: FeedbackCategory[] = [
  "Bug Report",
  "Feature Request",
  "General Feedback",
  "Other",
];

interface SystemAboutInfo {
  appVersion: string;
  osName: string;
  arch: string;
  hostname: string;
  cpuName: string;
  totalRamGb: number;
  webviewVersion: string;
  linkServerRunning: boolean;
  linkServerPort: number;
}

const FALLBACK_ABOUT: SystemAboutInfo = {
  appVersion: "1.0.1",
  osName: "Windows 11",
  arch: "x86_64",
  hostname: "Local PC",
  cpuName: "Unknown CPU",
  totalRamGb: 0,
  webviewVersion: "WebView2 Runtime",
  linkServerRunning: false,
  linkServerPort: 53318,
};

function formatSystemInfoText(info: SystemAboutInfo): string {
  const ramLabel =
    info.totalRamGb > 0 ? `${Math.round(info.totalRamGb)} GB RAM` : "Unknown RAM";
  return [
    `Auralis v${info.appVersion}`,
    `Stack: Tauri v2 • Rust • React • TypeScript`,
    `WebView: ${info.webviewVersion}`,
    `OS: ${info.osName} (${info.arch})`,
    `PC Name: ${info.hostname}`,
    `CPU / Memory: ${info.cpuName} • ${ramLabel}`,
    `Link Server: ${
      info.linkServerRunning
        ? `Running on port ${info.linkServerPort}`
        : "Stopped"
    }`,
  ].join("\n");
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export interface AboutSectionProps {
  onQuit: () => void;
  onResetSettings: () => void;
}

export function AboutSection({ onQuit, onResetSettings }: AboutSectionProps) {
  const [info, setInfo] = useState<SystemAboutInfo>(FALLBACK_ABOUT);
  const [copiedInfo, setCopiedInfo] = useState(false);
  const [updateToast, setUpdateToast] = useState<string | null>(null);
  const [updateState, setUpdateState] = useState<
    "idle" | "checking" | "available" | "downloading" | "installing" | "error"
  >("idle");
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetToast, setResetToast] = useState<string | null>(null);
  const [activeDocId, setActiveDocId] = useState<AuralisDocId | null>(null);
  const activeDoc: AuralisDocPage | undefined = useMemo(
    () => AURALIS_DOCS.find((doc) => doc.id === activeDocId),
    [activeDocId]
  );

  // Contact & Feedback form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<FeedbackCategory>("Bug Report");
  const [message, setMessage] = useState("");
  const [includeSystem, setIncludeSystem] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    message?: string;
  }>({});
  const [formNotice, setFormNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void getVersion()
      .then((ver) => {
        if (active && ver) {
          setInfo((prev) => ({ ...prev, appVersion: ver }));
        }
      })
      .catch(() => {});

    void invoke<SystemAboutInfo>("get_system_about_info")
      .then((res) => {
        if (active && res) {
          setInfo((prev) => ({
            ...res,
            appVersion: res.appVersion || prev.appVersion,
          }));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const systemInfoBlock = useMemo(() => formatSystemInfoText(info), [info]);

  const handleCopySystemInfo = async () => {
    try {
      await navigator.clipboard.writeText(systemInfoBlock);
      setCopiedInfo(true);
      window.setTimeout(() => setCopiedInfo(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked.
    }
  };

  const handleCheckUpdates = async () => {
    setUpdateToast(null);
    setUpdateState("checking");
    setPendingUpdate(null);
    setDownloadProgress(0);
    try {
      const update = await check();
      if (!update) {
        setUpdateState("idle");
        setUpdateToast(`You're on the latest version (v${info.appVersion})`);
        window.setTimeout(() => setUpdateToast(null), 3500);
        return;
      }
      setPendingUpdate(update);
      setUpdateState("available");
    } catch (err) {
      setUpdateState("error");
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "string"
          ? err
          : "Could not check for updates.";
      setUpdateToast(
        msg.toLowerCase().includes("pubkey") || msg.toLowerCase().includes("signature")
          ? "Updater signing key not configured yet — see tauri.conf.json."
          : msg
      );
      window.setTimeout(() => {
        setUpdateState("idle");
      }, 4000);
    }
  };

  const handleInstallUpdate = async () => {
    if (!pendingUpdate) return;
    setUpdateState("downloading");
    setDownloadProgress(0);
    setUpdateToast(null);

    let totalBytes = 0;
    let receivedBytes = 0;

    try {
      await pendingUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          totalBytes = event.data.contentLength ?? 0;
          receivedBytes = 0;
          setDownloadProgress(0);
        } else if (event.event === "Progress") {
          receivedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            setDownloadProgress(
              Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
            );
          }
        } else if (event.event === "Finished") {
          setDownloadProgress(100);
          setUpdateState("installing");
        }
      });
      await relaunch();
    } catch (err) {
      setUpdateState("error");
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "string"
          ? err
          : "Update installation failed.";
      setUpdateToast(msg);
    }
  };

  const handleOpenAppData = async () => {
    try {
      await invoke("open_app_data_folder");
    } catch (err) {
      const msg = typeof err === "string" ? err : "Could not open app data folder.";
      setUpdateToast(msg);
      window.setTimeout(() => setUpdateToast(null), 3000);
    }
  };

  const handleConfirmReset = () => {
    onResetSettings();
    setConfirmResetOpen(false);
    setResetToast("All settings restored to default");
    window.setTimeout(() => setResetToast(null), 3000);
  };

  // Dismiss reset or documentation modal on Escape.
  useEffect(() => {
    if (!confirmResetOpen && !activeDocId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfirmResetOpen(false);
        setActiveDocId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmResetOpen, activeDocId]);

  const handleOpenGitHub = () => {
    void invoke("open_system_uri", {
      uri: "https://github.com/abinand705",
    }).catch(() => {
      window.open("https://github.com/abinand705", "_blank", "noopener,noreferrer");
    });
  };

  const handleCategoryChange = (next: FeedbackCategory) => {
    setCategory(next);
    if (next === "Bug Report") {
      setIncludeSystem(true);
    }
  };

  const handleClear = () => {
    setName("");
    setEmail("");
    setCategory("Bug Report");
    setMessage("");
    setIncludeSystem(true);
    setFormError(null);
    setFieldErrors({});
    setFormNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const trimmedMessage = message.trim();
    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    const nextErrors: { name?: string; email?: string; message?: string } = {};
    if (!trimmedName) {
      nextErrors.name = "Name is required";
    }
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address";
    }
    if (!trimmedMessage) {
      nextErrors.message = "Message is required";
    }

    if (nextErrors.name || nextErrors.email || nextErrors.message) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    if (!FORMCONNECT_API_KEY) {
      setFormError(
        "FormConnect API key is missing. Set VITE_FORMCONNECT_API_KEY in .env and restart."
      );
      return;
    }

    const payload = {
      apiKey: FORMCONNECT_API_KEY,
      data: {
        name: trimmedName,
        email: trimmedEmail,
        category,
        message: trimmedMessage,
        appVersion: info.appVersion,
        ...(includeSystem ? { systemDetails: systemInfoBlock } : {}),
      },
    };

    setIsSubmitting(true);
    try {
      const response = await fetch(`${FORMCONNECT_API_URL}/api/submit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        let detail = "";
        try {
          const errJson = (await response.json()) as { error?: string; message?: string };
          detail = errJson.error || errJson.message || "";
        } catch {
          // Ignore non-JSON error body.
        }
        throw new Error(
          detail || `Submission failed (HTTP ${response.status}). Please try again.`
        );
      }

      // Reset form fields on successful submission.
      setName("");
      setEmail("");
      setCategory("Bug Report");
      setMessage("");
      setIncludeSystem(true);
      setFieldErrors({});
      setFormNotice("Message sent! Thank you for your feedback.");
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Network error — could not send feedback right now.";
      setFormError(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const ramDisplay =
    info.totalRamGb > 0 ? `${Math.round(info.totalRamGb)} GB RAM` : "Unknown RAM";

  return (
    <>
      <header className="settings-content-header">
        <h1 className="settings-heading">About</h1>
        <p className="settings-subheading">
          Lightweight Material 3 frosted-glass desktop shell for Windows 11.
        </p>
      </header>

      {/* Hero Banner */}
      <div className="settings-card">
        <div className="about-hero">
          <div className="about-logo" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3.5L4.75 19.5h3.1l1.55-3.6h5.2l1.55 3.6h3.1L12 3.5zm-1.45 9.65L12 9.65l1.45 3.5h-2.9z"
                fill="currentColor"
              />
            </svg>
          </div>
          <div>
            <h2 className="settings-heading" style={{ fontSize: 18 }}>
              Auralis
            </h2>
            <p className="settings-row-desc">
              Minimal, fast, and customizable floating desktop environment.
            </p>
            <div className="about-badges">
              <span className="about-badge">v{info.appVersion}</span>
              <span className="about-badge about-badge--muted">Tauri v2 + React</span>
            </div>
          </div>
        </div>
      </div>

      {/* System & App Details Card */}
      <div className="settings-card about-details-card">
        <div className="about-details-grid">
          <div className="about-details-col">
            <h3 className="about-details-heading">App Info</h3>
            <div className="about-detail-item">
              <span className="about-detail-label">App Name &amp; Version</span>
              <span className="about-detail-value">Auralis v{info.appVersion}</span>
            </div>
            <div className="about-detail-item">
              <span className="about-detail-label">Build / Stack</span>
              <span className="about-detail-value">
                Tauri v2 • Rust • React • TypeScript
              </span>
            </div>
            <div className="about-detail-item">
              <span className="about-detail-label">Developer</span>
              <button
                type="button"
                className="about-inline-link"
                onClick={handleOpenGitHub}
              >
                <span>Abinand (github.com/abinand705)</span>
                <ExternalLink size={11} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
            <div className="about-detail-item">
              <span className="about-detail-label">WebView Runtime</span>
              <span className="about-detail-value">{info.webviewVersion}</span>
            </div>
          </div>

          <div className="about-details-col">
            <h3 className="about-details-heading">System Info</h3>
            <div className="about-detail-item">
              <span className="about-detail-label">OS &amp; Architecture</span>
              <span className="about-detail-value">
                {info.osName} ({info.arch})
              </span>
            </div>
            <div className="about-detail-item">
              <span className="about-detail-label">Device / PC Name</span>
              <span className="about-detail-value">{info.hostname}</span>
            </div>
            <div className="about-detail-item">
              <span className="about-detail-label">CPU / Memory</span>
              <span className="about-detail-value">
                {info.cpuName} • {ramDisplay}
              </span>
            </div>
            <div className="about-detail-item">
              <span className="about-detail-label">Local Link Server</span>
              <span className="about-detail-value about-link-status">
                <span
                  className={`paired-status-dot${
                    info.linkServerRunning ? " is-online" : ""
                  }`}
                  aria-hidden="true"
                />
                {info.linkServerRunning
                  ? `Running on port ${info.linkServerPort}`
                  : "Stopped"}
              </span>
            </div>
          </div>
        </div>

        <div className="about-actions-row">
          <button
            type="button"
            className={`settings-btn ${
              copiedInfo ? "about-btn-copied" : "settings-btn--secondary"
            }`}
            onClick={() => void handleCopySystemInfo()}
          >
            {copiedInfo ? (
              <>
                <Check size={14} strokeWidth={2.6} />
                Copied ✓
              </>
            ) : (
              <>
                <Copy size={14} strokeWidth={2.2} />
                Copy System Info
              </>
            )}
          </button>

          <button
            type="button"
            className="settings-btn settings-btn--secondary"
            onClick={() => void handleCheckUpdates()}
            disabled={updateState === "checking" || updateState === "downloading" || updateState === "installing"}
          >
            <RefreshCw
              size={14}
              strokeWidth={2.2}
              style={{
                animation:
                  updateState === "checking"
                    ? "wifiSpin 750ms linear infinite"
                    : undefined,
              }}
            />
            {updateState === "checking" ? "Checking..." : "Check for Updates"}
          </button>

          <button
            type="button"
            className="settings-btn settings-btn--secondary"
            onClick={() => void handleOpenAppData()}
          >
            <FolderOpen size={14} strokeWidth={2.2} />
            Open App Data Folder
          </button>

          <button
            type="button"
            className="settings-btn settings-btn--danger"
            onClick={() => setConfirmResetOpen(true)}
          >
            <RotateCcw size={14} strokeWidth={2.2} />
            Reset All Settings
          </button>

          {(updateToast || resetToast) && (
            <span
              className={
                updateState === "error"
                  ? "about-field-error"
                  : "about-inline-toast"
              }
              role="status"
            >
              {resetToast ?? updateToast}
            </span>
          )}
        </div>

        {pendingUpdate && (updateState === "available" || updateState === "downloading" || updateState === "installing") && (
          <div className="about-update-banner" role="status">
            <div className="about-update-meta">
              <span className="about-update-title">
                Auralis v{pendingUpdate.version} is available
              </span>
              {pendingUpdate.body && (
                <span className="about-update-notes">
                  {pendingUpdate.body.split("\n")[0]}
                </span>
              )}
              {(updateState === "downloading" || updateState === "installing") && (
                <div className="about-update-progress-track">
                  <div
                    className="about-update-progress-fill"
                    style={{ width: `${downloadProgress}%` }}
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              className="settings-btn about-send-btn"
              onClick={() => void handleInstallUpdate()}
              disabled={updateState === "downloading" || updateState === "installing"}
            >
              {updateState === "downloading"
                ? `Downloading ${downloadProgress}%`
                : updateState === "installing"
                ? "Restarting..."
                : "Install & Restart"}
            </button>
          </div>
        )}
      </div>

      {/* Custom Reset All Settings Confirmation Dialog */}
      {confirmResetOpen && (
        <div
          className="about-dialog-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setConfirmResetOpen(false);
          }}
        >
          <div
            className="about-dialog m3-glass"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="about-reset-dialog-title"
            aria-describedby="about-reset-dialog-desc"
          >
            <div className="about-dialog-icon" aria-hidden="true">
              <RotateCcw size={20} strokeWidth={2.2} />
            </div>
            <h3 id="about-reset-dialog-title" className="about-dialog-title">
              Reset all settings?
            </h3>
            <p id="about-reset-dialog-desc" className="about-dialog-desc">
              This will restore theme, glass opacity, auto-hide delays, widget shapes, weather location, and preferences back to their defaults.
            </p>
            <div className="about-dialog-actions">
              <button
                type="button"
                className="settings-btn settings-btn--secondary"
                onClick={() => setConfirmResetOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="settings-btn settings-btn--danger"
                onClick={handleConfirmReset}
              >
                Reset All Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contact & Feedback Form Card */}
      <div className="settings-card about-feedback-card">
        <div className="about-feedback-header">
          <span className="settings-row-title">
            <Mail size={15} strokeWidth={2.2} aria-hidden="true" />
            Contact &amp; Feedback
          </span>
          <span className="settings-row-desc">
            Report a bug, suggest a feature, or share your thoughts
          </span>
        </div>

        <form
          className="about-feedback-form"
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
        >
          <div className="about-form-row-2col">
            <label className="about-field">
              <span className="about-field-label">
                Name <span className="about-required-mark" aria-hidden="true">*</span>
              </span>
              <input
                type="text"
                className={`settings-input about-field-input${
                  fieldErrors.name ? " is-invalid" : ""
                }`}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (fieldErrors.name && e.target.value.trim()) {
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder="Your name"
                aria-invalid={Boolean(fieldErrors.name)}
                required
              />
              {fieldErrors.name && (
                <span className="about-field-error" role="alert">
                  {fieldErrors.name}
                </span>
              )}
            </label>

            <label className="about-field">
              <span className="about-field-label">
                Email <span className="about-required-mark" aria-hidden="true">*</span>
              </span>
              <input
                type="email"
                className={`settings-input about-field-input${
                  fieldErrors.email ? " is-invalid" : ""
                }`}
                value={email}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmail(val);
                  if (fieldErrors.email && isValidEmail(val.trim())) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                required
              />
              {fieldErrors.email && (
                <span className="about-field-error" role="alert">
                  {fieldErrors.email}
                </span>
              )}
            </label>
          </div>

          <div className="about-field">
            <span className="about-field-label">Category</span>
            <div className="segmented-control about-category-pills" role="group" aria-label="Feedback category">
              {FEEDBACK_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`segmented-btn${category === cat ? " is-active" : ""}`}
                  onClick={() => handleCategoryChange(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <label className="about-field">
            <span className="about-field-label">
              Message <span className="about-required-mark" aria-hidden="true">*</span>
            </span>
            <textarea
              className={`about-textarea${fieldErrors.message ? " is-invalid" : ""}`}
              rows={4}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (fieldErrors.message && e.target.value.trim()) {
                  setFieldErrors((prev) => ({ ...prev, message: undefined }));
                }
              }}
              placeholder="Describe the issue or idea..."
              aria-invalid={Boolean(fieldErrors.message)}
              required
            />
            {fieldErrors.message && (
              <span className="about-field-error" role="alert">
                {fieldErrors.message}
              </span>
            )}
          </label>

          <label className="about-checkbox-row">
            <input
              type="checkbox"
              className="about-checkbox"
              checked={includeSystem}
              onChange={(e) => setIncludeSystem(e.target.checked)}
            />
            <span>Include system details</span>
          </label>

          {formError && (
            <p className="about-form-error" role="alert">
              {formError}
            </p>
          )}

          {formNotice && (
            <p className="about-form-notice" role="status">
              <span className="paired-status-dot is-online" aria-hidden="true" />
              {formNotice}
            </p>
          )}

          <div className="about-form-actions">
            <button
              type="submit"
              className="settings-btn about-send-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2
                    size={14}
                    strokeWidth={2.4}
                    style={{ animation: "wifiSpin 750ms linear infinite" }}
                  />
                  Sending...
                </>
              ) : (
                <>
                  <Send size={14} strokeWidth={2.2} />
                  Send Message
                </>
              )}
            </button>

            <button
              type="button"
              className="settings-btn settings-btn--secondary"
              onClick={handleClear}
              disabled={isSubmitting}
            >
              Clear
            </button>
          </div>
        </form>
      </div>

      {/* Documentation & Legal Card */}
      <div className="settings-card">
        <div
          className="settings-row"
          style={{ flexDirection: "column", alignItems: "stretch", gap: 12 }}
        >
          <div className="settings-row-info">
            <span className="settings-row-title">
              Documentation, Privacy &amp; Legal
            </span>
            <span className="settings-row-desc">
              Learn how Auralis works, what permissions are used, and review our
              local-first Privacy Policy &amp; Terms.
            </span>
          </div>
          <div
            className="location-form"
            style={{ flexWrap: "wrap", gap: 8, justifyContent: "flex-start" }}
          >
            {AURALIS_DOCS.map((doc) => {
              const Icon = DOC_ICONS[doc.id];
              return (
                <button
                  key={doc.id}
                  type="button"
                  className="settings-btn settings-btn--secondary"
                  onClick={() => setActiveDocId(doc.id)}
                >
                  <Icon size={14} strokeWidth={2.2} />
                  {doc.shortLabel === "About"
                    ? "About Auralis"
                    : doc.shortLabel === "How It Works"
                    ? "How Auralis Works"
                    : doc.shortLabel === "Features"
                    ? "Functions & Features"
                    : doc.shortLabel === "Terms"
                    ? "Terms & Conditions"
                    : doc.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Documentation & Legal Frosted-Glass Modal */}
      {activeDoc && (() => {
        const DocIcon = DOC_ICONS[activeDoc.id];
        return (
          <div
            className="about-dialog-backdrop"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setActiveDocId(null);
            }}
          >
            <div
              className="about-dialog about-legal-modal m3-glass"
              style={{ maxWidth: 640, width: "min(92vw, 640px)" }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="about-legal-modal-title"
            >
              <div className="about-legal-header">
                <div className="about-legal-title-wrap">
                  <DocIcon size={18} strokeWidth={2.2} aria-hidden="true" />
                  <div>
                    <h3 id="about-legal-modal-title" className="about-dialog-title">
                      {activeDoc.title}
                    </h3>
                    {activeDoc.effectiveDate && (
                      <p
                        className="settings-row-desc"
                        style={{ marginTop: 2, fontSize: 11.5 }}
                      >
                        Effective Date: {activeDoc.effectiveDate}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="about-legal-close-icon"
                  onClick={() => setActiveDocId(null)}
                  aria-label="Close dialog"
                >
                  <X size={16} strokeWidth={2.2} />
                </button>
              </div>

              <div className="about-legal-body">
                {activeDoc.blocks.map((block, bIdx) => (
                  <div key={bIdx} className="about-legal-item">
                    {block.heading && <h4>{block.heading}</h4>}
                    {block.paragraphs?.map((para, pIdx) => (
                      <p
                        key={pIdx}
                        style={{ marginTop: pIdx > 0 || block.heading ? 6 : 0 }}
                      >
                        {para}
                      </p>
                    ))}
                    {block.bullets && block.bullets.length > 0 && (
                      <ul
                        style={{
                          margin: "8px 0 0",
                          paddingLeft: 18,
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          fontSize: 12.5,
                          lineHeight: 1.5,
                          opacity: 0.9,
                        }}
                      >
                        {block.bullets.map((bullet, idx) => (
                          <li key={idx}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                    {block.numbered && block.numbered.length > 0 && (
                      <ol
                        style={{
                          margin: "6px 0 0",
                          paddingLeft: 18,
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          fontSize: 12.5,
                          lineHeight: 1.55,
                          opacity: 0.92,
                        }}
                      >
                        {block.numbered.map((item, idx) => (
                          <li key={idx}>
                            <strong>{item.title}:</strong>{" "}
                            {item.body.split("\n").map((line, lIdx) => (
                              <span
                                key={lIdx}
                                style={{
                                  display: lIdx > 0 ? "block" : "inline",
                                  marginTop: lIdx > 0 ? 4 : 0,
                                }}
                              >
                                {line}
                              </span>
                            ))}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ))}
              </div>

              <div className="about-dialog-actions">
                <button
                  type="button"
                  className="settings-btn settings-btn--secondary"
                  onClick={() => setActiveDocId(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quit Auralis */}
      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-row-info">
            <span className="settings-row-title">Quit Auralis</span>
            <span className="settings-row-desc">
              Closes the Top Bar, Widgets Layer, and Settings window
            </span>
          </div>
          <button
            type="button"
            className="settings-btn settings-btn--danger"
            onClick={onQuit}
          >
            <Power size={14} strokeWidth={2.2} />
            Quit Auralis
          </button>
        </div>
      </div>
    </>
  );
}

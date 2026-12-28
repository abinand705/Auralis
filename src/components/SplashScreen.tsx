import { useEffect, useMemo, useState } from "react";
import "./SplashScreen.css";

const SPLASH_SESSION_KEY = "auralis-splash-played";
const SPLASH_TOTAL_DURATION_MS = 1450;

let moduleHasPlayed = false;

function buildScallopEmblemPath(): string {
  const size = 200;
  const center = size / 2;
  const baseRadius = 82;
  const amplitude = 7.5;
  const lobes = 12;
  const samples = 192;

  const pts: string[] = [];
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const r = baseRadius + amplitude * Math.cos(lobes * theta);
    const x = center + r * Math.cos(theta);
    const y = center + r * Math.sin(theta);
    pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `${pts.join(" ")} Z`;
}

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function shouldPlayLaunchAnimation(enabled: boolean): boolean {
  if (!enabled || moduleHasPlayed || prefersReducedMotion()) return false;
  try {
    if (window.sessionStorage.getItem(SPLASH_SESSION_KEY) === "1") {
      return false;
    }
  } catch {
    // Ignore storage errors.
  }
  return true;
}

export interface SplashScreenProps {
  enabled?: boolean;
  onComplete?: () => void;
}

export function SplashScreen({ enabled = true, onComplete }: SplashScreenProps) {
  const [visible, setVisible] = useState<boolean>(() =>
    shouldPlayLaunchAnimation(enabled)
  );
  const scallopPath = useMemo(() => buildScallopEmblemPath(), []);

  useEffect(() => {
    if (!visible) {
      onComplete?.();
      return;
    }

    moduleHasPlayed = true;
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
    } catch {
      // Ignore storage errors.
    }

    const timer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, SPLASH_TOTAL_DURATION_MS);

    return () => window.clearTimeout(timer);
    // Run only once on initial mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  return (
    <div className="auralis-splash-overlay" aria-hidden="true">
      <div className="splash-emblem-stage">
        <div className="splash-glow" />
        <div className="splash-scallop-wrap">
          <svg
            className="splash-scallop-svg"
            viewBox="0 0 200 200"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="auralis-splash-grad"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#c4eed0" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#7ad896" stopOpacity="0.92" />
              </linearGradient>
            </defs>
            <path d={scallopPath} className="splash-scallop-fill" />
          </svg>
          <span className="splash-monogram">A</span>
        </div>
      </div>

      <p className="splash-wordmark">Auralis</p>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

type TimerMode = "focus" | "short" | "long";

const MODE_CONFIG: Record<TimerMode, { label: string; seconds: number }> = {
  focus: { label: "Focus", seconds: 25 * 60 },
  short: { label: "Break", seconds: 5 * 60 },
  long: { label: "Long", seconds: 15 * 60 },
};

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function playSoftChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Ignore audio errors in restricted contexts.
  }
}

export interface PomodoroWidgetProps {
  shape?: WidgetShapeId;
}

export function PomodoroWidget({ shape = "scalloped" }: PomodoroWidgetProps) {
  const [mode, setMode] = useState<TimerMode>("focus");
  const [remaining, setRemaining] = useState(MODE_CONFIG.focus.seconds);
  const [isRunning, setIsRunning] = useState(false);
  const [completed, setCompleted] = useState(0);

  const total = MODE_CONFIG[mode].seconds;
  const progress = total > 0 ? (total - remaining) / total : 0;
  const offset = RING_CIRCUMFERENCE * (1 - progress);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          playSoftChime();
          if (mode === "focus") {
            setCompleted((c) => Math.min(4, c + 1));
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, mode]);

  const switchMode = (nextMode: TimerMode) => {
    setMode(nextMode);
    setRemaining(MODE_CONFIG[nextMode].seconds);
    setIsRunning(false);
  };

  const handleReset = () => {
    setIsRunning(false);
    setRemaining(MODE_CONFIG[mode].seconds);
  };

  const handleToggle = () => {
    if (remaining === 0) {
      setRemaining(MODE_CONFIG[mode].seconds);
    }
    setIsRunning((prev) => !prev);
  };

  return (
    <WidgetShape
      shape={shape}
      className="pomodoro-widget"
      contentClassName="pomodoro-widget-content"
      ariaLabel={`Pomodoro timer: ${formatTimer(remaining)}`}
    >
      <div className="pomodoro-modes" role="group" aria-label="Timer mode">
        {(["focus", "short", "long"] as TimerMode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`pomodoro-mode-btn${mode === m ? " is-active" : ""}`}
            onClick={() => switchMode(m)}
          >
            {MODE_CONFIG[m].label}
          </button>
        ))}
      </div>

      <div className="pomodoro-ring-wrap">
        <svg className="pomodoro-ring-svg" viewBox="0 0 74 74" aria-hidden="true">
          <circle className="ring-track" cx="37" cy="37" r={RING_RADIUS} />
          <circle
            className="pomodoro-ring-progress"
            cx="37"
            cy="37"
            r={RING_RADIUS}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="pomodoro-time-center">
          <span className="pomodoro-time-text">{formatTimer(remaining)}</span>
          <div className="pomodoro-dots" aria-label={`${completed} focus sessions completed`}>
            {[0, 1, 2, 3].map((idx) => (
              <span
                key={idx}
                className={`pomodoro-dot${idx < completed ? " is-done" : ""}`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="pomodoro-actions">
        <button
          type="button"
          className="pomodoro-btn pomodoro-btn--primary"
          onClick={handleToggle}
          aria-label={isRunning ? "Pause timer" : "Start timer"}
        >
          {isRunning ? (
            <Pause size={13} strokeWidth={2.4} fill="currentColor" />
          ) : (
            <Play size={13} strokeWidth={2.4} fill="currentColor" style={{ marginLeft: 1 }} />
          )}
          <span>{isRunning ? "Pause" : remaining === 0 ? "Restart" : "Start"}</span>
        </button>

        <button
          type="button"
          className="pomodoro-btn pomodoro-btn--icon"
          onClick={handleReset}
          aria-label="Reset timer"
          title="Reset"
        >
          <RotateCcw size={13} strokeWidth={2.3} />
        </button>
      </div>
    </WidgetShape>
  );
}

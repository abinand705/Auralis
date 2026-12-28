import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

interface SystemMetrics {
  cpu: number;
  ram: number;
  storage: number;
}

const POLL_INTERVAL_MS = 2500;
const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

interface ProgressRingProps {
  label: string;
  percent: number;
  color: string;
}

function ProgressRing({ label, percent, color }: ProgressRingProps) {
  const value = clampPercent(percent);
  const offset = RING_CIRCUMFERENCE - (value / 100) * RING_CIRCUMFERENCE;

  return (
    <div className="ring-item" aria-label={`${label} usage ${value} percent`}>
      <div className="ring-wrap">
        <svg className="ring-svg" viewBox="0 0 66 66" aria-hidden="true">
          <circle className="ring-track" cx="33" cy="33" r={RING_RADIUS} />
          <circle
            className="ring-progress"
            cx="33"
            cy="33"
            r={RING_RADIUS}
            stroke={color}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="ring-value">{value}%</span>
      </div>
      <span className="ring-label">{label}</span>
    </div>
  );
}

export interface SystemWidgetProps {
  shape?: WidgetShapeId;
}

export function SystemWidget({ shape = "scalloped" }: SystemWidgetProps) {
  const [metrics, setMetrics] = useState<SystemMetrics>({
    cpu: 0,
    ram: 0,
    storage: 0,
  });
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const pollStats = async () => {
      try {
        const stats = await invoke<SystemMetrics>("get_system_stats");
        if (cancelled) return;
        setMetrics({
          cpu: clampPercent(stats.cpu),
          ram: clampPercent(stats.ram),
          storage: clampPercent(stats.storage),
        });
        setIsLive(true);
      } catch (error) {
        if (cancelled) return;
        setIsLive(false);
        setMetrics((prev) =>
          prev.storage === 0
            ? { cpu: 24, ram: 58, storage: 71 }
            : prev
        );
        console.warn("[Auralis System] Falling back to placeholder stats:", error);
      }
    };

    void pollStats();
    const timer = window.setInterval(() => {
      void pollStats();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <WidgetShape
      shape={shape}
      organicVariant="clover"
      className="system-widget"
      contentClassName="system-organic-content"
      ariaLabel="System monitor"
    >
      <div className="widget-header system-clover-header">
        <h2 className="widget-title">System</h2>
        <span
          className="system-live-badge"
          title={isLive ? "Live system metrics" : "Placeholder metrics"}
        >
          <span
            className="system-live-dot"
            style={{ opacity: isLive ? 1 : 0.45 }}
            aria-hidden="true"
          />
          {isLive ? "Live" : "Preview"}
        </span>
      </div>

      <div className="system-rings system-rings--clover">
        <ProgressRing label="CPU" percent={metrics.cpu} color="#3c9b5d" />
        <ProgressRing label="RAM" percent={metrics.ram} color="#4a90d9" />
        <ProgressRing label="Storage" percent={metrics.storage} color="#8b72d6" />
      </div>
    </WidgetShape>
  );
}

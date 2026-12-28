import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  PlugZap,
} from "lucide-react";
import type { WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

interface BatteryStatusResponse {
  percentage: number;
  is_charging: boolean;
  has_battery: boolean;
}

const POLL_INTERVAL_MS = 15_000;

export interface BatteryWidgetProps {
  shape?: WidgetShapeId;
}

export function BatteryWidget({ shape = "scalloped" }: BatteryWidgetProps) {
  const [status, setStatus] = useState<BatteryStatusResponse>({
    percentage: 86,
    is_charging: false,
    has_battery: true,
  });
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    let active = true;

    const loadBattery = async () => {
      try {
        const res = await invoke<BatteryStatusResponse>("get_battery_status");
        if (!active) return;
        setStatus({
          percentage: Math.max(0, Math.min(100, Math.round(res.percentage))),
          is_charging: Boolean(res.is_charging),
          has_battery: Boolean(res.has_battery),
        });
        setIsLive(true);
      } catch {
        if (!active) return;
        setIsLive(false);
      }
    };

    void loadBattery();
    const timer = window.setInterval(() => void loadBattery(), POLL_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const pct = status.has_battery ? status.percentage : 100;
  const isLow = status.has_battery && !status.is_charging && pct <= 20;
  const isMedium = status.has_battery && !status.is_charging && pct > 20 && pct <= 55;

  const toneClass = !status.has_battery
    ? "is-ac"
    : status.is_charging
    ? "is-charging"
    : isLow
    ? "is-low"
    : isMedium
    ? "is-medium"
    : "is-high";

  const StatusIcon = !status.has_battery
    ? PlugZap
    : status.is_charging
    ? BatteryCharging
    : pct <= 12
    ? BatteryWarning
    : pct <= 25
    ? BatteryLow
    : pct <= 65
    ? BatteryMedium
    : BatteryFull;

  const stateLabel = !status.has_battery
    ? "AC Power"
    : status.is_charging
    ? "Charging"
    : isLow
    ? "Low Battery"
    : "On Battery";

  return (
    <WidgetShape
      shape={shape}
      organicVariant="pebble"
      className={`battery-widget ${toneClass}`}
      contentClassName="battery-widget-content"
      ariaLabel={
        status.has_battery
          ? `Battery ${pct}%, ${stateLabel}`
          : "Power status: AC Power"
      }
    >
      <div className="widget-header">
        <h2 className="widget-title">Power</h2>
        <span className="battery-state-pill">
          <StatusIcon size={12} strokeWidth={2.3} aria-hidden="true" />
          <span>{stateLabel}</span>
        </span>
      </div>

      <div className="battery-main-row">
        <span className="battery-percent">
          {status.has_battery ? `${pct}%` : "AC"}
        </span>
        <span className="battery-sub-label">
          {status.has_battery
            ? isLive
              ? status.is_charging
                ? "Plugged in"
                : "Live reading"
              : "Preview"
            : "Desktop"}
        </span>
      </div>

      <div
        className="battery-bar-track"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="battery-bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </WidgetShape>
  );
}

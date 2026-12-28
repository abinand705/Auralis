import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import type { WidgetShapeId } from "../../utils/settings";
import { WidgetShape } from "../WidgetShape";

const CLOCK_SIZE = 200;
const CENTER = CLOCK_SIZE / 2;
const BASE_RADIUS = 86;
const AMPLITUDE = 6.5;
const LOBES = 12;
const SAMPLES = 192;

function buildScallopPaths() {
  const absPoints: string[] = [];
  const normPoints: string[] = [];

  for (let i = 0; i < SAMPLES; i++) {
    const theta = (i / SAMPLES) * Math.PI * 2;
    const r = BASE_RADIUS + AMPLITUDE * Math.cos(LOBES * theta);
    const x = CENTER + r * Math.cos(theta);
    const y = CENTER + r * Math.sin(theta);

    const cmd = i === 0 ? "M" : "L";
    absPoints.push(`${cmd} ${x.toFixed(2)} ${y.toFixed(2)}`);
    normPoints.push(
      `${cmd} ${(x / CLOCK_SIZE).toFixed(4)} ${(y / CLOCK_SIZE).toFixed(4)}`
    );
  }

  return {
    absolute: `${absPoints.join(" ")} Z`,
    normalized: `${normPoints.join(" ")} Z`,
  };
}

function getGreeting(hour: number): string {
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

function formatInfoLine(date: Date): string {
  const timePart = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
    .format(date)
    .toUpperCase();

  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
  const day = date.getDate();
  const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  const year = date.getFullYear();

  return `${timePart} \u2022 ${weekday}, ${day} ${month}, ${year}`;
}

export interface ClockWidgetProps {
  shape?: WidgetShapeId;
}

export function ClockWidget({ shape = "scalloped" }: ClockWidgetProps) {
  const [now, setNow] = useState(() => new Date());
  const paths = useMemo(() => buildScallopPaths(), []);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const msToNextSecond = 1000 - (Date.now() % 1000);
    let intervalId: number | undefined;

    const timeoutId = window.setTimeout(() => {
      tick();
      intervalId = window.setInterval(tick, 1000);
    }, msToNextSecond);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, []);

  const seconds = now.getSeconds();
  const minutes = now.getMinutes();
  const hours = now.getHours();

  const secondAngle = seconds * 6;
  const minuteAngle = minutes * 6 + seconds * 0.1;
  const hourAngle = (hours % 12) * 30 + minutes * 0.5;

  const greeting = getGreeting(hours);
  const infoLine = formatInfoLine(now);

  if (shape !== "scalloped") {
    return (
      <WidgetShape
        shape={shape}
        className="clock-widget-shaped"
        contentClassName="clock-shaped-content"
        ariaLabel={`Analog clock: ${infoLine}`}
      >
        <div className="clock-shaped-face">
          <svg
            className="scallop-clock-svg clock-shaped-svg"
            viewBox={`0 0 ${CLOCK_SIZE} ${CLOCK_SIZE}`}
            aria-hidden="true"
          >
            <g style={{ transform: `rotate(${secondAngle}deg)`, transformOrigin: "100px 100px" }}>
              <circle cx="100" cy="28" r="6.5" className="scallop-second-dot" />
            </g>
            <g style={{ transform: `rotate(${minuteAngle}deg)`, transformOrigin: "100px 100px" }}>
              <line
                x1="100"
                y1="100"
                x2="100"
                y2="42"
                strokeWidth="12"
                strokeLinecap="round"
                className="scallop-minute-hand"
              />
            </g>
            <g style={{ transform: `rotate(${hourAngle}deg)`, transformOrigin: "100px 100px" }}>
              <line
                x1="100"
                y1="100"
                x2="100"
                y2="60"
                strokeWidth="12"
                strokeLinecap="round"
                className="scallop-hour-hand"
              />
            </g>
            <circle cx="100" cy="100" r="3.5" className="scallop-pivot-dot" />
          </svg>
        </div>

        <div className="scallop-clock-meta">
          <p className="scallop-combined-pill">
            <Sparkles size={11} strokeWidth={2.2} className="scallop-combined-icon" aria-hidden="true" />
            <span>{greeting} &bull; {infoLine}</span>
          </p>
        </div>
      </WidgetShape>
    );
  }

  return (
    <section
      className="clock-widget-scallop"
      aria-label={`Analog clock: ${infoLine}`}
    >
      {/* Hidden SVG defining normalized objectBoundingBox clipPath for live backdrop blur */}
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <clipPath id="auralis-scallop-clip" clipPathUnits="objectBoundingBox">
            <path d={paths.normalized} />
          </clipPath>
        </defs>
      </svg>

      {/* Proportional scalloped clock face */}
      <div className="scallop-clock-wrap">
        <div
          className="scallop-blur-bg"
          style={{ clipPath: "url(#auralis-scallop-clip)" }}
          aria-hidden="true"
        />

        <svg
          className="scallop-clock-svg"
          viewBox={`0 0 ${CLOCK_SIZE} ${CLOCK_SIZE}`}
          aria-hidden="true"
        >
          {/* Rotating scalloped border (hands & seconds dot remain upright) */}
          <g className="scallop-border-rotor">
            <path
              d={paths.absolute}
              fill="none"
              className="scallop-clock-border"
              strokeWidth="1.4"
            />
          </g>

          {/* Orbiting mint seconds dot (radius ~72px along inner edge) */}
          <g style={{ transform: `rotate(${secondAngle}deg)`, transformOrigin: "100px 100px" }}>
            <circle cx="100" cy="28" r="6.5" className="scallop-second-dot" />
          </g>

          {/* Minute hand — longer, softer chunky pill */}
          <g style={{ transform: `rotate(${minuteAngle}deg)`, transformOrigin: "100px 100px" }}>
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="42"
              strokeWidth="12"
              strokeLinecap="round"
              className="scallop-minute-hand"
            />
          </g>

          {/* Hour hand — shorter, high-contrast chunky pill */}
          <g style={{ transform: `rotate(${hourAngle}deg)`, transformOrigin: "100px 100px" }}>
            <line
              x1="100"
              y1="100"
              x2="100"
              y2="60"
              strokeWidth="12"
              strokeLinecap="round"
              className="scallop-hour-hand"
            />
          </g>

          {/* Subtle center pivot dot */}
          <circle cx="100" cy="100" r="3.5" className="scallop-pivot-dot" />
        </svg>
      </div>

      {/* Single soft floating pill combining greeting, time, and date */}
      <div className="scallop-clock-meta">
        <p className="scallop-combined-pill">
          <Sparkles size={11} strokeWidth={2.2} className="scallop-combined-icon" aria-hidden="true" />
          <span>{greeting} &bull; {infoLine}</span>
        </p>
      </div>
    </section>
  );
}

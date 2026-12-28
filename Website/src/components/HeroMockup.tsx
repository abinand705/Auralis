import { CloudSun, Disc3, Play } from "lucide-react";
import { ORGANIC_PATHS } from "../data/organicShapes";

const RINGS = [
  { label: "CPU", value: "18%", dash: "32 175", color: "#7AD896" },
  { label: "RAM", value: "54%", dash: "94 175", color: "#79B8F3" },
  { label: "SSD", value: "68%", dash: "119 175", color: "#B39DDB" },
];

export function HeroMockup() {
  return (
    <div
      className="relative mx-auto mt-12 w-full max-w-4xl overflow-hidden rounded-[26px] border border-white/12 shadow-[0_32px_90px_rgba(0,0,0,0.6)] sm:mt-16"
      aria-label="Miniature preview of the Auralis desktop notch and scalloped widgets"
    >
      {/* Hidden SVG clip paths matching the real organic widget silhouettes */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <clipPath id="hero-clip-cloud" clipPathUnits="objectBoundingBox">
            <path d={ORGANIC_PATHS.cloud} />
          </clipPath>
          <clipPath id="hero-clip-pebble" clipPathUnits="objectBoundingBox">
            <path d={ORGANIC_PATHS.pebble} />
          </clipPath>
          <clipPath id="hero-clip-clover" clipPathUnits="objectBoundingBox">
            <path d={ORGANIC_PATHS.clover} />
          </clipPath>
        </defs>
      </svg>

      {/* Subtle dark aurora desktop wallpaper */}
      <div
        className="relative min-h-[340px] w-full p-4 pt-12 sm:min-h-[410px] sm:p-7 sm:pt-14"
        style={{
          background:
            "radial-gradient(75% 65% at 15% 20%, rgba(44, 86, 62, 0.55) 0%, transparent 62%), radial-gradient(60% 60% at 88% 76%, rgba(36, 70, 88, 0.45) 0%, transparent 65%), radial-gradient(55% 45% at 55% 15%, rgba(27, 43, 34, 0.85) 0%, transparent 70%), linear-gradient(160deg, #0d1211 0%, #101916 48%, #0c1112 100%)",
        }}
      >
        {/* Subtle grid grain */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.7) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
          aria-hidden="true"
        />

        {/* Top Bar Notch Pill */}
        <div className="absolute top-0 left-1/2 z-20 -translate-x-1/2">
          <div className="flex h-8 items-center justify-center rounded-b-[18px] border-x border-b border-white/15 bg-[#1a201d]/85 px-6 text-[12px] font-semibold tracking-tight text-[#EDF2F0] tabular-nums shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:px-7">
            Sun, 27 Dec &bull; 8:53 pm
          </div>
        </div>

        {/* Desktop Scalloped Widgets Layout */}
        <div className="relative z-10 grid grid-cols-1 items-end gap-5 sm:grid-cols-12">
          {/* Left column: Media Pebble */}
          <div className="relative sm:col-span-5 sm:self-end">
            <div className="relative h-[168px] w-full max-w-[320px] drop-shadow-[0_14px_30px_rgba(0,0,0,0.45)]">
              <div
                className="absolute inset-0 bg-[#1e2220]/70 backdrop-blur-xl"
                style={{ clipPath: "url(#hero-clip-pebble)" }}
                aria-hidden="true"
              />
              <svg
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <path
                  d={ORGANIC_PATHS.pebble}
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="1.2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <div className="relative z-10 flex h-full flex-col justify-between px-6 py-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-gradient-to-br from-[#4d9f73] to-[#4e87b8] text-white/95">
                    <Disc3 size={20} strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold text-[#EDF2F0]">
                      Morning Mist
                    </p>
                    <p className="truncate text-[11.5px] text-[#9AA8A1]">
                      Auralis Sessions
                    </p>
                  </div>
                  <div className="flex h-4 items-end gap-[2.5px]" aria-hidden="true">
                    <span className="eq-bar-1 w-[2.5px] rounded-full bg-[#7AD896]" />
                    <span className="eq-bar-2 w-[2.5px] rounded-full bg-[#7AD896]" />
                    <span className="eq-bar-3 w-[2.5px] rounded-full bg-[#7AD896]" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                    <div className="h-full w-[58%] rounded-full bg-[#7AD896]" />
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-[#9AA8A1] tabular-nums">
                    <span>1:42</span>
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#7AD896] text-[#0A1B10] shadow-md">
                      <Play size={12} fill="currentColor" className="ml-0.5" />
                    </span>
                    <span>3:58</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Center open wallpaper hint */}
          <div className="hidden flex-col items-center justify-center pb-10 text-center sm:col-span-2 sm:flex">
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10.5px] font-medium text-[#9AA8A1]/85 backdrop-blur-md">
              Click-through
            </span>
          </div>

          {/* Right column: Weather Cloud + System Clover */}
          <div className="flex flex-col gap-4 sm:col-span-5 sm:items-end">
            {/* Weather Cloud */}
            <div className="relative h-[142px] w-full max-w-[300px] drop-shadow-[0_14px_30px_rgba(0,0,0,0.45)]">
              <div
                className="absolute inset-0 bg-[#1e2220]/70 backdrop-blur-xl"
                style={{ clipPath: "url(#hero-clip-cloud)" }}
                aria-hidden="true"
              />
              <svg
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <path
                  d={ORGANIC_PATHS.cloud}
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="1.2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <div className="relative z-10 flex h-full flex-col justify-between px-6 py-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[30px] leading-none font-semibold tracking-tight text-[#EDF2F0] tabular-nums">
                      24°
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-[#9AA8A1]">
                      Partly Cloudy &bull; Wayanad
                    </p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#79B8F3]/15 text-[#9fd0ff]">
                    <CloudSun size={22} strokeWidth={1.85} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-medium">
                  {[
                    { d: "Mon", t: "26° / 17°" },
                    { d: "Tue", t: "23° / 16°" },
                    { d: "Wed", t: "27° / 16°" },
                  ].map((item) => (
                    <div
                      key={item.d}
                      className="rounded-xl bg-white/[0.06] py-1 text-[#EDF2F0]/90 tabular-nums"
                    >
                      <span className="block text-[9.5px] text-[#9AA8A1]">{item.d}</span>
                      {item.t}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* System Clover */}
            <div className="relative h-[126px] w-full max-w-[300px] drop-shadow-[0_14px_30px_rgba(0,0,0,0.45)]">
              <div
                className="absolute inset-0 bg-[#1e2220]/70 backdrop-blur-xl"
                style={{ clipPath: "url(#hero-clip-clover)" }}
                aria-hidden="true"
              />
              <svg
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <path
                  d={ORGANIC_PATHS.clover}
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="1.2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <div className="relative z-10 grid h-full grid-cols-3 items-center gap-1 px-4">
                {RINGS.map((ring) => (
                  <div key={ring.label} className="flex flex-col items-center gap-1">
                    <div className="relative flex h-14 w-14 items-center justify-center">
                      <svg viewBox="0 0 66 66" className="h-14 w-14 -rotate-90" aria-hidden="true">
                        <circle
                          cx="33"
                          cy="33"
                          r="26"
                          fill="none"
                          stroke="rgba(255,255,255,0.10)"
                          strokeWidth="5.5"
                        />
                        <circle
                          cx="33"
                          cy="33"
                          r="26"
                          fill="none"
                          stroke={ring.color}
                          strokeWidth="5.5"
                          strokeLinecap="round"
                          strokeDasharray={ring.dash}
                        />
                      </svg>
                      <span className="absolute text-[11px] font-semibold text-[#EDF2F0] tabular-nums">
                        {ring.value}
                      </span>
                    </div>
                    <span className="text-[10px] font-medium text-[#9AA8A1]">
                      {ring.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

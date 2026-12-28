import type { CSSProperties, ReactNode } from "react";
import { useId } from "react";
import type { WidgetShapeId } from "../utils/settings";
import { ORGANIC_PATHS, type OrganicShapeName } from "./widgets/organicShapes";

/**
 * Generates a normalized (0..1 objectBoundingBox) smooth 4-leaf rounded clover
 * SVG path suitable for both widget <clipPath> masks and preview icons.
 */
function buildFourLeafCloverPath(): string {
  return [
    "M 0.50 0.085",
    // Top-right lobe
    "C 0.58 0.008, 0.80 0.008, 0.905 0.115",
    "C 0.992 0.205, 0.992 0.42, 0.915 0.50",
    // Bottom-right lobe
    "C 0.992 0.58, 0.992 0.795, 0.905 0.885",
    "C 0.80 0.992, 0.58 0.992, 0.50 0.915",
    // Bottom-left lobe
    "C 0.42 0.992, 0.20 0.992, 0.095 0.885",
    "C 0.008 0.795, 0.008 0.58, 0.085 0.50",
    // Top-left lobe
    "C 0.008 0.42, 0.008 0.205, 0.095 0.115",
    "C 0.20 0.008, 0.42 0.008, 0.50 0.085",
    "Z",
  ].join(" ");
}

/**
 * Generates a normalized (0..1 objectBoundingBox) 12-lobe organic flower /
 * scalloped silhouette used by the default `scalloped` widget shape.
 */
function buildNormalizedScallopPath(
  lobes = 12,
  baseRadius = 0.452,
  amplitude = 0.032,
  samples = 168
): string {
  const pts: string[] = [];
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const r = baseRadius + amplitude * Math.cos(lobes * theta);
    const x = 0.5 + r * Math.cos(theta);
    const y = 0.5 + r * Math.sin(theta);
    pts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(4)} ${y.toFixed(4)}`);
  }
  return `${pts.join(" ")} Z`;
}

export const WIDGET_SHAPE_SVG_PATHS: Record<"scalloped" | "clover", string> = {
  scalloped: buildNormalizedScallopPath(),
  clover: buildFourLeafCloverPath(),
};

/**
 * CSS border-radius definitions for the 4 border-radius-based widget shapes.
 */
export const WIDGET_SHAPE_RADII: Partial<Record<WidgetShapeId, string>> = {
  squircle: "34px",
  pill: "9999px",
  arch: "999px 999px 28px 28px",
  card: "24px",
};

export interface WidgetShapeProps {
  /** Active widget silhouette. Defaults to `"scalloped"`. */
  shape?: WidgetShapeId;
  /**
   * Optional signature organic path used when `shape === "scalloped"` so
   * existing widgets preserve their iconic silhouettes (pebble, cloud, leaf, etc.).
   */
  organicVariant?: OrganicShapeName;
  className?: string;
  contentClassName?: string;
  ariaLabel?: string;
  title?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Unified frosted-glass shape wrapper for Auralis desktop widgets.
 * Renders CSS `border-radius` silhouettes for `squircle`, `pill`, `arch`, and `card`,
 * and non-scaling SVG `<clipPath>` + hairline stroke masks for `scalloped` and `clover`.
 */
export function WidgetShape({
  shape = "scalloped",
  organicVariant,
  className = "",
  contentClassName = "",
  ariaLabel,
  title,
  style,
  children,
}: WidgetShapeProps) {
  const reactId = useId();
  const safeId = reactId.replace(/[:]/g, "");

  const isSvgMasked = shape === "scalloped" || shape === "clover";
  const pathData =
    shape === "clover"
      ? WIDGET_SHAPE_SVG_PATHS.clover
      : organicVariant
      ? ORGANIC_PATHS[organicVariant]
      : WIDGET_SHAPE_SVG_PATHS.scalloped;

  const clipId = `auralis-shape-clip-${shape}-${safeId}`;
  const borderRadius = WIDGET_SHAPE_RADII[shape];

  return (
    <section
      className={`widget-shape widget-shape--${shape}${
        organicVariant && shape === "scalloped" ? ` widget-shape--variant-${organicVariant}` : ""
      } organic-surface${className ? ` ${className}` : ""}`}
      data-widget-shape={shape}
      aria-label={ariaLabel}
      title={title}
      style={style}
    >
      {isSvgMasked ? (
        <>
          <svg width="0" height="0" className="organic-defs-svg" aria-hidden="true">
            <defs>
              <clipPath id={clipId} clipPathUnits="objectBoundingBox">
                <path d={pathData} />
              </clipPath>
            </defs>
          </svg>

          <div
            className="widget-shape-bg organic-blur-bg"
            style={{ clipPath: `url(#${clipId})` }}
            aria-hidden="true"
          />

          <svg
            className="organic-border-svg"
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d={pathData}
              fill="none"
              className="widget-shape-border organic-border-path"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </>
      ) : (
        <div
          className="widget-shape-bg widget-shape-bg--rounded organic-blur-bg"
          style={{ borderRadius }}
          aria-hidden="true"
        />
      )}

      <div
        className={`widget-shape-content organic-content${
          contentClassName ? ` ${contentClassName}` : ""
        }`}
      >
        {children}
      </div>
    </section>
  );
}

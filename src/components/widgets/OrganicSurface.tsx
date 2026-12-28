import type { ReactNode } from "react";
import { useId } from "react";
import { ORGANIC_PATHS, type OrganicShapeName } from "./organicShapes";

export interface OrganicSurfaceProps {
  shape: OrganicShapeName;
  className?: string;
  contentClassName?: string;
  ariaLabel?: string;
  title?: string;
  children: ReactNode;
}

/**
 * Shared frosted-glass organic widget container using a normalized SVG
 * `<clipPath clipPathUnits="objectBoundingBox">` so real `backdrop-filter`
 * wallpaper blur and a crisp non-scaling border follow the exact fluid shape.
 */
export function OrganicSurface({
  shape,
  className = "",
  contentClassName = "",
  ariaLabel,
  title,
  children,
}: OrganicSurfaceProps) {
  const reactId = useId();
  const clipId = `widget-clip-${shape}-${reactId.replace(/[:]/g, "")}`;
  const pathData = ORGANIC_PATHS[shape];

  return (
    <section
      className={`organic-surface organic-surface--${shape}${className ? ` ${className}` : ""}`}
      aria-label={ariaLabel}
      title={title}
    >
      <svg width="0" height="0" className="organic-defs-svg" aria-hidden="true">
        <defs>
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            <path d={pathData} />
          </clipPath>
        </defs>
      </svg>

      <div
        className="organic-blur-bg"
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
          className="organic-border-path"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className={`organic-content${contentClassName ? ` ${contentClassName}` : ""}`}>
        {children}
      </div>
    </section>
  );
}

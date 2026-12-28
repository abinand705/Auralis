/**
 * Normalized (0..1 objectBoundingBox) organic SVG silhouette paths
 * for all 5 Auralis Material You widgets. Coordinates stay inset within
 * [0.008..0.992] so non-scaling 1px borders never clip at viewport edges.
 */

export type OrganicShapeName =
  | "pebble"
  | "cloud"
  | "cloudMini"
  | "leaf"
  | "clover";

function buildTriLobeCloverPath(): string {
  // Smooth horizontal 3-lobed "triple-bubble" contour where each lobe
  // naturally frames one circular gauge (CPU, RAM, Storage).
  return [
    "M 0.085 0.14",
    // Lobe 1 top
    "C 0.13 0.02, 0.25 0.015, 0.305 0.09",
    // Dip between lobe 1 & 2
    "C 0.325 0.12, 0.345 0.12, 0.365 0.085",
    // Lobe 2 top (center, subtly taller)
    "C 0.425 0.01, 0.575 0.01, 0.635 0.085",
    // Dip between lobe 2 & 3
    "C 0.655 0.12, 0.675 0.12, 0.695 0.09",
    // Lobe 3 top
    "C 0.75 0.015, 0.87 0.02, 0.915 0.14",
    // Right rounded end-cap
    "C 0.995 0.28, 0.995 0.72, 0.915 0.86",
    // Lobe 3 bottom
    "C 0.87 0.98, 0.75 0.985, 0.695 0.91",
    // Dip between lobe 3 & 2
    "C 0.675 0.88, 0.655 0.88, 0.635 0.915",
    // Lobe 2 bottom
    "C 0.575 0.99, 0.425 0.99, 0.365 0.915",
    // Dip between lobe 2 & 1
    "C 0.345 0.88, 0.325 0.88, 0.305 0.91",
    // Lobe 1 bottom
    "C 0.25 0.985, 0.13 0.98, 0.085 0.86",
    // Left rounded end-cap
    "C 0.005 0.72, 0.005 0.28, 0.085 0.14",
    "Z",
  ].join(" ");
}

export const ORGANIC_PATHS: Record<OrganicShapeName, string> = {
  // Asymmetric elongated fluid pebble/bean with gentle undulating waist
  pebble: [
    "M 0.09 0.16",
    "C 0.17 0.03, 0.34 0.02, 0.50 0.055",
    "C 0.66 0.09, 0.82 0.01, 0.91 0.14",
    "C 0.995 0.27, 0.995 0.71, 0.91 0.85",
    "C 0.82 0.99, 0.65 0.97, 0.49 0.94",
    "C 0.33 0.91, 0.16 0.99, 0.085 0.86",
    "C 0.005 0.72, 0.008 0.29, 0.09 0.16",
    "Z",
  ].join(" "),

  // Multi-lobed billowing cloud wave (soft organic puffs along top & right)
  cloud: [
    "M 0.11 0.17",
    "C 0.15 0.05, 0.28 0.02, 0.36 0.085",
    "C 0.44 0.008, 0.60 0.01, 0.68 0.085",
    "C 0.78 0.025, 0.91 0.075, 0.935 0.21",
    "C 0.995 0.31, 0.995 0.52, 0.945 0.62",
    "C 0.99 0.73, 0.95 0.88, 0.85 0.93",
    "C 0.73 0.985, 0.58 0.98, 0.49 0.955",
    "C 0.37 0.985, 0.20 0.985, 0.11 0.90",
    "C 0.015 0.82, 0.01 0.64, 0.045 0.52",
    "C 0.01 0.38, 0.03 0.22, 0.11 0.17",
    "Z",
  ].join(" "),

  // Compact cloud silhouette for 3-day forecast mini-cards
  cloudMini: [
    "M 0.14 0.22",
    "C 0.20 0.06, 0.39 0.04, 0.48 0.13",
    "C 0.58 0.02, 0.81 0.04, 0.88 0.20",
    "C 0.99 0.31, 0.99 0.68, 0.89 0.84",
    "C 0.80 0.98, 0.60 0.96, 0.50 0.94",
    "C 0.38 0.98, 0.18 0.97, 0.11 0.83",
    "C 0.01 0.67, 0.01 0.34, 0.14 0.22",
    "Z",
  ].join(" "),

  // Wave-contoured leaf / river-pebble with opposing top & bottom dips
  leaf: [
    "M 0.11 0.11",
    "C 0.24 0.01, 0.41 0.035, 0.53 0.06",
    "C 0.67 0.09, 0.83 0.01, 0.915 0.12",
    "C 0.992 0.23, 0.992 0.72, 0.905 0.86",
    "C 0.81 0.99, 0.64 0.965, 0.49 0.935",
    "C 0.35 0.91, 0.19 0.99, 0.095 0.88",
    "C 0.008 0.76, 0.008 0.22, 0.11 0.11",
    "Z",
  ].join(" "),

  // Horizontal tri-lobed clover wave for CPU / RAM / Storage rings
  clover: buildTriLobeCloverPath(),
};

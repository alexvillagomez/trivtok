// The living background world: season from the calendar, sky from the clock,
// moon phase from the date, and the rolling-hill geometry. Pure functions only —
// the World component turns these into SVG + CSS.

export type Season = "spring" | "summer" | "autumn" | "winter";
export type DayPhase = "dawn" | "day" | "dusk" | "night";

export const BIOMES = [
  "meadow",
  "jungle",
  "desert",
  "ocean",
  "underwater",
  "sky",
  "space",
  "snow",
  "city",
] as const;
export type Biome = (typeof BIOMES)[number];

/** A stable adventure route. Four cards per stop; a big streak blasts to space. */
export function biomeForProgress(progress: number, streak = 0): Biome {
  if (streak >= 5) return "space";
  const stop = Math.floor(Math.max(0, progress) / 4);
  return ROUTE[stop % ROUTE.length];
}

// Pass through the clouds on the way home from orbit and surface after a dive.
const ROUTE: Biome[] = ["meadow", "snow", "sky", "space", "sky", "ocean", "underwater", "ocean", "jungle", "desert", "city"];

export function isBiome(value: string | null): value is Biome {
  return BIOMES.includes(value as Biome);
}

/** Numeric seed for deterministic scenery without storing generated props. */
export function biomeSeed(biome: Biome, progress: number): number {
  let hash = 2166136261;
  for (const ch of biome) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return (hash ^ Math.floor(Math.max(0, progress) / 4)) >>> 0;
}

/** Northern-hemisphere meteorological seasons. */
export function seasonFor(date: Date): Season {
  const m = date.getMonth(); // 0 = Jan
  if (m >= 2 && m <= 4) return "spring";
  if (m >= 5 && m <= 7) return "summer";
  if (m >= 8 && m <= 10) return "autumn";
  return "winter";
}

function hourOf(date: Date): number {
  return date.getHours() + date.getMinutes() / 60;
}

export function dayPhaseFor(date: Date): DayPhase {
  const h = hourOf(date);
  if (h >= 5.5 && h < 7.5) return "dawn";
  if (h >= 7.5 && h < 17.5) return "day";
  if (h >= 17.5 && h < 19.75) return "dusk";
  return "night";
}

/**
 * Where the sun (by day) or moon (by night) sits, as fractions of the sky box:
 * x from 0.12 (rising, left) to 0.88 (setting, right), y = 0 at the top.
 */
export function skyBodyPosition(date: Date): { x: number; y: number; body: "sun" | "moon" } {
  const h = hourOf(date);
  const isDay = h >= 5.5 && h < 19.75;
  // fraction of the way through the sun's (5.5→19.75) or the moon's (19.75→5.5) arc
  const t = isDay ? (h - 5.5) / 14.25 : ((h - 19.75 + 24) % 24) / 9.75;
  const x = 0.12 + 0.76 * t;
  const y = 0.62 - 0.5 * Math.sin(Math.PI * t); // low at the ends, high at noon/midnight
  return { x, y, body: isDay ? "sun" : "moon" };
}

/** Moon phase in [0,1): 0 = new, 0.5 = full. Good to within a day. */
export function moonPhase(date: Date): number {
  const synodic = 29.530588853;
  const knownNew = Date.UTC(2000, 0, 6, 18, 14); // a reference new moon
  const days = (date.getTime() - knownNew) / 86_400_000;
  return (((days % synodic) + synodic) % synodic) / synodic;
}

// --- colors ------------------------------------------------------------------

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** Linear blend of two #rrggbb colors; t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

export type Palette = {
  far: string; // distant hills
  mid: string; // middle hills
  grass: string; // the grassy lip on the front road
  dirt: string; // the front road body
  canopy: string[]; // tree tops
  trunk: string;
  accent: string; // UI accent for this season
  accentInk: string; // text on accent
  particle: string[]; // falling leaves / petals / snow
};

export const SEASON_PALETTES: Record<Season, Palette> = {
  spring: {
    far: "#b8d9b0",
    mid: "#8ccb7e",
    grass: "#6fbf5e",
    dirt: "#b08463",
    canopy: ["#f6a8c6", "#f9c4d8", "#ee8fb3"],
    trunk: "#8a5a44",
    accent: "#e0628e",
    accentInk: "#ffffff",
    particle: ["#f9c4d8", "#f6a8c6", "#ffffff"],
  },
  summer: {
    far: "#9fce8c",
    mid: "#6db85b",
    grass: "#4fa847",
    dirt: "#a07a52",
    canopy: ["#3f9a46", "#58b04f", "#2f8a43"],
    trunk: "#7a5236",
    accent: "#2f9e6e",
    accentInk: "#ffffff",
    particle: ["#fff7c2", "#ffffff", "#e8f7b0"],
  },
  autumn: {
    far: "#e2cf9e",
    mid: "#d6b25f",
    grass: "#a9a948",
    dirt: "#9c6b43",
    canopy: ["#e8833a", "#d2553f", "#f2b83b"],
    trunk: "#6e4630",
    accent: "#e0703a",
    accentInk: "#ffffff",
    particle: ["#e8833a", "#d2553f", "#f2b83b"],
  },
  winter: {
    far: "#dfe8f3",
    mid: "#cbd9ea",
    grass: "#ffffff",
    dirt: "#8c7b70",
    canopy: ["#2f6b5a", "#3a7a66", "#285d4f"],
    trunk: "#5e4a3e",
    accent: "#4a7fd4",
    accentInk: "#ffffff",
    particle: ["#ffffff", "#f0f6ff", "#e3eefc"],
  },
};

export const SKY: Record<DayPhase, { top: string; bottom: string }> = {
  dawn: { top: "#8fb3e6", bottom: "#fbcfae" },
  day: { top: "#72c2f1", bottom: "#d9f1fb" },
  dusk: { top: "#4a58a3", bottom: "#f3a27c" },
  night: { top: "#0d173a", bottom: "#2d3d76" },
};

/** Landscape colors shaded for the time of day (dusk/dawn warm, night dark). */
export function shadeForPhase(color: string, phase: DayPhase): string {
  if (phase === "night") return mix(color, "#16204a", 0.62);
  if (phase === "dusk") return mix(color, "#f29a74", 0.16);
  if (phase === "dawn") return mix(color, "#f6b48e", 0.1);
  return color;
}

// --- hills ----------------------------------------------------------------------

export type HillSpec = {
  tileW: number; // px; the surface repeats exactly every tileW
  base: number; // mean surface height as a fraction of the layer height (from top)
  waves: { k: number; a: number; phase: number }[]; // k = whole cycles per tile → seamless
};

export const HILLS = {
  far: { tileW: 1400, base: 0.34, waves: [{ k: 1, a: 0.16, phase: 0.6 }, { k: 3, a: 0.07, phase: 2.1 }] },
  mid: { tileW: 1000, base: 0.38, waves: [{ k: 2, a: 0.14, phase: 1.3 }, { k: 5, a: 0.04, phase: 0.2 }] },
  road: { tileW: 900, base: 0.36, waves: [{ k: 2, a: 0.1, phase: 0.4 }, { k: 3, a: 0.05, phase: 2.6 }] },
} satisfies Record<string, HillSpec>;

/** Surface height (px from the layer's top) at horizontal position x (any real x). */
export function surfaceY(spec: HillSpec, x: number, height: number): number {
  let f = spec.base;
  for (const w of spec.waves) f += w.a * Math.sin((2 * Math.PI * w.k * x) / spec.tileW + w.phase);
  return f * height;
}

/** Closed SVG path for one tile of a hill layer. */
export function hillPath(spec: HillSpec, height: number, step = 12): string {
  let d = `M0 ${height} L0 ${surfaceY(spec, 0, height).toFixed(1)}`;
  for (let x = step; x <= spec.tileW; x += step) d += ` L${x} ${surfaceY(spec, x, height).toFixed(1)}`;
  return `${d} L${spec.tileW} ${height} Z`;
}

/** Open SVG path tracing just the surface (for the grass lip on the road). */
export function surfacePath(spec: HillSpec, height: number, step = 12): string {
  let d = `M0 ${surfaceY(spec, 0, height).toFixed(1)}`;
  for (let x = step; x <= spec.tileW; x += step) d += ` L${x} ${surfaceY(spec, x, height).toFixed(1)}`;
  return d;
}

/** Deterministic PRNG so decorations are stable across renders. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- "hotness" -----------------------------------------------------------------

/** Heat in [0,1]: how well the player is doing right now. Drives world effects. */
export const HEAT_START = 0.4;

export function nextHeat(heat: number, outcome: "correct" | "correct_retry" | "wrong" | "miss" | "skip"): number {
  switch (outcome) {
    case "correct":
      return heat + (1 - heat) * 0.34;
    case "correct_retry":
      return heat + (1 - heat) * 0.18;
    case "wrong":
      return heat;
    case "miss":
      return heat * 0.6;
    case "skip":
      return heat * 0.88;
  }
}

export type HeatLevel = "chilly" | "mild" | "warm" | "hot" | "blazing";

export function heatLevel(heat: number): HeatLevel {
  if (heat < 0.25) return "chilly";
  if (heat < 0.5) return "mild";
  if (heat < 0.72) return "warm";
  if (heat < 0.88) return "hot";
  return "blazing";
}

export type IntensityKey = "TD" | "TS" | "STS" | "TY" | "STY" | "SuperTY";

export interface IntensityLevel {
  key: IntensityKey;
  label: string;
  en: string;
  abbr: string;
  minKt: number;
  color: string;
  soft: string;
  textOnColor: string;
}

/** CMA operational intensity classes, approximated on IBTrACS USA_WIND (kt). */
export const INTENSITY_LEVELS: IntensityLevel[] = [
  { key: "TD", label: "热带低压", en: "Tropical Depression", abbr: "TD", minKt: 0, color: "#7097a7", soft: "#e6eef1", textOnColor: "#0d2029" },
  { key: "TS", label: "热带风暴", en: "Tropical Storm", abbr: "TS", minKt: 34, color: "#43a49e", soft: "#e0f1ef", textOnColor: "#08211f" },
  { key: "STS", label: "强热带风暴", en: "Severe Tropical Storm", abbr: "STS", minKt: 48, color: "#83b278", soft: "#ecf3e7", textOnColor: "#11220d" },
  { key: "TY", label: "台风", en: "Typhoon", abbr: "TY", minKt: 64, color: "#d8ab48", soft: "#f7f0dc", textOnColor: "#2b2007" },
  { key: "STY", label: "强台风", en: "Severe Typhoon", abbr: "STY", minKt: 81, color: "#e68a48", soft: "#faebdf", textOnColor: "#2d1608" },
  { key: "SuperTY", label: "超强台风", en: "Super Typhoon", abbr: "SuperTY", minKt: 100, color: "#db4b49", soft: "#f8e2e2", textOnColor: "#fff5ee" },
];

export const INTENSITY_BY_KEY: Record<IntensityKey, IntensityLevel> = INTENSITY_LEVELS.reduce(
  (acc, level) => {
    acc[level.key] = level;
    return acc;
  },
  {} as Record<IntensityKey, IntensityLevel>
);

export function intensityOf(windKt: number): IntensityLevel {
  let result = INTENSITY_LEVELS[0];
  for (const level of INTENSITY_LEVELS) {
    if (windKt >= level.minKt) result = level;
  }
  return result;
}

export const RI_BAND_COLORS = ["#f6ca62", "#f5a34a", "#ee7648", "#e24647"];
export const RI_BAND_INK = ["#986a14", "#a35b18", "#b44725", "#b33037"];

export interface RiBand {
  index: number;
  min: number;
  max: number | null;
  color: string;
  label: string;
  rangeLabel: string;
}

export function riBands(threshold: number): RiBand[] {
  return [0, 1, 2, 3].map((index) => {
    const min = threshold + index * 10;
    const max = index === 3 ? null : min + 10;
    return {
      index,
      min,
      max,
      color: RI_BAND_COLORS[index],
      label: max === null ? "≥ " + min + " kt" : min + "–" + (max - 1) + " kt",
      rangeLabel: max === null ? "≥" + min : min + "–" + (max - 1),
    };
  });
}

export function riColor(delta: number, threshold: number): string {
  const bands = riBands(threshold);
  for (const band of bands) {
    if (band.max === null || delta < band.max) return band.color;
  }
  return bands[bands.length - 1].color;
}

export function riInkColor(delta: number, threshold: number): string {
  const bands = riBands(threshold);
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i];
    if (band.max === null || delta < band.max) return RI_BAND_INK[i];
  }
  return RI_BAND_INK[RI_BAND_INK.length - 1];
}

export const DENSITY_STOPS = ["#2d7f85", "#58b09e", "#b6cd73", "#f2c75b", "#ef8948", "#df4649"];

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * k));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

export function densityColor(count: number, max: number): string {
  if (count <= 0 || max <= 0) return DENSITY_STOPS[0];
  const t = Math.sqrt(Math.min(1, count / max));
  const segments = DENSITY_STOPS.length - 1;
  const pos = Math.min(segments - 0.0001, t * segments);
  const idx = Math.floor(pos);
  return mixHex(DENSITY_STOPS[idx], DENSITY_STOPS[idx + 1], pos - idx);
}

export function densityGradient(): string {
  return "linear-gradient(90deg, " + DENSITY_STOPS.map((c, i) => c + " " + ((i / (DENSITY_STOPS.length - 1)) * 100).toFixed(0) + "%").join(", ") + ")";
}

export const CHART_COLORS = {
  ink: "#10222d",
  teal: "#235b66",
  tealSoft: "#7fb3b2",
  coral: "#e65f43",
  coralSoft: "#f3a08c",
  gold: "#d8ab48",
  paper: "#f8f5ee",
  line: "#dcd5c7",
};

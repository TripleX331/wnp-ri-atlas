import rawEnv from "../data/env_climatology.json";
import type { RiWindow } from "./data";

export interface EnvMeta {
  source: string;
  baseline: string;
  units: { sst: string; shear: string; rh: string };
  definition: Record<string, string>;
  caveat: string;
  generated: string;
  sources: string[];
  notes: string;
}

export interface EnvMonth {
  sst: number[][];
  shear: number[][];
  rh: number[][];
}

export interface EnvDataset {
  meta: EnvMeta;
  lat: number[];
  lon: number[];
  months: Record<string, EnvMonth>;
}

export const ENV = rawEnv as unknown as EnvDataset;

export interface EnvSample {
  sst: number;
  shear: number;
  rh: number;
}

/** Nearest 2.5-degree grid box of the 1991-2020 monthly climatology. */
export function sampleEnv(lat: number, lon: number, month: number): EnvSample | null {
  const key = String(Math.max(1, Math.min(12, Math.round(month))));
  const monthData = ENV.months[key];
  if (!monthData) return null;
  const latIdx = Math.max(0, Math.min(ENV.lat.length - 1, Math.round((lat - ENV.lat[0]) / 2.5)));
  const lonIdx = Math.max(0, Math.min(ENV.lon.length - 1, Math.round((lon - ENV.lon[0]) / 2.5)));
  const rowSst = monthData.sst[latIdx];
  const rowShear = monthData.shear[latIdx];
  const rowRh = monthData.rh[latIdx];
  if (!rowSst || !rowShear || !rowRh) return null;
  return { sst: rowSst[lonIdx], shear: rowShear[lonIdx], rh: rowRh[lonIdx] };
}

export interface EnvMeans {
  sst: number;
  shear: number;
  rh: number;
  n: number;
}

export function meanEnvForWindows(windows: RiWindow[], isRi: (w: RiWindow) => boolean): { ri: EnvMeans; nonRi: EnvMeans } {
  const acc = {
    ri: { sst: 0, shear: 0, rh: 0, n: 0 },
    nonRi: { sst: 0, shear: 0, rh: 0, n: 0 },
  };
  for (const w of windows) {
    const s = sampleEnv(w.lat, w.lon, w.month);
    if (!s) continue;
    const target = isRi(w) ? acc.ri : acc.nonRi;
    target.sst += s.sst;
    target.shear += s.shear;
    target.rh += s.rh;
    target.n += 1;
  }
  const finish = (v: { sst: number; shear: number; rh: number; n: number }): EnvMeans =>
    v.n
      ? { sst: v.sst / v.n, shear: v.shear / v.n, rh: v.rh / v.n, n: v.n }
      : { sst: 0, shear: 0, rh: 0, n: 0 };
  return { ri: finish(acc.ri), nonRi: finish(acc.nonRi) };
}

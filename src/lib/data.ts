import rawTracks from "../data/tracks.json";
import rawBasemap from "../data/basemap.json";
import { intensityOf, type IntensityKey, type IntensityLevel } from "./theme";
import { DAY_MS } from "./format";

export const YEAR_MIN = 1980;
export const YEAR_MAX = 2025;
export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const THRESHOLD_MIN = 20;
export const THRESHOLD_MAX = 60;
export const THRESHOLD_STEP = 5;
export const DEFAULT_THRESHOLD = 30;
export const THRESHOLD_PRESETS = [25, 30, 35, 40];

export const DOMAIN = { lonMin: 95, lonMax: 180, latMin: 0, latMax: 55 } as const;

export interface TrackPoint {
  ts: number;
  lat: number;
  lon: number;
  wind: number;
  delta24: number | null;
}

export interface Track {
  id: string;
  name: string;
  season: number;
  maxWind: number;
  points: TrackPoint[];
  startTs: number;
  endTs: number;
}

export interface RiWindow {
  stormId: string;
  stormName: string;
  season: number;
  ts: number;
  endTs: number;
  lat: number;
  lon: number;
  endLat: number;
  endLon: number;
  initialWind: number;
  finalWind: number;
  delta: number;
  initialCat: IntensityKey;
  finalCat: IntensityKey;
  month: number;
  year: number;
}

export interface RiEvent extends RiWindow {
  id: string;
  startTs: number;
  groupSize: number;
}

interface RawTracksFile {
  meta: {
    dataset: string;
    source: string;
    sourceUrl: string;
    downloadUrl: string;
    release: string;
    retrieved: string;
    period: [number, number];
    domain: { lon: [number, number]; lat: [number, number] };
    windSource: string;
    natures: string[];
    timeStandard: string;
    stormCount: number;
    pointCount: number;
    windowCount: number;
    baselineThresholdKt: number;
    baselineEvents: number;
    baselineStormCount: number;
    thresholds: Record<string, { events: number; storms: number; windows: number }>;
  };
  storms: Array<{
    id: string;
    name: string;
    season: number;
    maxWind: number;
    points: Array<[number, number, number, number]>;
  }>;
}

export interface BasemapPolygon {
  type: "Feature";
  properties: Record<string, unknown>;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
}

export interface BasemapFile {
  meta: Record<string, unknown>;
  land: { type: "FeatureCollection"; features: BasemapPolygon[] };
  boundaries?: { type: "FeatureCollection"; features: Array<{ type: "Feature"; properties: Record<string, unknown>; geometry: unknown }> };
}

const raw = rawTracks as unknown as RawTracksFile;
export const TRACK_META = raw.meta;
const rawBase = rawBasemap as unknown as BasemapFile;

function reverseRing(ring: number[][]): number[][] {
  return [...ring].reverse();
}

// Natural Earth source rings follow RFC 7946 (counter-clockwise exterior rings).
// d3-geo requires clockwise exterior rings for polygons smaller than a hemisphere,
// so reverse each ring once at load time; the source file stays RFC 7946 compliant.
const d3LandFeatures: BasemapPolygon[] = rawBase.land.features.map((feature) => {
  const geometry = feature.geometry;
  if (geometry.type === "Polygon") {
    return { ...feature, geometry: { type: "Polygon", coordinates: (geometry.coordinates as number[][][]).map(reverseRing) } };
  }
  return {
    ...feature,
    geometry: { type: "MultiPolygon", coordinates: (geometry.coordinates as number[][][][]).map((poly) => poly.map(reverseRing)) },
  };
});

export const BASEMAP: BasemapFile = { ...rawBase, land: { type: "FeatureCollection", features: d3LandFeatures } };

function utcMonth(ts: number): number {
  return new Date(ts).getUTCMonth() + 1;
}

function utcYear(ts: number): number {
  return new Date(ts).getUTCFullYear();
}

export const TRACKS: Track[] = [];
export const TRACK_BY_ID: Record<string, Track> = {};
export const ALL_WINDOWS: RiWindow[] = [];

for (const rawStorm of raw.storms) {
  const points: TrackPoint[] = rawStorm.points.map((p) => ({ ts: p[0], lat: p[1], lon: p[2], wind: p[3], delta24: null }));
  const byTime = new Map<number, TrackPoint>();
  for (const p of points) byTime.set(p.ts, p);
  for (const p of points) {
    const q = byTime.get(p.ts + DAY_MS);
    if (!q) continue;
    p.delta24 = q.wind - p.wind;
    ALL_WINDOWS.push({
      stormId: rawStorm.id,
      stormName: rawStorm.name,
      season: rawStorm.season,
      ts: p.ts,
      endTs: q.ts,
      lat: p.lat,
      lon: p.lon,
      endLat: q.lat,
      endLon: q.lon,
      initialWind: p.wind,
      finalWind: q.wind,
      delta: q.wind - p.wind,
      initialCat: intensityOf(p.wind).key,
      finalCat: intensityOf(q.wind).key,
      month: utcMonth(p.ts),
      year: utcYear(p.ts),
    });
  }
  const track: Track = {
    id: rawStorm.id,
    name: rawStorm.name,
    season: rawStorm.season,
    maxWind: rawStorm.maxWind,
    points,
    startTs: points.length ? points[0].ts : 0,
    endTs: points.length ? points[points.length - 1].ts : 0,
  };
  TRACKS.push(track);
  TRACK_BY_ID[track.id] = track;
}

ALL_WINDOWS.sort((a, b) => a.ts - b.ts || a.stormId.localeCompare(b.stormId));

export const POPULAR_STORM_IDS = [
  "2013306N07162", // HAIYAN 2013
  "2019278N16165", // HAGIBIS 2019
  "2018250N12170", // MANGKHUT 2018
  "2022264N17132", // NORU 2022
  "2021346N05145", // RAI 2021
];

export function stormById(id: string): Track | undefined {
  return TRACK_BY_ID[id];
}

/**
 * Group qualifying 24h windows into RI episodes.
 * Consecutive qualifying windows whose start times are <= 24h apart are merged.
 * The representative window is the one with the largest delta (earliest on ties).
 */
export function extractEvents(windows: RiWindow[], threshold: number): RiEvent[] {
  const byStorm = new Map<string, RiWindow[]>();
  for (const w of windows) {
    if (w.delta < threshold) continue;
    const list = byStorm.get(w.stormId);
    if (list) list.push(w);
    else byStorm.set(w.stormId, [w]);
  }
  const events: RiEvent[] = [];
  for (const list of byStorm.values()) {
    list.sort((a, b) => a.ts - b.ts);
    let group: RiWindow[] = [];
    const flush = () => {
      if (!group.length) return;
      let rep = group[0];
      for (let i = 1; i < group.length; i++) {
        if (group[i].delta > rep.delta) rep = group[i];
      }
      events.push({ ...rep, id: rep.stormId + "-" + rep.ts, startTs: rep.ts, groupSize: group.length });
      group = [];
    };
    for (const w of list) {
      if (group.length && w.ts - group[group.length - 1].ts > DAY_MS) flush();
      group.push(w);
    }
    flush();
  }
  events.sort((a, b) => b.ts - a.ts || b.delta - a.delta);
  return events;
}

export function eventStartMonth(event: RiEvent): number {
  return event.month;
}

export function intensityOfWind(wind: number): IntensityLevel {
  return intensityOf(wind);
}

export function sortEventsByTime(events: RiEvent[], direction: "asc" | "desc" = "desc"): RiEvent[] {
  const dir = direction === "asc" ? 1 : -1;
  return [...events].sort((a, b) => dir * (a.ts - b.ts) || b.delta - a.delta);
}

export function topHotspot(events: RiEvent[], binSize = 5): { lonMin: number; latMin: number; count: number } | null {
  if (!events.length) return null;
  const map = new Map<string, { lonMin: number; latMin: number; count: number }>();
  for (const e of events) {
    const lonMin = Math.floor(e.lon / binSize) * binSize;
    const latMin = Math.floor(e.lat / binSize) * binSize;
    const key = lonMin + "," + latMin;
    const item = map.get(key);
    if (item) item.count += 1;
    else map.set(key, { lonMin, latMin, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.latMin - b.latMin)[0] ?? null;
}

export function describeHotspot(hotspot: { lonMin: number; latMin: number; count: number }, binSize = 5): string {
  const e = hotspot.lonMin + binSize;
  const n = hotspot.latMin + binSize;
  if (hotspot.lonMin >= 120 && hotspot.lonMin < 140 && hotspot.latMin >= 5 && hotspot.latMin < 25) {
    return "菲律宾以东洋面";
  }
  if (hotspot.lonMin >= 105 && hotspot.lonMin < 120 && hotspot.latMin >= 5 && hotspot.latMin < 25) {
    return "南海海域";
  }
  if (hotspot.lonMin >= 140 && hotspot.lonMin < 160 && hotspot.latMin >= 5 && hotspot.latMin < 30) {
    return "关岛附近洋面";
  }
  if (hotspot.lonMin >= 120 && hotspot.lonMin < 135 && hotspot.latMin >= 25) {
    return "台湾以东洋面";
  }
  return hotspot.lonMin + "–" + e + "°E · " + hotspot.latMin + "–" + n + "°N";
}

import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import { geoEquirectangular, geoPath, type GeoProjection } from "d3-geo";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { ArrowUpRight, Crosshair, LayoutGrid, Maximize2, Minimize2, Minus, Plus, RotateCcw, Route, X } from "lucide-react";
import { FloatingTip } from "./Tooltip";
import { Segmented } from "./Segmented";
import { useSize } from "../hooks/useSize";
import { BASEMAP, DOMAIN, TRACK_BY_ID, type RiEvent, type Track, type TrackPoint } from "../lib/data";
import { densityColor, densityGradient, riBands, riColor } from "../lib/theme";
import { fmtDateTime, fmtEventEnd, fmtInt, fmtLatLon, fmtMs, fmtSigned } from "../lib/format";

const VIEW = { lonMin: 92, lonMax: 180, latMin: -3, latMax: 53 };
const GRID_CELL = 26;
const CELL_SIZE = 2.5;
const LON_BINS = 34;
const LAT_BINS = 22;
const POINT_HIT_RADIUS = 11;
const EVENT_HIT_RADIUS = 13;

const PLACE_LABELS: Array<{ zh: string; en?: string; lon: number; lat: number; kind: "country" | "sea" | "small" | "ocean" }> = [
  { zh: "中国", en: "CHINA", lon: 103.6, lat: 35.0, kind: "country" },
  { zh: "菲律宾", en: "PHILIPPINES", lon: 122.6, lat: 12.3, kind: "country" },
  { zh: "日本", en: "JAPAN", lon: 138.2, lat: 36.5, kind: "country" },
  { zh: "越南", en: "VIETNAM", lon: 107.2, lat: 16.0, kind: "country" },
  { zh: "台湾", lon: 121.15, lat: 23.75, kind: "small" },
  { zh: "关岛", lon: 145.4, lat: 12.4, kind: "small" },
  { zh: "南海", en: "SOUTH CHINA SEA", lon: 114.2, lat: 14.9, kind: "sea" },
  { zh: "菲律宾海", en: "PHILIPPINE SEA", lon: 132.4, lat: 19.6, kind: "sea" },
  { zh: "西北太平洋", en: "WESTERN NORTH PACIFIC", lon: 152.5, lat: 39.5, kind: "ocean" },
];

type MapMode = "paths" | "density";

interface HoverEvent {
  kind: "event";
  event: RiEvent;
  clientX: number;
  clientY: number;
}
interface HoverPoint {
  kind: "point";
  storm: Track;
  point: TrackPoint;
  clientX: number;
  clientY: number;
  bx: number;
  by: number;
}
interface HoverCell {
  kind: "cell";
  cell: DensityCell;
  clientX: number;
  clientY: number;
}
type MapHover = HoverEvent | HoverPoint | HoverCell | null;

interface DisplayTrack {
  storm: Track;
  segments: TrackPoint[][];
}
interface TrackPathItem {
  id: string;
  stormId: string;
  d: string;
  kind: "background" | "ri" | "focus";
}
interface PointHit {
  storm: Track;
  point: TrackPoint;
  x: number;
  y: number;
}
interface DensityCell {
  key: string;
  lonMin: number;
  latMin: number;
  count: number;
  names: string[];
  color: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function markerRadius(delta: number, threshold: number, compact = false): number {
  const raw = 2.6 + Math.min(2.3, Math.max(0, delta - threshold) * 0.045);
  return compact ? Math.max(1.9, raw * 0.7) : raw;
}

function project(proj: GeoProjection, lon: number, lat: number): [number, number] | null {
  const p = proj([lon, lat]);
  return p ? [p[0], p[1]] : null;
}

function MapOverlay({
  className,
  children,
  clearHover,
}: {
  className: string;
  children: ReactNode;
  clearHover: () => void;
}) {
  const stopPointer = (e: ReactPointerEvent<HTMLDivElement>) => e.stopPropagation();
  const stopWheel = (e: ReactWheelEvent<HTMLDivElement>) => e.stopPropagation();
  return (
    <div
      className={"map-overlay " + className}
      data-map-overlay="true"
      onPointerDown={stopPointer}
      onPointerUp={stopPointer}
      onPointerMove={stopPointer}
      onPointerEnter={clearHover}
      onWheel={stopWheel}
    >
      {children}
    </div>
  );
}

interface MapViewProps {
  storms: Track[];
  events: RiEvent[];
  threshold: number;
  months: number[];
  selectedEventId: string | null;
  focusStormId: string | null;
  resetKey: string;
  onSelectEvent: (id: string | null) => void;
  onOpenDossier: (id: string) => void;
  onResetFilters: () => void;
}

export function MapView({
  storms,
  events,
  threshold,
  months,
  selectedEventId,
  focusStormId,
  resetKey,
  onSelectEvent,
  onOpenDossier,
  onResetFilters,
}: MapViewProps) {
  const [mode, setMode] = useState<MapMode>("paths");
  const [showAllTracks, setShowAllTracks] = useState<boolean>(() => (typeof window === "undefined" ? true : window.innerWidth > 760));
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity);
  const [hover, setHover] = useState<MapHover>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const [surfaceRef, size] = useSize<HTMLDivElement>();
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const draggingRef = useRef(false);
  const pointerDownRef = useRef<{ x: number; y: number; t: number } | null>(null);

  const ready = size.width > 40 && size.height > 40;
  const compact = size.width > 0 && size.width < 620;
  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;
  const activeFocusStormId = selectedEvent?.stormId ?? focusStormId ?? null;
  const riStormCount = useMemo(() => new Set(events.map((e) => e.stormId)).size, [events]);
  const allMonths = months.length === 12;

  const projection = useMemo(() => {
    if (!ready) return null;
    const padY = Math.max(14, size.height * 0.054);
    const latSpan = ((VIEW.latMax - VIEW.latMin) * Math.PI) / 180;
    const scale = (size.height - 2 * padY) / latSpan;
    return geoEquirectangular()
      .scale(scale)
      .translate([size.width / 2, size.height / 2])
      .center([(VIEW.lonMin + VIEW.lonMax) / 2, (VIEW.latMin + VIEW.latMax) / 2]);
  }, [ready, size.width, size.height]);

  const base = useMemo(() => {
    if (!projection) {
      return {
        landPath: "",
        boundaryPath: "",
        gridLines: [] as Array<{ id: string; x1: number; y1: number; x2: number; y2: number }>,
        gridLabels: [] as Array<{ id: string; text: string; x: number; y: number; anchor: "start" | "middle" | "end" }>,
        placeLabels: [] as Array<{ id: string; zh: string; en?: string; kind: string; x: number; y: number }>,
      };
    }
    const pathGen = geoPath(projection);
    const landPath = pathGen(BASEMAP.land as unknown as Parameters<typeof pathGen>[0]) ?? "";
    const boundaryPath = BASEMAP.boundaries
      ? pathGen(BASEMAP.boundaries as unknown as Parameters<typeof pathGen>[0]) ?? ""
      : "";
    const gridLines: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];
    const gridLabels: Array<{ id: string; text: string; x: number; y: number; anchor: "start" | "middle" | "end" }> = [];
    for (let lon = 100; lon <= 180; lon += 10) {
      const a = project(projection, lon, 0);
      const b = project(projection, lon, 55);
      if (a && b) gridLines.push({ id: "lon" + lon, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      const lp = project(projection, lon, -1.6);
      if (lp) gridLabels.push({ id: "glon" + lon, text: lon + "°E", x: lp[0], y: lp[1] + 12, anchor: "middle" });
    }
    for (let lat = 0; lat <= 50; lat += 10) {
      const a = project(projection, 95, lat);
      const b = project(projection, 180, lat);
      if (a && b) gridLines.push({ id: "lat" + lat, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      const lp = project(projection, 93.4, lat);
      if (lp) gridLabels.push({ id: "glat" + lat, text: lat === 0 ? "0°" : lat + "°N", x: lp[0] - 4, y: lp[1] + 3, anchor: "end" });
    }
    const placeLabels = PLACE_LABELS.map((item, index) => {
      const p = project(projection, item.lon, item.lat);
      return p ? { id: "place" + index, zh: item.zh, en: item.en, kind: item.kind, x: p[0], y: p[1] } : null;
    }).filter(Boolean) as Array<{ id: string; zh: string; en?: string; kind: string; x: number; y: number }>;
    return { landPath, boundaryPath, gridLines, gridLabels, placeLabels };
  }, [projection]);

  const display = useMemo<DisplayTrack[]>(() => {
    const monthSet = new Set(months);
    return storms.map((storm) => {
      const isFocus = storm.id === activeFocusStormId;
      if (allMonths || isFocus) return { storm, segments: [storm.points] };
      const segments: TrackPoint[][] = [];
      let current: TrackPoint[] = [];
      for (const p of storm.points) {
        const m = new Date(p.ts).getUTCMonth() + 1;
        if (monthSet.has(m)) {
          current.push(p);
        } else if (current.length) {
          segments.push(current);
          current = [];
        }
      }
      if (current.length) segments.push(current);
      return { storm, segments };
    });
  }, [storms, months, allMonths, activeFocusStormId]);

  const trackPaths = useMemo<TrackPathItem[]>(() => {
    if (!projection) return [];
    const riStormIds = new Set(events.map((e) => e.stormId));
    const items: TrackPathItem[] = [];
    for (const { storm, segments } of display) {
      const isRi = riStormIds.has(storm.id);
      const isFocus = storm.id === activeFocusStormId;
      if (!isFocus && !isRi && !showAllTracks) continue;
      const kind: TrackPathItem["kind"] = isFocus ? "focus" : isRi ? "ri" : "background";
      let segIndex = 0;
      for (const seg of segments) {
        if (seg.length < 2) continue;
        let d = "";
        for (const p of seg) {
          const pt = project(projection, p.lon, p.lat);
          if (!pt) continue;
          d += (d ? " L" : "M") + pt[0].toFixed(1) + " " + pt[1].toFixed(1);
        }
        if (d) items.push({ id: storm.id + "_" + segIndex, stormId: storm.id, d, kind });
        segIndex += 1;
      }
    }
    return items;
  }, [display, projection, events, showAllTracks, activeFocusStormId]);

  const backgroundPaths = useMemo(() => trackPaths.filter((p) => p.kind === "background"), [trackPaths]);
  const riPaths = useMemo(() => trackPaths.filter((p) => p.kind === "ri"), [trackPaths]);
  const focusPaths = useMemo(() => trackPaths.filter((p) => p.kind === "focus"), [trackPaths]);

  const selectedSegment = useMemo(() => {
    if (!projection || !selectedEvent || mode !== "paths") return null;
    const storm = TRACK_BY_ID[selectedEvent.stormId];
    if (!storm) return null;
    const pts = storm.points.filter((p) => p.ts >= selectedEvent.startTs && p.ts <= selectedEvent.endTs);
    if (pts.length < 2) return null;
    let d = "";
    for (const p of pts) {
      const pt = project(projection, p.lon, p.lat);
      if (!pt) continue;
      d += (d ? " L" : "M") + pt[0].toFixed(1) + " " + pt[1].toFixed(1);
    }
    return d || null;
  }, [projection, selectedEvent, mode]);

  const selectedEnd = useMemo(() => {
    if (!projection || !selectedEvent) return null;
    return project(projection, selectedEvent.endLon, selectedEvent.endLat);
  }, [projection, selectedEvent]);

  const markerData = useMemo(() => {
    if (!projection) return { sorted: [] as RiEvent[], pos: new Map<string, { x: number; y: number }>() };
    const pos = new Map<string, { x: number; y: number }>();
    const sorted = [...events].sort((a, b) => a.delta - b.delta || a.ts - b.ts);
    for (const e of sorted) {
      const p = project(projection, e.lon, e.lat);
      if (p) pos.set(e.id, { x: p[0], y: p[1] });
    }
    return { sorted, pos };
  }, [events, projection]);

  const pointIndex = useMemo(() => {
    const cells = new Map<string, PointHit[]>();
    if (!projection) return cells;
    for (const { storm, segments } of display) {
      for (const seg of segments) {
        for (const point of seg) {
          const p = project(projection, point.lon, point.lat);
          if (!p) continue;
          const key = Math.floor(p[0] / GRID_CELL) + ":" + Math.floor(p[1] / GRID_CELL);
          const hit: PointHit = { storm, point, x: p[0], y: p[1] };
          const list = cells.get(key);
          if (list) list.push(hit);
          else cells.set(key, [hit]);
        }
      }
    }
    return cells;
  }, [display, projection]);

  const density = useMemo(() => {
    const cells: DensityCell[] = [];
    const lookup = new Map<string, DensityCell>();
    if (!projection || !events.length) return { cells, lookup, max: 0 };
    const raw = new Map<string, { lonIdx: number; latIdx: number; count: number; names: Map<string, number> }>();
    for (const e of events) {
      const lonIdx = Math.min(LON_BINS - 1, Math.max(0, Math.floor((e.lon - DOMAIN.lonMin) / CELL_SIZE)));
      const latIdx = Math.min(LAT_BINS - 1, Math.max(0, Math.floor((e.lat - DOMAIN.latMin) / CELL_SIZE)));
      const key = lonIdx + ":" + latIdx;
      const item = raw.get(key);
      if (item) {
        item.count += 1;
        item.names.set(e.stormName, (item.names.get(e.stormName) ?? 0) + 1);
      } else {
        raw.set(key, { lonIdx, latIdx, count: 1, names: new Map([[e.stormName, 1]]) });
      }
    }
    let max = 0;
    for (const item of raw.values()) max = Math.max(max, item.count);
    for (const [key, item] of raw.entries()) {
      const lonMin = DOMAIN.lonMin + item.lonIdx * CELL_SIZE;
      const latMin = DOMAIN.latMin + item.latIdx * CELL_SIZE;
      const a = project(projection, lonMin, latMin + CELL_SIZE);
      const b = project(projection, lonMin + CELL_SIZE, latMin);
      if (!a || !b) continue;
      const x0 = Math.min(a[0], b[0]);
      const x1 = Math.max(a[0], b[0]);
      const y0 = Math.min(a[1], b[1]);
      const y1 = Math.max(a[1], b[1]);
      const names = [...item.names.entries()].sort((a, b) => b[1] - a[1]).map((n) => n[0]);
      const cell: DensityCell = { key, lonMin, latMin, count: item.count, names, color: densityColor(item.count, max), x0, y0, x1, y1 };
      cells.push(cell);
      lookup.set(key, cell);
    }
    cells.sort((a, b) => a.count - b.count);
    return { cells, lookup, max };
  }, [events, projection]);

  // Attach d3-zoom to the map surface.
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el || !ready) return;
    const z = zoom<HTMLDivElement, unknown>()
      .scaleExtent([1, 6])
      .extent([[0, 0], [size.width, size.height]])
      .translateExtent([[0, 0], [size.width, size.height]])
      .filter((event: Event) => {
        const target = event.target as Element | null;
        if (target && typeof target.closest === "function" && target.closest("[data-map-overlay]")) return false;
        if (event.type === "wheel") return true;
        return (event as MouseEvent).button === 0;
      })
      .on("start", () => {
        draggingRef.current = true;
        setHover(null);
      })
      .on("zoom", (event) => {
        setTransform(event.transform);
      })
      .on("end", () => {
        draggingRef.current = false;
      });
    zoomRef.current = z;
    const sel = select(el);
    sel.call(z);
    sel.call(z.transform, zoomIdentity);
    return () => {
      sel.on(".zoom", null);
      zoomRef.current = null;
    };
  }, [ready, size.width, size.height, surfaceRef]);

  // Reset view whenever filters change.
  useEffect(() => {
    setHover(null);
    setTransform(zoomIdentity);
    if (surfaceRef.current && zoomRef.current) {
      select(surfaceRef.current).call(zoomRef.current.transform, zoomIdentity);
    }
  }, [resetKey, surfaceRef]);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === cardRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (cardRef.current) await cardRef.current.requestFullscreen();
    } catch {
      /* fullscreen is optional */
    }
  };

  const clearHover = () => setHover(null);

  const clientToMap = (clientX: number, clientY: number): { mx: number; my: number } | null => {
    const el = surfaceRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      mx: ((clientX - rect.left) * size.width) / rect.width,
      my: ((clientY - rect.top) * size.height) / rect.height,
    };
  };

  const findMarkerAt = (clientX: number, clientY: number): { event: RiEvent; sx: number; sy: number } | null => {
    const p = clientToMap(clientX, clientY);
    if (!p || mode !== "paths") return null;
    let best: { event: RiEvent; sx: number; sy: number } | null = null;
    let bestDist = Infinity;
    for (const e of markerData.sorted) {
      const b = markerData.pos.get(e.id);
      if (!b) continue;
      const sx = b.x * transform.k + transform.x;
      const sy = b.y * transform.k + transform.y;
      const dist = Math.hypot(p.mx - sx, p.my - sy);
      const radius = Math.max(EVENT_HIT_RADIUS, markerRadius(e.delta, threshold, compact) + 5);
      if (dist <= radius && dist < bestDist) {
        bestDist = dist;
        best = { event: e, sx, sy };
      }
    }
    return best;
  };

  const computeHover = (clientX: number, clientY: number): MapHover => {
    const p = clientToMap(clientX, clientY);
    if (!p || !projection) return null;

    if (mode === "density") {
      const basePt = projection.invert ? projection.invert([(p.mx - transform.x) / transform.k, (p.my - transform.y) / transform.k]) : null;
      if (!basePt) return null;
      const lon = basePt[0];
      const lat = basePt[1];
      if (lon < DOMAIN.lonMin || lon > DOMAIN.lonMax || lat < DOMAIN.latMin || lat > DOMAIN.latMax) return null;
      const lonIdx = Math.min(LON_BINS - 1, Math.max(0, Math.floor((lon - DOMAIN.lonMin) / CELL_SIZE)));
      const latIdx = Math.min(LAT_BINS - 1, Math.max(0, Math.floor((lat - DOMAIN.latMin) / CELL_SIZE)));
      const cell = density.lookup.get(lonIdx + ":" + latIdx);
      return cell ? { kind: "cell", cell, clientX, clientY } : null;
    }

    const marker = findMarkerAt(clientX, clientY);
    if (marker) return { kind: "event", event: marker.event, clientX, clientY };

    const bx = (p.mx - transform.x) / transform.k;
    const by = (p.my - transform.y) / transform.k;
    const cx = Math.floor(bx / GRID_CELL);
    const cy = Math.floor(by / GRID_CELL);
    let best: HoverPoint | null = null;
    let bestDist = POINT_HIT_RADIUS + 0.01;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = pointIndex.get(cx + dx + ":" + (cy + dy));
        if (!list) continue;
        for (const hit of list) {
          const sx = hit.x * transform.k + transform.x;
          const sy = hit.y * transform.k + transform.y;
          const dist = Math.hypot(p.mx - sx, p.my - sy);
          if (dist <= POINT_HIT_RADIUS && dist < bestDist) {
            bestDist = dist;
            best = { kind: "point", storm: hit.storm, point: hit.point, clientX, clientY, bx: hit.x, by: hit.y };
          }
        }
      }
    }
    return best;
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) return;
    setHover(computeHover(e.clientX, e.clientY));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointerDownRef.current = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const down = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!down || mode !== "paths") return;
    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (dist > 6 || performance.now() - down.t > 800) return;
    const marker = findMarkerAt(e.clientX, e.clientY);
    if (marker) onSelectEvent(marker.event.id);
    else if (selectedEventId) onSelectEvent(null);
  };

  const zoomBy = (factor: number) => {
    const el = surfaceRef.current;
    if (!el || !zoomRef.current) return;
    setHover(null);
    select(el).call(zoomRef.current.scaleBy, factor);
  };

  const resetView = () => {
    const el = surfaceRef.current;
    setHover(null);
    if (el && zoomRef.current) select(el).call(zoomRef.current.transform, zoomIdentity);
  };

  const zoomed = transform.k > 1.001 || Math.abs(transform.x) > 0.5 || Math.abs(transform.y) > 0.5;
  const canZoomIn = transform.k < 5.999;
  const canZoomOut = transform.k > 1.001;
  const bands = riBands(threshold);
  const surfaceClasses = "map-surface" + (hover?.kind === "event" ? " is-pointer" : "") + (selectedEvent ? " has-selection" : "") + (mode === "density" ? " is-density" : "");
  const emptyState = storms.length === 0 ? "no-storms" : events.length === 0 ? "no-events" : null;

  const transformCss = "translate(" + transform.x + " " + transform.y + ") scale(" + transform.k + ")";

  return (
    <div className={"map-card" + (fullscreen ? " is-fullscreen" : "")} ref={cardRef}>
      <div className="map-card__head">
        <div className="map-card__heading">
          <div className="figure-kicker">
            <span>FIG. 01</span>
            <span className="figure-kicker__line" />
            <span>TRACKS &amp; RI HOTSPOTS</span>
          </div>
          <h2>路径与快速增强位置</h2>
          <p className="map-card__sub">
            {mode === "paths" ? (
              <>
                当前筛选下 <strong>{fmtInt(events.length)}</strong> 次 RI 事件 · 涉及 <strong>{fmtInt(riStormCount)}</strong> 个台风
                <span className="dot-sep">·</span>悬停读取 · 点击标记选中事件
              </>
            ) : (
              <>
                以 2.5° 经纬网格聚合当前 <strong>{fmtInt(events.length)}</strong> 次 RI 事件<span className="dot-sep">·</span>悬停网格读取密度
              </>
            )}
          </p>
        </div>
        <div className="map-card__tools">
          <Segmented
            ariaLabel="地图图层"
            value={mode}
            onChange={(value) => {
              setMode(value);
              setHover(null);
            }}
            options={[
              { value: "paths", label: "路径", icon: <Route size={14} /> },
              { value: "density", label: "密度", icon: <LayoutGrid size={14} /> },
            ]}
          />
          {mode === "paths" ? (
            <label className="track-toggle" title="显示或隐藏当前筛选范围内未发生 RI 的台风路径">
              <input type="checkbox" checked={showAllTracks} onChange={(e) => setShowAllTracks(e.target.checked)} />
              <span className="track-toggle__track" aria-hidden="true">
                <span className="track-toggle__thumb" />
              </span>
              <span>全部路径</span>
            </label>
          ) : null}
          <button type="button" className="map-tool-btn" onClick={toggleFullscreen} aria-label={fullscreen ? "退出全屏" : "全屏查看地图"} title={fullscreen ? "退出全屏" : "全屏查看"}>
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>

      <div
        className={surfaceClasses}
        ref={surfaceRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (!draggingRef.current) setHover(null);
        }}
      >
        {ready && projection ? (
          <svg className="map-svg" width={size.width} height={size.height} viewBox={"0 0 " + size.width + " " + size.height} role="img" aria-label="西北太平洋台风路径与快速增强事件地图。可拖动平移、滚轮缩放，悬停 RI 标记或路径节点查看详情。">
            <defs>
              <linearGradient id="landGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1d4551" />
                <stop offset="100%" stopColor="#11303c" />
              </linearGradient>
              <clipPath id="mapClip">
                <rect x="0" y="0" width={size.width} height={size.height} />
              </clipPath>
              <filter id="coralGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <g clipPath="url(#mapClip)">
              <g transform={transformCss}>
                <path d={base.landPath} fill="url(#landGrad)" stroke="rgba(192,224,219,0.44)" strokeWidth={0.7} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                {base.boundaryPath ? <path d={base.boundaryPath} fill="none" stroke="rgba(192,224,219,0.15)" strokeWidth={0.55} vectorEffect="non-scaling-stroke" /> : null}
                <g className="map-graticule">
                  {base.gridLines.map((line) => (
                    <line key={line.id} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
                  ))}
                </g>
                {mode === "paths" ? (
                  <>
                    {backgroundPaths.map((p) => (
                      <path key={p.id} d={p.d} className="track track--bg" vectorEffect="non-scaling-stroke" />
                    ))}
                    {riPaths.map((p) => (
                      <path key={p.id} d={p.d} className="track track--ri" vectorEffect="non-scaling-stroke" />
                    ))}
                    {focusPaths.map((p) => (
                      <path key={p.id} d={p.d} className="track track--focus" vectorEffect="non-scaling-stroke" />
                    ))}
                    {selectedSegment ? <path d={selectedSegment} className="track-selected" vectorEffect="non-scaling-stroke" filter="url(#coralGlow)" /> : null}
                  </>
                ) : (
                  <>
                    {density.cells.map((cell) => (
                      <rect
                        key={cell.key}
                        x={cell.x0 + 0.35}
                        y={cell.y0 + 0.35}
                        width={Math.max(0, cell.x1 - cell.x0 - 0.7)}
                        height={Math.max(0, cell.y1 - cell.y0 - 0.7)}
                        rx={1.6}
                        fill={cell.color}
                        fillOpacity={0.9}
                      />
                    ))}
                  </>
                )}
              </g>

              <g className="map-labels" aria-hidden="true">
                {base.gridLabels.map((label) => {
                  const x = label.x * transform.k + transform.x;
                  const y = label.y * transform.k + transform.y;
                  if (x < -10 || x > size.width + 10 || y < -4 || y > size.height + 8) return null;
                  return (
                    <text key={label.id} x={x} y={y} textAnchor={label.anchor} className="grid-label">
                      {label.text}
                    </text>
                  );
                })}
                {base.placeLabels.map((label) => {
                  const x = label.x * transform.k + transform.x;
                  const y = label.y * transform.k + transform.y;
                  if (x < -40 || x > size.width + 40 || y < -20 || y > size.height + 20) return null;
                  return (
                    <g key={label.id} transform={"translate(" + x + " " + y + ")"} className={"place-label place-label--" + label.kind}>
                      <text textAnchor="middle" className="place-label__zh">
                        {label.zh}
                      </text>
                      {label.en ? (
                        <text textAnchor="middle" y={label.kind === "sea" || label.kind === "ocean" ? 12 : 10} className="place-label__en">
                          {label.en}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </g>

              {mode === "paths" ? (
                <g className="map-markers" clipPath="url(#mapClip)" pointerEvents="none">
                  {selectedEnd ? (
                    <g transform={"translate(" + (selectedEnd[0] * transform.k + transform.x) + " " + (selectedEnd[1] * transform.k + transform.y) + ")"}>
                      <circle r={7} fill="rgba(11,29,40,0.55)" stroke="rgba(255,246,232,0.5)" strokeWidth={1} />
                      <circle r={3.2} fill="#fff6e8" />
                    </g>
                  ) : null}
                  {[...markerData.sorted]
                    .sort((a, b) => {
                      const rank = (e: RiEvent) => (hover?.kind === "event" && hover.event.id === e.id ? 2 : e.id === selectedEventId ? 1 : 0);
                      return rank(a) - rank(b);
                    })
                    .map((e) => {
                      const b = markerData.pos.get(e.id);
                      if (!b) return null;
                      const sx = b.x * transform.k + transform.x;
                      const sy = b.y * transform.k + transform.y;
                      if (sx < -20 || sx > size.width + 20 || sy < -20 || sy > size.height + 20) return null;
                      const isSelected = e.id === selectedEventId;
                      const isHovered = hover?.kind === "event" && hover.event.id === e.id;
                      const r = markerRadius(e.delta, threshold, compact) + (isHovered ? 1.6 : 0);
                      return (
                        <g key={e.id} transform={"translate(" + sx + " " + sy + ")"}>
                          {isSelected ? (
                            <>
                              <circle r={r + 9} className="marker-pulse" fill="none" stroke="#fff6e8" strokeWidth={1.2} />
                              <circle r={r + 5.5} fill="none" stroke="#fff6e8" strokeWidth={1.6} />
                            </>
                          ) : null}
                          <circle r={r} fill={riColor(e.delta, threshold)} stroke={isSelected || isHovered ? "#fff9ef" : "rgba(8,23,33,0.9)"} strokeWidth={isSelected || isHovered ? 1.6 : 1} />
                        </g>
                      );
                    })}
                </g>
              ) : null}

              {hover?.kind === "point" ? (
                <g pointerEvents="none" transform={"translate(" + (hover.bx * transform.k + transform.x) + " " + (hover.by * transform.k + transform.y) + ")"}>
                  <circle r={6.5} fill="rgba(11,29,40,0.72)" stroke="#f6ca62" strokeWidth={1.2} />
                  <circle r={2.6} fill="#fff7e9" />
                </g>
              ) : null}
              {hover?.kind === "cell" ? (
                <g pointerEvents="none">
                  <rect
                    x={hover.cell.x0 * transform.k + transform.x}
                    y={hover.cell.y0 * transform.k + transform.y}
                    width={(hover.cell.x1 - hover.cell.x0) * transform.k}
                    height={(hover.cell.y1 - hover.cell.y0) * transform.k}
                    fill="rgba(255,246,231,0.08)"
                    stroke="#fff4de"
                    strokeWidth={1.4}
                    rx={2}
                  />
                </g>
              ) : null}
            </g>
          </svg>
        ) : (
          <div className="map-loading" aria-hidden="true" />
        )}

        {events.length > 0 && mode === "paths" ? (
          <MapOverlay className="map-legend" clearHover={clearHover}>
            <div className="map-legend__head">
              <span>24 h 风速增幅</span>
              <em>ΔV24</em>
            </div>
            <div className="map-legend__rows">
              {bands.map((band) => (
                <div key={band.index} className="map-legend__row">
                  <span className="legend-dot" style={{ background: band.color }} />
                  <span>{band.label}</span>
                </div>
              ))}
            </div>
            <div className="map-legend__note">点越大、色越暖 · 增幅越强</div>
          </MapOverlay>
        ) : null}

        {events.length > 0 && mode === "density" ? (
          <MapOverlay className="map-legend map-legend--density" clearHover={clearHover}>
            <div className="map-legend__head">
              <span>RI 事件密度</span>
              <em>2.5° GRID</em>
            </div>
            <div className="density-ramp" style={{ background: densityGradient() }} />
            <div className="density-scale">
              <span>1 次</span>
              <span>最高 {density.max} 次 / 格</span>
            </div>
            <div className="map-legend__note">颜色越暖 · 事件越集中</div>
          </MapOverlay>
        ) : null}

        <MapOverlay className="map-zoom" clearHover={clearHover}>
          <button type="button" onClick={() => zoomBy(1.45)} disabled={!canZoomIn} aria-label="放大地图" title="放大">
            <Plus size={17} />
          </button>
          <span className="map-zoom__divider" />
          <button type="button" onClick={() => zoomBy(1 / 1.45)} disabled={!canZoomOut} aria-label="缩小地图" title="缩小">
            <Minus size={17} />
          </button>
          <span className="map-zoom__divider" />
          <button type="button" onClick={resetView} disabled={!zoomed} aria-label="重置地图视图" title="重置视图">
            <Crosshair size={16} />
          </button>
        </MapOverlay>

        {emptyState && !(hover && mode === "density") ? (
          <MapOverlay className="map-empty" clearHover={clearHover}>
            <div className="map-empty__icon">
              <RotateCcw size={20} />
            </div>
            <h3>{emptyState === "no-storms" ? "没有符合条件的台风路径" : "当前筛选下暂无 RI 事件"}</h3>
            <p>
              {emptyState === "no-storms"
                ? "请调整年份或月份范围，或清除台风搜索与筛选条件后重试。"
                : "可以尝试降低 24 h 增幅阈值（当前 ≥ " + threshold + " kt）、放宽月份，或扩大年份范围。"}
            </p>
            <div className="map-empty__actions">
              <button type="button" className="btn btn--small btn--coral" onClick={onResetFilters}>
                重置筛选条件
              </button>
            </div>
          </MapOverlay>
        ) : null}

        {!emptyState && mode === "paths" && selectedEvent ? (
          <MapOverlay className="map-selected" clearHover={clearHover}>
            <div className="map-selected__top">
              <span className="map-selected__eyebrow">
                <span className="pulse-dot" aria-hidden="true" />
                SELECTED RI EVENT · {selectedEvent.season}
              </span>
              <button type="button" className="map-selected__close" aria-label="取消选中事件" onClick={() => onSelectEvent(null)}>
                <X size={15} />
              </button>
            </div>
            <div className="map-selected__name">
              <strong>{selectedEvent.stormName === "UNNAMED" ? "未命名" : selectedEvent.stormName}</strong>
              <span>{selectedEvent.stormId}</span>
            </div>
            <div className="map-selected__delta">
              <span className="map-selected__delta-val" style={{ color: riColor(selectedEvent.delta, threshold) }}>
                +{selectedEvent.delta}
              </span>
              <span className="map-selected__delta-unit">kt / 24 h</span>
              <span className="map-selected__delta-ms">≈ {fmtMs(selectedEvent.delta)} m/s</span>
            </div>
            <div className="map-selected__window">
              {fmtDateTime(selectedEvent.startTs)} → {fmtEventEnd(selectedEvent.startTs, selectedEvent.endTs)} UTC
            </div>
            <div className="map-selected__facts">
              <div>
                <span>风速</span>
                <strong>
                  {selectedEvent.initialWind} → {selectedEvent.finalWind} kt
                </strong>
              </div>
              <div>
                <span>起点</span>
                <strong>{fmtLatLon(selectedEvent.lat, selectedEvent.lon)}</strong>
              </div>
            </div>
            <button type="button" className="map-selected__cta" onClick={() => onOpenDossier(selectedEvent.id)}>
              <span>查看完整事件档案</span>
              <ArrowUpRight size={15} />
            </button>
          </MapOverlay>
        ) : null}

        {!emptyState && !selectedEvent && mode === "paths" ? (
          <MapOverlay className="map-hint" clearHover={clearHover}>
            <span className="map-hint__dot" />
            悬停路径节点或 RI 标记读取数据
          </MapOverlay>
        ) : null}

        {hover?.kind === "event" ? (
          <FloatingTip x={hover.clientX} y={hover.clientY}>
            <div className="map-tip">
              <div className="map-tip__top">
                <span className="map-tip__eyebrow">RI EVENT · {hover.event.season}</span>
                <span className="map-tip__bigdelta" style={{ color: riColor(hover.event.delta, threshold) }}>
                  +{hover.event.delta} kt
                </span>
              </div>
              <div className="map-tip__name">
                {hover.event.stormName === "UNNAMED" ? "未命名" : hover.event.stormName}
                <span>{hover.event.stormId}</span>
              </div>
              <div className="map-tip__rows">
                <div>
                  <span>时间</span>
                  <strong>
                    {fmtDateTime(hover.event.startTs)} → {fmtEventEnd(hover.event.startTs, hover.event.endTs)} UTC
                  </strong>
                </div>
                <div>
                  <span>起点</span>
                  <strong>{fmtLatLon(hover.event.lat, hover.event.lon)}</strong>
                </div>
                <div>
                  <span>风速</span>
                  <strong>
                    {hover.event.initialWind} → {hover.event.finalWind} kt
                    <em>
                      ({fmtMs(hover.event.initialWind)} → {fmtMs(hover.event.finalWind)} m/s)
                    </em>
                  </strong>
                </div>
                <div>
                  <span>增幅</span>
                  <strong className="is-coral">+{hover.event.delta} kt / 24 h · ≈ {fmtMs(hover.event.delta)} m/s</strong>
                </div>
              </div>
              <div className="map-tip__foot">点击标记选中事件，再打开档案</div>
            </div>
          </FloatingTip>
        ) : null}

        {hover?.kind === "point" ? (
          <FloatingTip x={hover.clientX} y={hover.clientY}>
            <div className="map-tip map-tip--point">
              <div className="map-tip__top">
                <span className="map-tip__eyebrow">TRACK POINT · {hover.storm.season}</span>
                <span className="map-tip__tag">路径节点</span>
              </div>
              <div className="map-tip__name">
                {hover.storm.name === "UNNAMED" ? "未命名" : hover.storm.name}
                <span>{hover.storm.id}</span>
              </div>
              <div className="map-tip__rows">
                <div>
                  <span>时间</span>
                  <strong>{fmtDateTime(hover.point.ts)} UTC</strong>
                </div>
                <div>
                  <span>位置</span>
                  <strong>{fmtLatLon(hover.point.lat, hover.point.lon)}</strong>
                </div>
                <div>
                  <span>风速</span>
                  <strong>
                    {hover.point.wind} kt <em>({fmtMs(hover.point.wind)} m/s)</em>
                  </strong>
                </div>
                <div>
                  <span>24 h 变幅</span>
                  {hover.point.delta24 === null ? (
                    <strong className="is-muted">无 24 h 配对观测</strong>
                  ) : (
                    <strong className={hover.point.delta24 >= threshold ? "is-coral" : ""}>
                      {fmtSigned(hover.point.delta24)} kt
                      {hover.point.delta24 >= threshold ? <em className="tip-flag">达 RI 阈值</em> : null}
                    </strong>
                  )}
                </div>
              </div>
              <div className="map-tip__foot">悬停 RI 标记可读取快速增强事件</div>
            </div>
          </FloatingTip>
        ) : null}

        {hover?.kind === "cell" ? (
          <FloatingTip x={hover.clientX} y={hover.clientY}>
            <div className="map-tip map-tip--cell">
              <div className="map-tip__top">
                <span className="map-tip__eyebrow">RI DENSITY · 2.5° GRID</span>
                <span className="map-tip__tag">空间网格</span>
              </div>
              <div className="map-tip__bigcount">
                {hover.cell.count}
                <span>次 RI 事件</span>
              </div>
              <div className="map-tip__rows">
                <div>
                  <span>范围</span>
                  <strong>
                    {hover.cell.lonMin.toFixed(1)}–{(hover.cell.lonMin + CELL_SIZE).toFixed(1)}°E · {hover.cell.latMin.toFixed(1)}–{(hover.cell.latMin + CELL_SIZE).toFixed(1)}°N
                  </strong>
                </div>
                <div>
                  <span>主要台风</span>
                  <strong>{hover.cell.names.slice(0, 4).map((n) => (n === "UNNAMED" ? "未命名" : n)).join("、")}{hover.cell.names.length > 4 ? " 等" : ""}</strong>
                </div>
              </div>
              <div className="map-tip__foot">切回“路径”图层查看事件详情</div>
            </div>
          </FloatingTip>
        ) : null}
      </div>
    </div>
  );
}

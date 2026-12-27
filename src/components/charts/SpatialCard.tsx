import { useMemo, useState } from "react";
import { geoEquirectangular, geoPath } from "d3-geo";
import { FloatingTip } from "../Tooltip";
import { ChartCard } from "../ChartCard";
import { useSize } from "../../hooks/useSize";
import { BASEMAP, DOMAIN, type RiEvent } from "../../lib/data";
import { densityColor, densityGradient } from "../../lib/theme";
import { fmtInt, fmtPct } from "../../lib/format";

const CELL = 2.5;
const LON_BINS = 34;
const LAT_BINS = 22;
const REGION_POLY = {
  type: "Polygon",
  coordinates: [[[DOMAIN.lonMin, DOMAIN.latMin], [DOMAIN.lonMin, DOMAIN.latMax], [DOMAIN.lonMax, DOMAIN.latMax], [DOMAIN.lonMax, DOMAIN.latMin], [DOMAIN.lonMin, DOMAIN.latMin]]],
};
const MINI_LABELS = [
  { zh: "中国", lon: 102.5, lat: 34.5 },
  { zh: "菲律宾", lon: 122.5, lat: 12.2 },
  { zh: "日本", lon: 138.0, lat: 36.5 },
  { zh: "南海", lon: 114.0, lat: 14.6, sea: true },
  { zh: "菲律宾海", lon: 132.0, lat: 20.2, sea: true },
  { zh: "西北太平洋", lon: 157.0, lat: 38.0, sea: true },
];
const SEA_NAMES = new Set(["南海", "菲律宾海", "西北太平洋"]);

interface RawCell {
  key: string;
  lonIdx: number;
  latIdx: number;
  lonMin: number;
  latMin: number;
  count: number;
  names: string[];
}

interface GeoCell extends RawCell {
  color: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function regionName(lonMin: number, latMin: number): string {
  const lonMax = lonMin + CELL;
  const latMax = latMin + CELL;
  if (lonMin >= 120 && lonMax <= 142.5 && latMin >= 5 && latMax <= 30) return "菲律宾以东洋面";
  if (lonMin >= 105 && lonMax <= 122.5 && latMin >= 5 && latMax <= 25) return "南海海域";
  if (lonMin >= 140 && lonMax <= 162.5 && latMin >= 5 && latMax <= 30) return "关岛附近洋面";
  if (lonMin >= 120 && lonMax <= 132.5 && latMin >= 27.5) return "台湾以东洋面";
  if (lonMin >= 142.5 && latMin >= 25) return "西北太平洋中纬度";
  return "西北太平洋";
}

export function SpatialCard({ events }: { events: RiEvent[] }) {
  const [mapRef, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<{ key: string; x: number; y: number } | null>(null);
  const [listHover, setListHover] = useState<string | null>(null);
  const [tip, setTip] = useState<{ key: string; x: number; y: number } | null>(null);

  const raw = useMemo(() => {
    const map = new Map<string, { lonIdx: number; latIdx: number; count: number; names: Map<string, number> }>();
    for (const e of events) {
      const lonIdx = Math.min(LON_BINS - 1, Math.max(0, Math.floor((e.lon - DOMAIN.lonMin) / CELL)));
      const latIdx = Math.min(LAT_BINS - 1, Math.max(0, Math.floor((e.lat - DOMAIN.latMin) / CELL)));
      const key = lonIdx + ":" + latIdx;
      const rec = map.get(key);
      if (rec) {
        rec.count += 1;
        rec.names.set(e.stormName, (rec.names.get(e.stormName) ?? 0) + 1);
      } else {
        map.set(key, { lonIdx, latIdx, count: 1, names: new Map([[e.stormName, 1]]) });
      }
    }
    const cells: RawCell[] = [];
    let max = 0;
    for (const [key, rec] of map.entries()) {
      max = Math.max(max, rec.count);
      cells.push({
        key,
        lonIdx: rec.lonIdx,
        latIdx: rec.latIdx,
        lonMin: DOMAIN.lonMin + rec.lonIdx * CELL,
        latMin: DOMAIN.latMin + rec.latIdx * CELL,
        count: rec.count,
        names: [...rec.names.entries()].sort((a, b) => b[1] - a[1]).map((n) => n[0]),
      });
    }
    cells.sort((a, b) => b.count - a.count || a.lonMin - b.lonMin || a.latMin - b.latMin);
    return { cells, max };
  }, [events]);

  const topCells = useMemo(() => raw.cells.slice(0, 5), [raw.cells]);

  const geo = useMemo(() => {
    if (size.width < 40 || size.height < 40) return null;
    const pad = 9;
    const lonSpan = ((DOMAIN.lonMax - DOMAIN.lonMin) * Math.PI) / 180;
    const latSpan = ((DOMAIN.latMax - DOMAIN.latMin) * Math.PI) / 180;
    const scale = Math.min((size.width - 2 * pad) / lonSpan, (size.height - 2 * pad) / latSpan);
    const proj = geoEquirectangular()
      .scale(scale)
      .translate([size.width / 2, size.height / 2])
      .center([(DOMAIN.lonMin + DOMAIN.lonMax) / 2, (DOMAIN.latMin + DOMAIN.latMax) / 2]);
    const pathGen = geoPath(proj);
    const land = pathGen(BASEMAP.land as any) ?? "";
    const cells: GeoCell[] = raw.cells.map((c) => {
      const a = proj([c.lonMin, c.latMin + CELL]);
      const b = proj([c.lonMin + CELL, c.latMin]);
      if (!a || !b) return null;
      return {
        ...c,
        color: densityColor(c.count, raw.max),
        x0: Math.min(a[0], b[0]),
        y0: Math.min(a[1], b[1]),
        x1: Math.max(a[0], b[0]),
        y1: Math.max(a[1], b[1]),
      };
    }).filter(Boolean) as GeoCell[];
    cells.sort((a, b) => a.count - b.count);
    const labels = MINI_LABELS.map((l) => {
      const p = proj([l.lon, l.lat]);
      return p ? { ...l, x: p[0], y: p[1] } : null;
    }).filter(Boolean) as Array<{ zh: string; x: number; y: number; sea?: boolean }>;
    const ranks = topCells.map((c, index) => {
      const p = proj([c.lonMin + CELL / 2, c.latMin + CELL / 2]);
      return p ? { rank: index + 1, x: p[0], y: p[1], key: c.key } : null;
    }).filter(Boolean) as Array<{ rank: number; x: number; y: number; key: string }>;
    const lookup = new Map(cells.map((c) => [c.key, c]));
    return { land, cells, labels, ranks, lookup };
  }, [size.width, size.height, raw, topCells]);

  const keyOfTip = hover?.key ?? tip?.key ?? null;
  const activeKey = hover?.key ?? listHover;
  const activeCell = keyOfTip && geo ? geo.lookup.get(keyOfTip) : undefined;
  const tipPos = hover ? { x: hover.x, y: hover.y } : tip ? { x: tip.x, y: tip.y } : null;

  const topRegionTotals = new Map<string, number>();
  for (const c of raw.cells) {
    const name = regionName(c.lonMin, c.latMin);
    topRegionTotals.set(name, (topRegionTotals.get(name) ?? 0) + c.count);
  }
  let topRegion = "";
  let topRegionCount = 0;
  for (const [name, count] of topRegionTotals.entries()) {
    if (count > topRegionCount) {
      topRegion = name;
      topRegionCount = count;
    }
  }
  const zoneShare = events.length
    ? raw.cells.filter((c) => c.lonMin >= 120 && c.lonMin < 150 && c.latMin >= 5 && c.latMin < 25).reduce((s, c) => s + c.count, 0) / events.length * 100
    : 0;
  const topShare = events.length ? (topRegionCount / events.length) * 100 : 0;

  const footer = events.length ? (
    <>
      <strong>{topRegion}</strong>是当前最集中的高发区（{fmtInt(topRegionCount)} 次，占 {fmtPct(topShare)}）；120–150°E、5–25°N 的菲律宾以东至关岛附近洋面合计占 <strong>{fmtPct(zoneShare)}</strong>。共 {fmtInt(raw.cells.length)} 个 2.5° 网格出现 RI 事件。
    </>
  ) : (
    "当前筛选下暂无空间分布数据。"
  );

  return (
    <ChartCard
      index="FIG. 05"
      tag="SPATIAL DISTRIBUTION"
      title="快速增强位置的空间分布"
      subtitle="以 2.5° × 2.5° 经纬网格聚合 RI 事件起点；颜色越暖，事件越集中。"
      footer={footer}
      className="spatial-card"
    >
      <div className="spatial-layout">
        <div className="spatial-map" ref={mapRef}>
          {geo ? (
            <svg width={size.width} height={size.height} viewBox={"0 0 " + size.width + " " + size.height} role="img" aria-label="RI 事件起点在西北太平洋 2.5 度经纬网格上的空间密度分布">
              <defs>
                <linearGradient id="spatialLand" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#244b56" />
                  <stop offset="100%" stopColor="#153440" />
                </linearGradient>
                <clipPath id="spatialClip">
                  <rect x="0" y="0" width={size.width} height={size.height} rx="12" />
                </clipPath>
              </defs>
              <g clipPath="url(#spatialClip)">
                <path d={geo.land} fill="url(#spatialLand)" stroke="rgba(200,225,219,0.34)" strokeWidth={0.6} strokeLinejoin="round" />
                {geo.labels.map((l) => (
                  <text key={l.zh} x={l.x} y={l.y} textAnchor="middle" className={SEA_NAMES.has(l.zh) ? "mini-map-label mini-map-label--sea" : "mini-map-label"}>
                    {l.zh}
                  </text>
                ))}
                {geo.cells.map((c) => {
                  const active = activeKey === c.key;
                  return (
                    <rect
                      key={c.key}
                      x={c.x0 + 0.35}
                      y={c.y0 + 0.35}
                      width={Math.max(0, c.x1 - c.x0 - 0.7)}
                      height={Math.max(0, c.y1 - c.y0 - 0.7)}
                      rx={1.4}
                      fill={c.color}
                      fillOpacity={active ? 1 : 0.88}
                      stroke={active ? "#fff6e6" : "transparent"}
                      strokeWidth={active ? 1.1 : 0}
                      style={{ cursor: "pointer" }}
                      onPointerEnter={(e) => {
                        setHover({ key: c.key, x: e.clientX, y: e.clientY });
                        setTip(null);
                      }}
                      onPointerMove={(e) => setHover((h) => (h && h.key === c.key ? { key: c.key, x: e.clientX, y: e.clientY } : h))}
                      onPointerLeave={() => setHover((h) => (h && h.key === c.key ? null : h))}
                    />
                  );
                })}
                {geo.ranks.map((r) => (
                  <g key={r.key} transform={"translate(" + r.x + " " + r.y + ")"} pointerEvents="none">
                    <circle r={8.2} fill="#fff6e8" stroke="rgba(10,29,40,0.5)" strokeWidth={1} />
                    <text y={3.3} textAnchor="middle" className="mini-rank">
                      {r.rank}
                    </text>
                  </g>
                ))}
              </g>
            </svg>
          ) : null}
          <div className="spatial-legend" aria-hidden="true">
            <span>密度</span>
            <i style={{ background: densityGradient() }} />
            <span>高</span>
          </div>
        </div>

        <div className="spatial-side">
          <div className="spatial-side__head">
            <span>高发网格</span>
            <em>TOP 5</em>
          </div>
          <div className="hotspot-list">
            {topCells.map((c, index) => (
              <div
                key={c.key}
                className={"hotspot-row" + (activeKey === c.key ? " is-active" : "")}
                onPointerEnter={() => setListHover(c.key)}
                onPointerLeave={() => setListHover((k) => (k === c.key ? null : k))}
              >
                <span className="hotspot-row__rank">0{index + 1}</span>
                <span className="hotspot-row__body">
                  <strong>{regionName(c.lonMin, c.latMin)}</strong>
                  <small>
                    {String(c.lonMin).replace(".0", "")}–{String(c.lonMin + CELL).replace(".0", "")}°E · {String(c.latMin).replace(".0", "")}–{String(c.latMin + CELL).replace(".0", "")}°N
                  </small>
                  <span className="hotspot-row__bar" aria-hidden="true">
                    <i style={{ width: Math.max(10, (c.count / raw.max) * 100) + "%" }} />
                  </span>
                </span>
                <span className="hotspot-row__count">
                  {c.count}
                  <small>次</small>
                </span>
              </div>
            ))}
          </div>
          <div className="spatial-side__foot">2.5° 经纬网格 · 共 {fmtInt(raw.cells.length)} 个有效网格</div>
        </div>
      </div>

      {tipPos && activeCell ? (
        <FloatingTip x={tipPos.x} y={tipPos.y}>
          <div className="chart-tip chart-tip--density">
            <div className="chart-tip__head">
              <strong>2.5° 空间网格</strong>
              <span>RI DENSITY</span>
            </div>
            <div className="chart-tip__big">
              {activeCell.count}
              <span>次 RI 事件</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>范围</span>
                <strong>
                  {activeCell.lonMin.toFixed(1)}–{(activeCell.lonMin + CELL).toFixed(1)}°E · {activeCell.latMin.toFixed(1)}–{(activeCell.latMin + CELL).toFixed(1)}°N
                </strong>
              </div>
              <div>
                <span>主要台风</span>
                <strong>{activeCell.names.slice(0, 3).map((n) => (n === "UNNAMED" ? "未命名" : n)).join("、")}{activeCell.names.length > 3 ? " 等" : ""}</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

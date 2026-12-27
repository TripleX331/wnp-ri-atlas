import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Clock3, Droplets, MapPin, Thermometer, Wind, X } from "lucide-react";
import { TRACK_BY_ID, type RiEvent } from "../lib/data";
import { sampleEnv } from "../lib/env";
import { DAY_MS, fmtDateTime, fmtEventEnd, fmtInt, fmtLatLon, fmtMs } from "../lib/format";
import { intensityOf, riColor } from "../lib/theme";

interface ProfilePoint {
  ts: number;
  wind: number;
  x: number;
  y: number;
  lat: number;
  lon: number;
}

function IntensityProfile({ event }: { event: RiEvent }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [wrapSize, setWrapSize] = useState({ width: 380, height: 180 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width);
      if (w > 0) setWrapSize({ width: w, height: 184 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = Math.max(260, wrapSize.width);
  const height = 184;
  const margin = { left: 34, right: 14, top: 24, bottom: 28 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const storm = TRACK_BY_ID[event.stormId];
  const xMin = event.startTs - DAY_MS;
  const xMax = event.endTs + DAY_MS;

  const points = useMemo(() => {
    if (!storm) return [];
    return storm.points.filter((p) => p.ts >= xMin && p.ts <= xMax);
  }, [storm, xMin, xMax]);

  const winds = points.map((p) => p.wind);
  const minW = Math.min(event.initialWind, event.finalWind, ...winds);
  const maxW = Math.max(event.initialWind, event.finalWind, ...winds);
  let yMin = Math.floor((minW - 8) / 10) * 10;
  let yMax = Math.ceil((maxW + 8) / 10) * 10;
  if (yMax - yMin < 20) {
    yMin = Math.max(0, yMin - 10);
    yMax += 10;
  }
  const xOf = (ts: number) => margin.left + ((ts - xMin) / (xMax - xMin)) * plotW;
  const yOf = (wind: number) => margin.top + plotH - ((wind - yMin) / (yMax - yMin)) * plotH;

  const profile: ProfilePoint[] = points.map((p) => ({ ts: p.ts, wind: p.wind, x: xOf(p.ts), y: yOf(p.wind), lat: p.lat, lon: p.lon }));
  const line = profile.map((p, i) => (i === 0 ? "M " : " L ") + p.x.toFixed(1) + " " + p.y.toFixed(1)).join("");
  const area = profile.length
    ? line + " L " + profile[profile.length - 1].x.toFixed(1) + " " + (margin.top + plotH) + " L " + profile[0].x.toFixed(1) + " " + (margin.top + plotH) + " Z"
    : "";
  const xStart = xOf(event.startTs);
  const xEnd = xOf(event.endTs);
  const yTicks = [yMin, Math.round((yMin + yMax) / 2 / 5) * 5, yMax];
  const xTicks = [
    { ts: xMin, label: "−24 h" },
    { ts: event.startTs, label: "起始" },
    { ts: event.endTs, label: "+24 h" },
    { ts: xMax, label: "+48 h" },
  ];
  const startPoint = profile.find((p) => p.ts === event.startTs);
  const endPoint = profile.find((p) => p.ts === event.endTs);

  return (
    <div className="profile-wrap" ref={wrapRef}>
      <svg width={width} height={height} viewBox={"0 0 " + width + " " + height} role="img" aria-label={"台风 " + event.stormName + " 在 RI 事件前后的风速演变曲线，从 " + event.initialWind + " kt 增至 " + event.finalWind + " kt"}>
        <defs>
          <linearGradient id="profileArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e65f43" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#e65f43" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <rect x={xStart} y={margin.top} width={Math.max(0, xEnd - xStart)} height={plotH} fill="rgba(230,95,67,0.08)" rx={3} />
        <line x1={xStart} x2={xStart} y1={margin.top} y2={margin.top + plotH} className="profile-window-line" />
        <line x1={xEnd} x2={xEnd} y1={margin.top} y2={margin.top + plotH} className="profile-window-line" />
        {yTicks.map((t) => (
          <g key={t} aria-hidden="true">
            <line x1={margin.left} x2={width - margin.right} y1={yOf(t)} y2={yOf(t)} className="bf-grid" />
            <text x={margin.left - 8} y={yOf(t) + 3} textAnchor="end" className="bf-axis-label">
              {t}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={i} x={xOf(t.ts)} y={height - 10} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"} className="bf-axis-label">
            {t.label}
          </text>
        ))}
        {area ? <path d={area} fill="url(#profileArea)" /> : null}
        {line ? <path d={line} className="profile-line" /> : null}
        {profile.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={p.ts === event.startTs || p.ts === event.endTs ? 4.2 : 2.2} fill={p.ts === event.startTs || p.ts === event.endTs ? "#e65f43" : "#fbf8f1"} stroke="#e65f43" strokeWidth={p.ts === event.startTs || p.ts === event.endTs ? 2 : 1.2} />
        ))}
        {startPoint ? (
          <text x={startPoint.x + 8} y={Math.max(margin.top + 10, startPoint.y - 8)} className="profile-annotation">
            {event.initialWind} kt
          </text>
        ) : null}
        {endPoint ? (
          <text x={endPoint.x - 8} y={Math.max(margin.top + 10, endPoint.y - 8)} textAnchor="end" className="profile-annotation profile-annotation--final">
            {event.finalWind} kt
          </text>
        ) : null}
        <text x={margin.left} y={12} className="profile-unit">
          kt · UTC
        </text>
        <text x={width - margin.right} y={12} textAnchor="end" className="profile-legend">
          阴影：24 h 增强窗口
        </text>
      </svg>
    </div>
  );
}

interface EventDrawerProps {
  event: RiEvent | null;
  threshold: number;
  open: boolean;
  onClose: () => void;
  onLocate: (event: RiEvent) => void;
}

export function EventDrawer({ event, threshold, open, onClose, onLocate }: EventDrawerProps) {
  const drawerRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open || !event) return;
    const previous = document.activeElement as HTMLElement | null;
    document.body.classList.add("drawer-locked");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ).filter((el) => !el.hasAttribute("disabled"));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => closeRef.current?.focus(), 60);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("drawer-locked");
      window.clearTimeout(timer);
      previous?.focus?.();
    };
  }, [open, event, onClose]);

  if (!open || !event) return null;

  const name = event.stormName === "UNNAMED" ? "未命名" : event.stormName;
  const initLevel = intensityOf(event.initialWind);
  const finalLevel = intensityOf(event.finalWind);
  const env = sampleEnv(event.lat, event.lon, event.month);

  const content = (
    <div className="drawer-layer">
      <button type="button" className="drawer-backdrop" aria-label="关闭事件档案" onClick={onClose} tabIndex={-1} />
      <aside className="event-drawer" role="dialog" aria-modal="true" aria-labelledby="event-drawer-title" ref={drawerRef}>
        <div className="event-drawer__hero">
          <div className="event-drawer__top">
            <div className="event-drawer__kicker">
              <span className="pulse-dot" aria-hidden="true" />
              RI EVENT DOSSIER · 事件档案
            </div>
            <button ref={closeRef} type="button" className="event-drawer__close" aria-label="关闭事件档案" onClick={onClose}>
              <X size={19} />
            </button>
          </div>
          <div className="event-drawer__season">
            {event.season} · WESTERN NORTH PACIFIC
          </div>
          <div className="event-drawer__name-row">
            <h2 id="event-drawer-title">{name}</h2>
            <span className="event-drawer__cat" style={{ background: finalLevel.color, color: finalLevel.textOnColor }}>
              增强后 · {finalLevel.label}
            </span>
          </div>
          <div className="event-drawer__sid">IBTrACS SID · {event.stormId}</div>
          <div className="event-drawer__delta-row">
            <div className="event-drawer__delta">
              <span className="event-drawer__delta-val" style={{ color: riColor(event.delta, threshold) }}>
                +{event.delta}
              </span>
              <span className="event-drawer__delta-unit">
                kt<small>/ 24 h</small>
              </span>
            </div>
            <div className="event-drawer__delta-side">
              <span>24 h 风速增幅</span>
              <strong>≈ {fmtMs(event.delta)} m/s</strong>
            </div>
          </div>
          <div className="event-drawer__window">
            <Clock3 size={14} aria-hidden="true" />
            <span>
              {fmtDateTime(event.startTs)} → {fmtEventEnd(event.startTs, event.endTs)} UTC
            </span>
          </div>
        </div>

        <div className="event-drawer__body">
          <section className="drawer-metrics" aria-label="事件关键指标">
            <div>
              <span>初始风速</span>
              <strong>
                {event.initialWind}
                <small>kt</small>
              </strong>
              <em>
                <i style={{ background: initLevel.color }} />
                {initLevel.label} · {fmtMs(event.initialWind)} m/s
              </em>
            </div>
            <div>
              <span>增强后风速</span>
              <strong>
                {event.finalWind}
                <small>kt</small>
              </strong>
              <em>
                <i style={{ background: finalLevel.color }} />
                {finalLevel.label} · {fmtMs(event.finalWind)} m/s
              </em>
            </div>
            <div>
              <span>起点位置</span>
              <strong>
                {event.lat.toFixed(1)}
                <small>°N</small>
              </strong>
              <em>{event.lon.toFixed(1)}°E · 起始点</em>
            </div>
            <div>
              <span>终点位置</span>
              <strong>
                {event.endLat.toFixed(1)}
                <small>°N</small>
              </strong>
              <em>{event.endLon.toFixed(1)}°E · 24 h 后</em>
            </div>
          </section>

          <section className="drawer-section">
            <div className="drawer-section__head">
              <h3>事件前后风速演变</h3>
              <span>以起始时刻为基准 · UTC</span>
            </div>
            <IntensityProfile event={event} />
            <p className="drawer-note">折线为 IBTrACS USA_WIND 观测（1 分钟持续风）；阴影区为本次 RI 代表窗口。</p>
          </section>

          <section className="drawer-section">
            <div className="drawer-section__head">
              <h3>环境背景</h3>
              <span>{event.month} 月气候态 · 1991–2020</span>
            </div>
            {env ? (
              <div className="drawer-env">
                <div>
                  <span className="drawer-env__icon" style={{ color: "#e66a4c", background: "#e66a4c18" }}>
                    <Thermometer size={16} />
                  </span>
                  <span>海表温度 SST</span>
                  <strong>
                    {env.sst.toFixed(1)}
                    <small>°C</small>
                  </strong>
                </div>
                <div>
                  <span className="drawer-env__icon" style={{ color: "#c49336", background: "#c4933618" }}>
                    <Wind size={16} />
                  </span>
                  <span>垂直风切变</span>
                  <strong>
                    {env.shear.toFixed(1)}
                    <small>m/s</small>
                  </strong>
                </div>
                <div>
                  <span className="drawer-env__icon" style={{ color: "#3f8f92", background: "#3f8f9218" }}>
                    <Droplets size={16} />
                  </span>
                  <span>600 hPa 湿度</span>
                  <strong>
                    {Math.round(env.rh)}
                    <small>%</small>
                  </strong>
                </div>
              </div>
            ) : (
              <p className="drawer-note">暂无环境气候态数据。</p>
            )}
            <p className="drawer-note">取事件起点最近 2.5° 格点的月平均气候态，并非事件时刻的瞬时环境值，仅作大尺度背景参考。</p>
          </section>

          <section className="drawer-section">
            <div className="drawer-section__head">
              <h3>事件口径</h3>
              <span>Definition</span>
            </div>
            <div className="drawer-definition">
              <div>
                <span>阈值</span>
                <strong>≥ {threshold} kt / 24 h</strong>
              </div>
              <div>
                <span>合并达标窗口</span>
                <strong>{event.groupSize} 个</strong>
              </div>
              <div>
                <span>代表窗口</span>
                <strong>ΔV24 最大者</strong>
              </div>
            </div>
            <p className="drawer-note">
              同一台风相邻起始间隔 ≤ 24 h 的达标窗口合并为一次事件，并以增幅最大的窗口作为代表。“合并达标窗口”数反映本次增强过程包含的连续达标窗口数量。
            </p>
          </section>
        </div>

        <div className="event-drawer__footer">
          <button type="button" className="btn btn--ink" onClick={() => onLocate(event)}>
            <MapPin size={15} />
            在路径图上定位
          </button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            关闭档案
          </button>
          <span className="event-drawer__foot-note">RI ATLAS · WNP · UTC</span>
        </div>
      </aside>
    </div>
  );

  return createPortal(content, document.body);
}

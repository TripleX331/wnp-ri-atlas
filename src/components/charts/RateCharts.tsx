import { useMemo, useState, type CSSProperties } from "react";
import { ChartCard } from "../ChartCard";
import { FloatingTip } from "../Tooltip";
import { useSize } from "../../hooks/useSize";
import type { RiWindow } from "../../lib/data";
import { fmtInt, fmtPct, niceAxis } from "../../lib/format";

const INIT_BINS: Array<{ label: string; min: number; max: number }> = [
  { label: "≤29", min: 0, max: 30 },
  { label: "30–39", min: 30, max: 40 },
  { label: "40–49", min: 40, max: 50 },
  { label: "50–59", min: 50, max: 60 },
  { label: "60–69", min: 60, max: 70 },
  { label: "70–79", min: 70, max: 80 },
  { label: "≥80", min: 80, max: Infinity },
];

function binOf(wind: number, bins: Array<{ min: number; max: number }>): number {
  for (let i = 0; i < bins.length; i++) {
    if (wind >= bins[i].min && wind < bins[i].max) return i;
  }
  return bins.length - 1;
}

export function InitialRateChart({ windows, threshold }: { windows: RiWindow[]; threshold: number }) {
  const [tip, setTip] = useState<{ x: number; y: number; index: number } | null>(null);

  const stats = useMemo(() => {
    const rows = INIT_BINS.map((b) => ({ ...b, total: 0, ri: 0, rate: 0 }));
    let riTotal = 0;
    for (const w of windows) {
      const idx = binOf(w.initialWind, INIT_BINS);
      rows[idx].total += 1;
      if (w.delta >= threshold) {
        rows[idx].ri += 1;
        riTotal += 1;
      }
    }
    for (const r of rows) r.rate = r.total ? (r.ri / r.total) * 100 : 0;
    const maxRate = Math.max(0, ...rows.map((r) => r.rate));
    const axis = niceAxis(maxRate, 4, false);
    let peakIndex = 0;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].rate > rows[peakIndex].rate) peakIndex = i;
    }
    return { rows, maxRate, axis, peakIndex, riTotal, overall: windows.length ? (riTotal / windows.length) * 100 : 0 };
  }, [windows, threshold]);

  const meanPct = stats.axis.max > 0 ? (stats.overall / stats.axis.max) * 100 : 0;
  const peak = stats.rows[stats.peakIndex];
  const tipRow = tip ? stats.rows[tip.index] : null;
  const labelEveryRate = stats.axis.max < 8 ? 1 : 1;

  return (
    <ChartCard
      index="FIG. 08"
      tag="RI RATE BY INITIAL WIND"
      title="不同初始风速下的 RI 发生率"
      subtitle="在给定初始风速区间内，达到 RI 阈值的窗口占全部有效窗口的比例。"
      footer={
        stats.riTotal === 0 ? (
          <>当前筛选下没有 RI 窗口，各初始风速区间的 RI 发生率均为 0%。</>
        ) : (
          <>
            初始风速 <strong>{peak.label} kt</strong> 组的发生率最高（<strong>{fmtPct(peak.rate, 1)}</strong>，{peak.ri} / {peak.total} 个窗口）；全样本 RI 窗口占比 {fmtPct(stats.overall, 1)}。
          </>
        )
      }
      className="initial-rate-card"
    >
      <div className="bar-chart rate-chart">
        <div className="bar-chart__y" aria-hidden="true">
          {stats.axis.ticks.map((t) => (
            <span key={t} style={{ bottom: (t / stats.axis.max) * 100 + "%" }}>
              {t < 10 ? t.toFixed(1) : t.toFixed(0)}%
            </span>
          ))}
        </div>
        <div className="bar-chart__main">
          <div className="bar-chart__plot">
            {stats.axis.ticks.map((t) => (
              <span key={t} className={"grid-line" + (t === 0 ? " grid-line--base" : "")} style={{ bottom: (t / stats.axis.max) * 100 + "%" }} aria-hidden="true" />
            ))}
            {stats.overall > 0 ? (
              <div className="mean-line mean-line--teal" style={{ bottom: meanPct + "%" }} aria-hidden="true">
                <span>整体 {stats.overall.toFixed(1)}%</span>
              </div>
            ) : null}
            <div className="bar-chart__bars">
              {stats.rows.map((row, index) => {
                const h = stats.axis.max > 0 ? (row.rate / stats.axis.max) * 100 : 0;
                const isPeak = index === stats.peakIndex && row.rate > 0;
                const style = { "--h": h + "%" } as CSSProperties;
                return (
                  <button
                    key={row.label}
                    type="button"
                    className={"bar-col" + (isPeak ? " is-peak" : "") + (row.total === 0 ? " is-empty" : "")}
                    style={style}
                    aria-label={"初始风速 " + row.label + " kt：" + row.ri + " 个 RI 窗口 / " + row.total + " 个窗口，发生率 " + row.rate.toFixed(1) + "%"}
                    onPointerEnter={(e) => setTip({ x: e.clientX, y: e.clientY, index })}
                    onPointerMove={(e) => setTip((t) => (t && t.index === index ? { x: e.clientX, y: e.clientY, index } : t))}
                    onPointerLeave={() => setTip((t) => (t && t.index === index ? null : t))}
                    onFocus={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setTip({ x: r.left + r.width / 2, y: r.top + 20, index });
                    }}
                    onBlur={() => setTip((t) => (t && t.index === index ? null : t))}
                  >
                    <span className="bar-col__fill" style={{ height: h + "%" }} />
                    {row.total > 0 ? (
                      <span className="bar-col__val" style={{ bottom: "calc(" + h + "% + 5px)" }}>
                        {row.rate.toFixed(1)}%
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="bar-chart__x" aria-hidden="true">
            {stats.rows.map((row) => (
              <span key={row.label}>{row.label}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="compare-legend compare-legend--small">
        <span>
          <i className="compare-dot compare-dot--ri" />
          RI 发生率 = RI 窗口数 ÷ 该区间全部有效窗口数
        </span>
        <span className="compare-legend__note">横轴：初始风速区间 (kt)</span>
      </div>
      {tip && tipRow ? (
        <FloatingTip x={tip.x} y={tip.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>初始风速 {tipRow.label} kt</strong>
              <span>RI RATE</span>
            </div>
            <div className="chart-tip__big">
              {tipRow.rate.toFixed(1)}
              <span>% RI 发生率</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>RI 窗口</span>
                <strong>{fmtInt(tipRow.ri)} 个</strong>
              </div>
              <div>
                <span>该区间全部有效窗口</span>
                <strong>{fmtInt(tipRow.total)} 个</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

export function MonthlyRateChart({ windows, threshold }: { windows: RiWindow[]; threshold: number }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<{ month: number; x: number; y: number } | null>(null);

  const stats = useMemo(() => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: 0, ri: 0, rate: 0 }));
    let riTotal = 0;
    for (const w of windows) {
      const row = rows[w.month - 1];
      row.total += 1;
      if (w.delta >= threshold) {
        row.ri += 1;
        riTotal += 1;
      }
    }
    for (const row of rows) row.rate = row.total ? (row.ri / row.total) * 100 : 0;
    const maxRate = Math.max(0, ...rows.map((r) => r.rate));
    const axis = maxRate > 0 ? niceAxis(maxRate, 4, false) : { max: 4, ticks: [0, 1, 2, 3, 4], step: 1 };
    let peakMonth = 0;
    for (const row of rows) {
      if (row.total > 0 && (!peakMonth || row.rate > rows[peakMonth - 1].rate)) peakMonth = row.month;
    }
    let lowMonth = 0;
    for (const row of rows) {
      if (row.total > 0 && (!lowMonth || row.rate < rows[lowMonth - 1].rate)) lowMonth = row.month;
    }
    return { rows, maxRate, axis, riTotal, overall: windows.length ? (riTotal / windows.length) * 100 : 0, peakMonth, lowMonth };
  }, [windows, threshold]);

  const width = Math.max(280, size.width || 460);
  const height = 252;
  const margin = { left: 42, right: 16, top: 20, bottom: 38 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const xOf = (month: number) => margin.left + ((month - 0.5) / 12) * plotW;
  const yOf = (rate: number) => margin.top + plotH - (stats.axis.max ? (rate / stats.axis.max) * plotH : 0);

  const runs: Array<Array<{ month: number; rate: number }>> = [];
  let current: Array<{ month: number; rate: number }> = [];
  for (const row of stats.rows) {
    if (row.total > 0) {
      current.push({ month: row.month, rate: row.rate });
    } else {
      if (current.length) runs.push(current);
      current = [];
    }
  }
  if (current.length) runs.push(current);

  const linePath = (run: Array<{ month: number; rate: number }>): string =>
    run.map((p, i) => (i === 0 ? "M " : " L ") + xOf(p.month).toFixed(1) + " " + yOf(p.rate).toFixed(1)).join("");
  const areaPath = (run: Array<{ month: number; rate: number }>): string => {
    if (run.length < 2) return "";
    return linePath(run) + " L " + xOf(run[run.length - 1].month).toFixed(1) + " " + (margin.top + plotH) + " L " + xOf(run[0].month).toFixed(1) + " " + (margin.top + plotH) + " Z";
  };
  const overallY = yOf(stats.overall);

  const peakRow = stats.peakMonth ? stats.rows[stats.peakMonth - 1] : null;
  const lowRow = stats.lowMonth ? stats.rows[stats.lowMonth - 1] : null;
  const hoverRow = hover ? stats.rows[hover.month - 1] : null;

  return (
    <ChartCard
      index="FIG. 10"
      tag="MONTHLY RI RATE"
      title="逐月 RI 发生率"
      subtitle="各月 RI 窗口数 ÷ 该月全部有效 24 h 窗口数；按窗口起始月份归属。"
      footer={
        stats.riTotal === 0 ? (
          <>当前筛选下没有 RI 窗口；各月 RI 发生率均为 0%。</>
        ) : peakRow ? (
          <>
            <strong>{peakRow.month} 月</strong>的 RI 发生率最高（<strong>{fmtPct(peakRow.rate, 1)}</strong>），整体为 {fmtPct(stats.overall, 1)}
            {lowRow && lowRow.month !== peakRow.month ? "；" + lowRow.month + " 月最低（" + fmtPct(lowRow.rate, 1) + "）" : ""}。
          </>
        ) : (
          "当前筛选下暂无逐月数据。"
        )
      }
      className="monthly-rate-card"
    >
      <div className="compare-legend compare-legend--small">
        <span>
          <i className="compare-dot compare-dot--ri" />
          各月 RI 发生率
        </span>
        <span>
          <i className="compare-dash" />
          整体 RI 窗口占比 {fmtPct(stats.overall, 1)}
        </span>
      </div>
      <div className="line-chart-wrap" ref={ref}>
        <svg width={width} height={height} viewBox={"0 0 " + width + " " + height} role="img" aria-label="逐月 RI 窗口占比折线图">
          <defs>
            <linearGradient id="rateArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e65f43" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#e65f43" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {stats.axis.ticks.map((t) => (
            <g key={t} aria-hidden="true">
              <line x1={margin.left} x2={width - margin.right} y1={yOf(t)} y2={yOf(t)} className={t === 0 ? "bf-zero" : "bf-grid"} />
              <text x={margin.left - 8} y={yOf(t) + 3} textAnchor="end" className="bf-axis-label">
                {t < 10 ? t.toFixed(1) : t.toFixed(0)}%
              </text>
            </g>
          ))}
          {hover ? (
            <rect x={margin.left + ((hover.month - 1) / 12) * plotW} y={margin.top} width={plotW / 12} height={plotH} fill="rgba(230,95,67,0.07)" rx={3} pointerEvents="none" />
          ) : null}
          {stats.overall > 0 ? (
            <g aria-hidden="true">
              <line x1={margin.left} x2={width - margin.right} y1={overallY} y2={overallY} className="rate-overall-line" />
              <text x={width - margin.right} y={overallY - 5} textAnchor="end" className="rate-overall-label">
                整体 {stats.overall.toFixed(1)}%
              </text>
            </g>
          ) : null}
          {runs.map((run, i) => (
            <g key={i}>
              {run.length > 1 ? <path d={areaPath(run)} fill="url(#rateArea)" /> : null}
              {run.length > 1 ? <path d={linePath(run)} className="rate-line" /> : null}
              {run.map((p) => (
                <circle key={p.month} cx={xOf(p.month)} cy={yOf(p.rate)} r={hover?.month === p.month ? 5.2 : 3.4} className={hover?.month === p.month ? "rate-dot is-active" : "rate-dot"} />
              ))}
            </g>
          ))}
          {stats.rows.map((row) => (
            <text key={row.month} x={xOf(row.month)} y={height - 18} textAnchor="middle" className={"bf-axis-label" + (row.total === 0 ? " is-dim" : "")}>
              {row.month}月
            </text>
          ))}
          <text x={margin.left + plotW / 2} y={height - 3} textAnchor="middle" className="bf-axis-title">
            增强起始月份（UTC）
          </text>
          {stats.rows.map((row) => (
            <rect
              key={row.month}
              x={margin.left + ((row.month - 1) / 12) * plotW}
              y={margin.top}
              width={plotW / 12}
              height={plotH + 14}
              fill="transparent"
              style={{ cursor: row.total ? "crosshair" : "default" }}
              onPointerEnter={(e) => setHover({ month: row.month, x: e.clientX, y: e.clientY })}
              onPointerMove={(e) => setHover((h) => (h && h.month === row.month ? { month: row.month, x: e.clientX, y: e.clientY } : h))}
              onPointerLeave={() => setHover((h) => (h && h.month === row.month ? null : h))}
            />
          ))}
        </svg>
      </div>
      {hover && hoverRow ? (
        <FloatingTip x={hover.x} y={hover.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>{hoverRow.month} 月</strong>
              <span>MONTHLY RI RATE</span>
            </div>
            {hoverRow.total === 0 ? (
              <div className="chart-tip__rows">
                <div>
                  <span>有效窗口</span>
                  <strong>当前月份筛选下无窗口</strong>
                </div>
              </div>
            ) : (
              <>
                <div className="chart-tip__big">
                  {hoverRow.rate.toFixed(1)}
                  <span>% RI 发生率</span>
                </div>
                <div className="chart-tip__rows">
                  <div>
                    <span>RI 窗口</span>
                    <strong>{fmtInt(hoverRow.ri)} 个</strong>
                  </div>
                  <div>
                    <span>全部有效窗口</span>
                    <strong>{fmtInt(hoverRow.total)} 个</strong>
                  </div>
                </div>
              </>
            )}
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

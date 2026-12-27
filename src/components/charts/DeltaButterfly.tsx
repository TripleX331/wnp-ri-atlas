import { useMemo, useState } from "react";
import { ChartCard } from "../ChartCard";
import { FloatingTip } from "../Tooltip";
import { useSize } from "../../hooks/useSize";
import type { RiWindow } from "../../lib/data";
import { fmtPct } from "../../lib/format";

interface Bin {
  lo: number;
  hi: number;
  ri: number;
  non: number;
  riShare: number;
  nonShare: number;
}

function rangeLabel(lo: number, hi: number): string {
  const fmt = (v: number) => (v > 0 ? "+" + v : String(v));
  return fmt(lo) + " 至 " + fmt(hi) + " kt";
}

export function DeltaButterfly({ windows, threshold }: { windows: RiWindow[]; threshold: number }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const [tip, setTip] = useState<{ x: number; y: number; index: number } | null>(null);

  const stats = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let riCount = 0;
    for (const w of windows) {
      if (w.delta < min) min = w.delta;
      if (w.delta > max) max = w.delta;
      if (w.delta >= threshold) riCount += 1;
    }
    if (!isFinite(min)) {
      min = -20;
      max = 40;
    }
    const lo = Math.floor(Math.min(-10, min) / 10) * 10;
    const hi = Math.ceil(Math.max(20, max) / 10) * 10;
    const bins: Bin[] = [];
    for (let v = lo; v < hi; v += 10) bins.push({ lo: v, hi: v + 10, ri: 0, non: 0, riShare: 0, nonShare: 0 });
    const nonCount = windows.length - riCount;
    for (const w of windows) {
      let idx = Math.min(bins.length - 1, Math.max(0, Math.floor((w.delta - lo) / 10)));
      const target = w.delta >= threshold ? bins[idx] : bins[idx];
      if (w.delta >= threshold) target.ri += 1;
      else target.non += 1;
    }
    for (const b of bins) {
      b.riShare = riCount ? b.ri / riCount : 0;
      b.nonShare = nonCount ? b.non / nonCount : 0;
    }
    const maxShare = Math.max(0.01, ...bins.map((b) => Math.max(b.riShare, b.nonShare)));
    const axisMax = Math.max(0.1, Math.ceil(maxShare * 10 - 1e-9) / 10);
    const axis = { max: axisMax, ticks: [0, axisMax / 2, axisMax], step: axisMax / 2 };
    let riMode = bins[0];
    let nonMode = bins[0];
    for (const b of bins) {
      if (b.ri > riMode.ri) riMode = b;
      if (b.non > nonMode.non) nonMode = b;
    }
    return { bins, lo, hi, riCount, nonCount, total: windows.length, axis, riMode, nonMode };
  }, [windows, threshold]);

  const width = Math.max(280, size.width || 600);
  const height = 262;
  const margin = { left: 44, right: 12, top: 16, bottom: 40 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const centerY = margin.top + plotH / 2;
  const halfH = plotH / 2 - 8;
  const binW = plotW / stats.bins.length;
  const xOf = (v: number) => margin.left + ((v - stats.lo) / (stats.hi - stats.lo)) * plotW;
  const tickStep = stats.hi - stats.lo > 140 ? 20 : stats.hi - stats.lo > 70 ? 20 : 10;
  const xTicks: number[] = [];
  for (let v = Math.ceil(stats.lo / tickStep) * tickStep; v <= stats.hi; v += tickStep) xTicks.push(v);
  const thresholdInRange = threshold >= stats.lo && threshold <= stats.hi;
  const overallRiRate = stats.total ? stats.riCount / stats.total : 0;

  const footer =
    stats.riCount === 0 ? (
      <>当前筛选下没有达到 ≥ {threshold} kt 的 RI 窗口；所有有效窗口都归入非 RI 组。可降低阈值后观察对比。</>
    ) : stats.nonCount === 0 ? (
      <>当前筛选下所有有效窗口均达到 RI 阈值，非 RI 组为空。可提高阈值或放宽筛选后再比较。</>
    ) : (
      <>
        RI 窗口最集中于 <strong>{rangeLabel(stats.riMode.lo, stats.riMode.hi)}</strong>（占 RI 组 {fmtPct(stats.riMode.riShare * 100)}）；非 RI 窗口最集中于 <strong>{rangeLabel(stats.nonMode.lo, stats.nonMode.hi)}</strong>（占非 RI 组 {fmtPct(stats.nonMode.nonShare * 100)}）。两组由阈值直接划分，分布不重叠。
      </>
    );

  const tipBin = tip ? stats.bins[tip.index] : null;

  return (
    <ChartCard
      index="FIG. 07"
      tag="WIND CHANGE DISTRIBUTION"
      title="24 h 风速变化分布"
      subtitle="分别统计 RI 与非 RI 窗口的 ΔV24 分布，并归一化为组内占比，以便直接比较形态。"
      footer={footer}
      className="delta-card"
    >
      <div className="compare-legend">
        <span>
          <i className="compare-dot compare-dot--ri" />
          快速增强窗口 <em>ΔV24 ≥ {threshold} kt</em> · 向上
        </span>
        <span>
          <i className="compare-dot compare-dot--non" />
          非 RI 窗口 <em>ΔV24 &lt; {threshold} kt</em> · 向下
        </span>
        <span className="compare-legend__note">纵轴：占组内窗口比例</span>
      </div>
      <div className="butterfly-wrap" ref={ref}>
        <svg width={width} height={height} viewBox={"0 0 " + width + " " + height} role="img" aria-label="RI 与非 RI 窗口的 24 小时风速变化分布对比">
          <defs>
            <linearGradient id="bfRi" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#f19a72" />
              <stop offset="100%" stopColor="#df583c" />
            </linearGradient>
            <linearGradient id="bfNon" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5b9fa5" />
              <stop offset="100%" stopColor="#28626b" />
            </linearGradient>
          </defs>
          {stats.axis.ticks.map((t) => {
            const pctOfAxis = t / stats.axis.max;
            return (
              <g key={t} aria-hidden="true">
                <line x1={margin.left} x2={width - margin.right} y1={centerY - pctOfAxis * halfH} y2={centerY - pctOfAxis * halfH} className="bf-grid" />
                <line x1={margin.left} x2={width - margin.right} y1={centerY + pctOfAxis * halfH} y2={centerY + pctOfAxis * halfH} className="bf-grid" />
              <text x={margin.left - 8} y={centerY - pctOfAxis * halfH + 3} textAnchor="end" className="bf-axis-label">
                  {(t * 100).toFixed(Number.isInteger(t * 100) ? 0 : 1)}%
              </text>
                {t > 0 ? (
                  <text x={margin.left - 8} y={centerY + pctOfAxis * halfH + 3} textAnchor="end" className="bf-axis-label">
                    {(t * 100).toFixed(Number.isInteger(t * 100) ? 0 : 1)}%
                  </text>
                ) : null}
              </g>
            );
          })}
          <line x1={margin.left} x2={width - margin.right} y1={centerY} y2={centerY} className="bf-zero" aria-hidden="true" />
          {xTicks.map((v) => (
            <g key={v} aria-hidden="true">
              <line x1={xOf(v)} x2={xOf(v)} y1={centerY - 3} y2={centerY + 3} className="bf-zero" />
              <text x={xOf(v)} y={height - 20} textAnchor="middle" className="bf-axis-label">
                {v > 0 ? "+" + v : String(v)}
              </text>
            </g>
          ))}
          <text x={margin.left + plotW / 2} y={height - 4} textAnchor="middle" className="bf-axis-title">
            24 h 风速变化 ΔV24 (kt)
          </text>
          {thresholdInRange ? (
            <g aria-hidden="true">
              <line x1={xOf(threshold)} x2={xOf(threshold)} y1={margin.top - 4} y2={height - margin.bottom + 4} className="bf-threshold" />
              <text x={xOf(threshold) + 5} y={margin.top + 7} className="bf-threshold-label">
                阈值 +{threshold} kt
              </text>
            </g>
          ) : null}
          {stats.bins.map((b, index) => {
            const x = margin.left + index * binW;
            const w = Math.max(1.5, binW - 2.2);
            const riH = stats.axis.max ? Math.min(halfH, (b.riShare / stats.axis.max) * halfH) : 0;
            const nonH = stats.axis.max ? Math.min(halfH, (b.nonShare / stats.axis.max) * halfH) : 0;
            const active = tip?.index === index;
            return (
              <g key={b.lo}>
                {active ? <rect x={x} y={margin.top - 4} width={binW} height={plotH + 8} fill="rgba(230,95,67,0.07)" rx={2} /> : null}
                {b.ri > 0 ? <rect x={x + 1.1} y={centerY - Math.max(0.9, riH)} width={w} height={Math.max(0.9, riH)} rx={1.3} fill="url(#bfRi)" opacity={active ? 1 : 0.92} /> : null}
                {b.non > 0 ? <rect x={x + 1.1} y={centerY} width={w} height={Math.max(0.9, nonH)} rx={1.3} fill="url(#bfNon)" opacity={active ? 1 : 0.88} /> : null}
                <rect
                  x={x}
                  y={margin.top - 4}
                  width={binW}
                  height={plotH + 8}
                  fill="transparent"
                  style={{ cursor: "crosshair" }}
                  onPointerEnter={(e) => setTip({ x: e.clientX, y: e.clientY, index })}
                  onPointerMove={(e) => setTip((t) => (t && t.index === index ? { x: e.clientX, y: e.clientY, index } : t))}
                  onPointerLeave={() => setTip((t) => (t && t.index === index ? null : t))}
                />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="compare-foot-chips">
        <span>
          <i className="compare-dot compare-dot--ri" />
          RI 窗口 {stats.riCount.toLocaleString("en-US")} 个
        </span>
        <span>
          <i className="compare-dot compare-dot--non" />
          非 RI 窗口 {stats.nonCount.toLocaleString("en-US")} 个
        </span>
        <span>RI 窗口整体占比 {fmtPct(overallRiRate * 100, 1)}</span>
      </div>
      {tip && tipBin ? (
        <FloatingTip x={tip.x} y={tip.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>{rangeLabel(tipBin.lo, tipBin.hi)}</strong>
              <span>ΔV24 BIN</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>RI 窗口</span>
                <strong>{tipBin.ri} 个 · 占 RI 组 {fmtPct(tipBin.riShare * 100, 1)}</strong>
              </div>
              <div>
                <span>非 RI 窗口</span>
                <strong>{tipBin.non} 个 · 占非 RI 组 {fmtPct(tipBin.nonShare * 100, 1)}</strong>
              </div>
              <div>
                <span>该区间合计</span>
                <strong>{tipBin.ri + tipBin.non} 个窗口</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

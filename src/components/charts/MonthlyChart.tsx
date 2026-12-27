import { useMemo, useState, type CSSProperties } from "react";
import { FloatingTip } from "../Tooltip";
import { ChartCard } from "../ChartCard";
import type { RiEvent } from "../../lib/data";
import { fmtInt, fmtPct, MONTH_LABELS, niceAxis } from "../../lib/format";

export function MonthlyChart({ events }: { events: RiEvent[] }) {
  const [tip, setTip] = useState<{ x: number; y: number; month: number } | null>(null);

  const counts = useMemo(() => {
    const arr = new Array<number>(12).fill(0);
    const stormSets = Array.from({ length: 12 }, () => new Set<string>());
    for (const e of events) {
      arr[e.month - 1] += 1;
      stormSets[e.month - 1].add(e.stormId);
    }
    return { counts: arr, storms: stormSets.map((s) => s.size) };
  }, [events]);

  const maxValue = Math.max(0, ...counts.counts);
  const axis = niceAxis(maxValue, 4, true);
  let peakMonth = 1;
  for (let m = 2; m <= 12; m++) {
    if (counts.counts[m - 1] > counts.counts[peakMonth - 1]) peakMonth = m;
  }
  const peakCount = counts.counts[peakMonth - 1];
  const peakShare = events.length ? (peakCount / events.length) * 100 : 0;
  const warmSeason = counts.counts[6] + counts.counts[7] + counts.counts[8] + counts.counts[9];
  const warmShare = events.length ? (warmSeason / events.length) * 100 : 0;
  const tipMonth = tip ? tip.month : null;

  return (
    <ChartCard
      index="FIG. 04"
      tag="SEASONAL CYCLE"
      title="各月份发生频次"
      subtitle="按 RI 起始时刻的 UTC 月份统计；柱顶数字为事件次数。"
      action={
        events.length ? (
          <span className="month-peak-badge">
            <em>PEAK</em> {peakMonth} 月 · {fmtInt(peakCount)} 次
          </span>
        ) : null
      }
      footer={
        events.length ? (
          <>
            <strong>{peakMonth} 月</strong>为峰值月（{fmtInt(peakCount)} 次，占 {fmtPct(peakShare)}）；7–10 月合计占 <strong>{fmtPct(warmShare)}</strong>。
          </>
        ) : (
          "当前筛选下暂无月度数据。"
        )
      }
      className="monthly-card"
    >
      <div className="bar-chart monthly-chart bar-chart--months">
        <div className="bar-chart__y" aria-hidden="true">
          {axis.ticks.map((t) => (
            <span key={t} style={{ bottom: (t / axis.max) * 100 + "%" }}>
              {fmtInt(t)}
            </span>
          ))}
        </div>
        <div className="bar-chart__main">
          <div className="bar-chart__plot">
            {axis.ticks.map((t) => (
              <span key={t} className={"grid-line" + (t === 0 ? " grid-line--base" : "")} style={{ bottom: (t / axis.max) * 100 + "%" }} aria-hidden="true" />
            ))}
            <div className="bar-chart__bars">
              {counts.counts.map((count, index) => {
                const month = index + 1;
                const heightPct = axis.max > 0 ? (count / axis.max) * 100 : 0;
                const isPeak = month === peakMonth && count > 0;
                const style = { "--h": heightPct + "%" } as CSSProperties;
                return (
                  <button
                    key={month}
                    type="button"
                    className={"bar-col" + (isPeak ? " is-peak" : "") + (count === 0 ? " is-empty" : "")}
                    style={style}
                    aria-label={month + " 月：" + count + " 次事件"}
                    onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, month })}
                    onPointerEnter={(e) => setTip({ x: e.clientX, y: e.clientY, month })}
                    onPointerLeave={() => setTip((t) => (t && t.month === month ? null : t))}
                    onFocus={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setTip({ x: r.left + r.width / 2, y: r.top + 20, month });
                    }}
                    onBlur={() => setTip((t) => (t && t.month === month ? null : t))}
                  >
                    <span className="bar-col__fill" style={{ height: heightPct + "%" }} />
                    {count > 0 ? (
                      <span className="bar-col__val" style={{ bottom: "calc(" + heightPct + "% + 5px)" }}>
                        {count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="bar-chart__x" aria-hidden="true">
            {MONTH_LABELS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </div>
      </div>
      {tip && tipMonth !== null ? (
        <FloatingTip x={tip.x} y={tip.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>{tipMonth} 月</strong>
              <span>SEASONAL RI</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>RI 事件</span>
                <strong>{fmtInt(counts.counts[tipMonth - 1])} 次</strong>
              </div>
              <div>
                <span>占当前事件</span>
                <strong>{events.length ? fmtPct((counts.counts[tipMonth - 1] / events.length) * 100, 1) : "—"}</strong>
              </div>
              <div>
                <span>涉及台风</span>
                <strong>{fmtInt(counts.storms[tipMonth - 1])} 个</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

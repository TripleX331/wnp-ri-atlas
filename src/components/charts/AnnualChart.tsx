import { useMemo, useState, type CSSProperties } from "react";
import { FloatingTip } from "../Tooltip";
import { Segmented } from "../Segmented";
import { ChartCard } from "../ChartCard";
import type { RiEvent } from "../../lib/data";
import { fmtInt, fmtPct, niceAxis } from "../../lib/format";

type Metric = "events" | "storms" | "meanDelta";

interface YearDatum {
  year: number;
  events: number;
  storms: number;
  meanDelta: number;
}

export function AnnualChart({ events, yearFrom, yearTo }: { events: RiEvent[]; yearFrom: number; yearTo: number }) {
  const [metric, setMetric] = useState<Metric>("events");
  const [tip, setTip] = useState<{ x: number; y: number; index: number } | null>(null);

  const years = useMemo(() => {
    const out: number[] = [];
    for (let y = yearFrom; y <= yearTo; y++) out.push(y);
    return out;
  }, [yearFrom, yearTo]);

  const data: YearDatum[] = useMemo(() => {
    const map = new Map<number, { events: number; storms: Set<string>; deltaSum: number }>();
    for (const e of events) {
      const rec = map.get(e.year);
      if (rec) {
        rec.events += 1;
        rec.storms.add(e.stormId);
        rec.deltaSum += e.delta;
      } else {
        map.set(e.year, { events: 1, storms: new Set([e.stormId]), deltaSum: e.delta });
      }
    }
    return years.map((year) => {
      const rec = map.get(year);
      const count = rec?.events ?? 0;
      return {
        year,
        events: count,
        storms: rec?.storms.size ?? 0,
        meanDelta: count ? (rec?.deltaSum ?? 0) / count : 0,
      };
    });
  }, [events, years]);

  const valueOf = (d: YearDatum): number => (metric === "events" ? d.events : metric === "storms" ? d.storms : d.meanDelta);
  const values = data.map(valueOf);
  const maxValue = Math.max(0, ...values);
  const axis = niceAxis(maxValue, 4, metric !== "meanDelta");
  const peakIndex = values.reduce((best, v, i) => (v > values[best] ? i : best), 0);
  const peakValue = values[peakIndex];
  const peakYear = data[peakIndex]?.year ?? yearFrom;
  const meanValue =
    metric === "events"
      ? events.length / Math.max(1, data.length)
      : metric === "storms"
        ? data.reduce((s, d) => s + d.storms, 0) / Math.max(1, data.length)
        : events.length
          ? events.reduce((s, e) => s + e.delta, 0) / events.length
          : 0;
  const meanPct = axis.max > 0 ? Math.min(100, (meanValue / axis.max) * 100) : 0;
  const labelEvery = data.length > 30 ? 5 : data.length > 14 ? 2 : 1;
  const fmtTick = (v: number): string => (metric === "meanDelta" ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : fmtInt(v));
  const unit = metric === "events" ? "次" : metric === "storms" ? "个" : "kt";
  const peakShare = metric === "events" && events.length ? (peakValue / events.length) * 100 : 0;
  const isSingle = data.length === 1;
  const tipDatum = tip ? data[tip.index] : null;

  const footer =
    metric === "events" ? (
      <>
        <strong>{peakYear} 年</strong>事件最多（{fmtInt(peakValue)} 次{events.length ? "，占 " + fmtPct(peakShare) : ""}）；{data.length > 1 ? "区间平均每年 " + meanValue.toFixed(1) + " 次。" : "当前仅选中该年份。"}
      </>
    ) : metric === "storms" ? (
      <>
        <strong>{peakYear} 年</strong>涉及台风最多（{fmtInt(peakValue)} 个）；{data.length > 1 ? "区间平均每年 " + meanValue.toFixed(1) + " 个台风发生 RI。" : "当前仅选中该年份。"}
      </>
    ) : (
      <>
        <strong>{peakYear} 年</strong>的平均 24 h 增幅最高（+{peakValue.toFixed(1)} kt）；全期单次事件平均增幅 +{meanValue.toFixed(1)} kt。
      </>
    );

  return (
    <ChartCard
      index="FIG. 03"
      tag="ANNUAL FREQUENCY"
      title="各年份 RI 事件数量"
      subtitle="按代表窗口的起始年份归属；切换指标查看事件数、涉及台风数与平均增幅。"
      action={
        <Segmented<Metric>
          ariaLabel="年度统计指标"
          value={metric}
          onChange={(v) => {
            setMetric(v);
            setTip(null);
          }}
          options={[
            { value: "events", label: "事件数" },
            { value: "storms", label: "涉及台风" },
            { value: "meanDelta", label: "平均增幅" },
          ]}
        />
      }
      footer={footer}
      className="annual-card"
    >
      <div className={"bar-chart annual-chart bar-chart--" + metric + (isSingle ? " bar-chart--single" : "")}>
        <div className="bar-chart__y" aria-hidden="true">
          {axis.ticks.map((t) => (
            <span key={t} style={{ bottom: (t / axis.max) * 100 + "%" }}>
              {fmtTick(t)}
            </span>
          ))}
        </div>
        <div className="bar-chart__main">
          <div className="bar-chart__plot">
            {axis.ticks.map((t) => (
              <span key={t} className={"grid-line" + (t === 0 ? " grid-line--base" : "")} style={{ bottom: (t / axis.max) * 100 + "%" }} aria-hidden="true" />
            ))}
            {meanValue > 0 ? (
              <div className="mean-line" style={{ bottom: meanPct + "%" }} aria-hidden="true">
                <span>均值 {metric === "meanDelta" ? "+" + meanValue.toFixed(1) : meanValue.toFixed(1)}</span>
              </div>
            ) : null}
            <div className="bar-chart__bars">
              {data.map((d, index) => {
                const value = values[index];
                const heightPct = axis.max > 0 ? (value / axis.max) * 100 : 0;
                const isPeak = index === peakIndex && value > 0;
                const style = { "--h": heightPct + "%" } as CSSProperties;
                return (
                  <button
                    key={d.year}
                    type="button"
                    className={"bar-col" + (isPeak ? " is-peak" : "") + (value === 0 ? " is-empty" : "")}
                    style={style}
                    aria-label={d.year + " 年：" + fmtInt(d.events) + " 次事件，" + d.storms + " 个台风，平均增幅 " + (d.events ? "+" + d.meanDelta.toFixed(1) + " kt" : "无")}
                    onPointerMove={(e) => setTip({ x: e.clientX, y: e.clientY, index })}
                    onPointerEnter={(e) => setTip({ x: e.clientX, y: e.clientY, index })}
                    onPointerLeave={() => setTip((t) => (t && t.index === index ? null : t))}
                    onFocus={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setTip({ x: r.left + r.width / 2, y: r.top + 20, index });
                    }}
                    onBlur={() => setTip((t) => (t && t.index === index ? null : t))}
                  >
                    <span className="bar-col__fill" style={{ height: heightPct + "%" }} />
                    {isPeak ? (
                      <span className="bar-col__peak" style={{ bottom: "calc(" + heightPct + "% + 5px)" }}>
                        {metric === "meanDelta" ? "+" + value.toFixed(1) : fmtInt(value)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="bar-chart__x" aria-hidden="true">
            {data.map((d) => {
              const show = (d.year - yearFrom) % labelEvery === 0 || d.year === yearTo;
              return (
                <span key={d.year} className={show ? "" : "is-hidden"}>
                  {d.year}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      {tip && tipDatum ? (
        <FloatingTip x={tip.x} y={tip.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>{tipDatum.year} 年</strong>
              <span>ANNUAL RI</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>RI 事件</span>
                <strong>{fmtInt(tipDatum.events)} 次</strong>
              </div>
              <div>
                <span>涉及台风</span>
                <strong>{fmtInt(tipDatum.storms)} 个</strong>
              </div>
              <div>
                <span>平均 24 h 增幅</span>
                <strong>{tipDatum.events ? "+" + tipDatum.meanDelta.toFixed(1) + " kt" : "—"}</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

import { ArrowUpRight, Info, Sparkles } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { FilterSummary } from "../components/FilterSummary";
import { AnnualChart } from "../components/charts/AnnualChart";
import { MonthlyChart } from "../components/charts/MonthlyChart";
import { SpatialCard } from "../components/charts/SpatialCard";
import { SankeyChart } from "../components/charts/SankeyChart";
import type { RiEvent, Track } from "../lib/data";
import type { PageKey } from "../lib/nav";
import { fmtInt, fmtPct } from "../lib/format";

interface StatsPageProps {
  events: RiEvent[];
  yearFrom: number;
  yearTo: number;
  months: number[];
  threshold: number;
  selectedStorm: Track | null;
  query: string;
  onReset: () => void;
  navigate: (page: PageKey) => void;
}

export function StatsPage({ events, yearFrom, yearTo, months, threshold, selectedStorm, query, onReset, navigate }: StatsPageProps) {
  const count = events.length;
  const stormCount = new Set(events.map((e) => e.stormId)).size;
  const yearCounts = new Map<number, number>();
  const monthCounts = new Array<number>(13).fill(0);
  for (const e of events) {
    yearCounts.set(e.year, (yearCounts.get(e.year) ?? 0) + 1);
    monthCounts[e.month] += 1;
  }
  let peakYear = 0;
  let peakYearCount = 0;
  for (const [year, c] of yearCounts.entries()) {
    if (c > peakYearCount || (c === peakYearCount && year < peakYear)) {
      peakYear = year;
      peakYearCount = c;
    }
  }
  let peakMonth = 1;
  for (let m = 2; m <= 12; m++) {
    if (monthCounts[m] > monthCounts[peakMonth]) peakMonth = m;
  }
  const warmShare = count ? ((monthCounts[7] + monthCounts[8] + monthCounts[9] + monthCounts[10]) / count) * 100 : 0;

  return (
    <div className="page stats-page">
      <header className="page-head">
        <div className="page-head__main">
          <div className="page-kicker">
            <span>03 / PATTERNS &amp; STATISTICS</span>
            <span className="page-kicker__line" />
            <span>RI CLIMATOLOGY</span>
          </div>
          <h1>从年份、季节到海面</h1>
          <p className="page-lead">
            把每一次快速增强还原为时间与空间上的节律：哪一年更活跃、哪个月更集中、增强发生在哪片洋面，以及风速如何跨越强度等级。
          </p>
        </div>
        <div className="page-head__mark" aria-hidden="true">
          03
        </div>
      </header>

      <FilterSummary yearFrom={yearFrom} yearTo={yearTo} months={months} threshold={threshold} selectedStorm={selectedStorm} query={query} />

      {count === 0 ? (
        <div className="card empty-card">
          <EmptyState
            title="当前筛选下暂无统计样本"
            description="统计分析会随左侧筛选条件实时重算。可以降低阈值、放宽月份或扩大年份范围后再查看。"
            action={
              <button type="button" className="btn btn--coral" onClick={onReset}>
                重置筛选条件
              </button>
            }
          />
        </div>
      ) : (
        <>
          <div className="stats-headline">
            <div className="stats-headline__icon">
              <Sparkles size={17} />
            </div>
            <p>
              当前筛选共 <strong>{fmtInt(count)}</strong> 次 RI 事件、涉及 <strong>{fmtInt(stormCount)}</strong> 个台风；
              <strong>{peakYear} 年</strong>事件最多（{fmtInt(peakYearCount)} 次），<strong>{peakMonth} 月</strong>最活跃（{fmtInt(monthCounts[peakMonth])} 次），7–10 月合计占 <strong>{fmtPct(warmShare)}</strong>。
            </p>
            <button type="button" className="text-link" onClick={() => navigate("method")}>
              统计口径 <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="stats-grid">
            <AnnualChart events={events} yearFrom={yearFrom} yearTo={yearTo} />
            <MonthlyChart events={events} />
            <SpatialCard events={events} />
            <SankeyChart events={events} />
          </div>

          <div className="method-note">
            <Info size={15} aria-hidden="true" />
            <p>
              <strong>口径提示：</strong>年、月归属均以代表窗口的起始时刻（UTC）为准；空间网格为 2.5° × 2.5°；强度等级采用中国气象局业务标准的常用近似（按 kt 四舍五入）。RI 事件已合并连续达标窗口，与对比页的 24 h 滑动窗口样本不同。
              <button type="button" className="text-link" onClick={() => navigate("method")}>
                查看完整数据方法 <ArrowUpRight size={13} />
              </button>
            </p>
          </div>
        </>
      )}
    </div>
  );
}

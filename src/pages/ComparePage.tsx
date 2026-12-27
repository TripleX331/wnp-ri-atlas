import { useMemo } from "react";
import { ArrowUpRight, FlaskConical, Info } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { FilterSummary } from "../components/FilterSummary";
import { DeltaButterfly } from "../components/charts/DeltaButterfly";
import { EnvCompare } from "../components/charts/EnvCompare";
import { InitialRateChart, MonthlyRateChart } from "../components/charts/RateCharts";
import { meanEnvForWindows } from "../lib/env";
import type { RiWindow, Track } from "../lib/data";
import type { PageKey } from "../lib/nav";
import { fmtInt, fmtMs, fmtPct, fmtSigned } from "../lib/format";

interface ComparePageProps {
  windows: RiWindow[];
  threshold: number;
  yearFrom: number;
  yearTo: number;
  months: number[];
  selectedStorm: Track | null;
  query: string;
  onReset: () => void;
  navigate: (page: PageKey) => void;
}

export function ComparePage({ windows, threshold, yearFrom, yearTo, months, selectedStorm, query, onReset, navigate }: ComparePageProps) {
  const stats = useMemo(() => {
    let riCount = 0;
    let riInit = 0;
    let riFinal = 0;
    let riDelta = 0;
    let riTyphoon = 0;
    let nonInit = 0;
    let nonFinal = 0;
    let nonDelta = 0;
    let nonTyphoon = 0;
    for (const w of windows) {
      if (w.delta >= threshold) {
        riCount += 1;
        riInit += w.initialWind;
        riFinal += w.finalWind;
        riDelta += w.delta;
        if (w.finalWind >= 64) riTyphoon += 1;
      } else {
        nonInit += w.initialWind;
        nonFinal += w.finalWind;
        nonDelta += w.delta;
        if (w.finalWind >= 64) nonTyphoon += 1;
      }
    }
    const nonCount = windows.length - riCount;
    return {
      total: windows.length,
      riCount,
      nonCount,
      riShare: windows.length ? (riCount / windows.length) * 100 : 0,
      meanDeltaRi: riCount ? riDelta / riCount : 0,
      meanDeltaNon: nonCount ? nonDelta / nonCount : 0,
      meanInitRi: riCount ? riInit / riCount : 0,
      meanInitNon: nonCount ? nonInit / nonCount : 0,
      typhoonShareRi: riCount ? (riTyphoon / riCount) * 100 : 0,
      typhoonShareNon: nonCount ? (nonTyphoon / nonCount) * 100 : 0,
    };
  }, [windows, threshold]);

  const env = useMemo(() => meanEnvForWindows(windows, (w) => w.delta >= threshold), [windows, threshold]);

  return (
    <div className="page compare-page">
      <header className="page-head">
        <div className="page-head__main">
          <div className="page-kicker">
            <span>04 / COMPARE &amp; CONTEXT</span>
            <span className="page-kicker__line" />
            <span>RI VS NON-RI</span>
          </div>
          <h1>快速增强，与<span className="nowrap">非快速增强</span>有何不同？</h1>
          <p className="page-lead">
            把有效 24 h 滑动窗口按阈值分为 RI 与非 RI 两组，比较风速变化、初始强度、逐月发生率与环境背景，观察 RI 窗口的典型特征。
          </p>
        </div>
        <div className="page-head__mark" aria-hidden="true">
          04
        </div>
      </header>

      <FilterSummary yearFrom={yearFrom} yearTo={yearTo} months={months} threshold={threshold} selectedStorm={selectedStorm} query={query} />

      <div className="compare-caveat">
        <Info size={15} aria-hidden="true" />
        <span>
          对比单元为 <strong>24 h 滑动窗口</strong>（窗口间存在重叠），与事件页/统计页合并后的 RI 事件数口径不同。RI / 非 RI 由阈值直接划分；环境差异为月平均气候态背景的对照，不代表事件时刻瞬时环境，也不构成因果结论。
        </span>
      </div>

      {windows.length === 0 ? (
        <div className="card empty-card">
          <EmptyState
            title="当前筛选下暂无有效的 24 h 窗口"
            description="对比分析需要窗口两端均为有效的热带/副热带观测。请调整年份、月份、台风搜索或阈值后再查看。"
            action={
              <button type="button" className="btn btn--coral" onClick={onReset}>
                重置筛选条件
              </button>
            }
          />
        </div>
      ) : (
        <>
          <section className="compare-summary" aria-label="RI 与非 RI 窗口概览">
            <article className="compare-share-card">
              <div className="compare-share-card__head">
                <span className="compare-share-card__kicker">SAMPLE COMPOSITION</span>
                <FlaskConical size={18} aria-hidden="true" />
              </div>
              <div className="compare-share-card__label">RI 窗口占比</div>
              <div className="compare-share-card__value">
                {fmtPct(stats.riShare, 1)}
                <small>阈值 ≥ {threshold} kt / 24 h</small>
              </div>
              <div className="compare-split" aria-hidden="true">
                <span style={{ width: stats.riShare + "%" }} className="compare-split__ri" />
                <span style={{ width: 100 - stats.riShare + "%" }} className="compare-split__non" />
              </div>
              <div className="compare-share-card__legend">
                <span>
                  <i className="compare-dot compare-dot--ri" />
                  RI {fmtInt(stats.riCount)} 个
                </span>
                <span>
                  <i className="compare-dot compare-dot--non" />
                  非 RI {fmtInt(stats.nonCount)} 个
                </span>
                <span className="compare-share-card__total">合计 {fmtInt(stats.total)} 个窗口</span>
              </div>
            </article>

            <article className="duel-card">
              <div className="duel-card__head">
                <span className="duel-card__kicker">MEAN ΔV24</span>
                <i className="duel-card__icon">
                  <ArrowUpRight size={15} />
                </i>
              </div>
              <h2>平均 24 h 风速变化</h2>
              <div className="duel-rows">
                <div className="duel-row">
                  <span>
                    <i className="compare-dot compare-dot--ri" />
                    RI 窗口
                  </span>
                  <strong>{stats.riCount ? fmtSigned(stats.meanDeltaRi, 1) + " kt" : "—"}</strong>
                </div>
                <div className="duel-row">
                  <span>
                    <i className="compare-dot compare-dot--non" />
                    非 RI 窗口
                  </span>
                  <strong>{stats.nonCount ? fmtSigned(stats.meanDeltaNon, 1) + " kt" : "—"}</strong>
                </div>
              </div>
              <div className="duel-card__foot">
                差值 {stats.riCount && stats.nonCount ? fmtSigned(stats.meanDeltaRi - stats.meanDeltaNon, 1) + " kt" : "—"} · RI 均值 ≈ {stats.riCount ? fmtMs(stats.meanDeltaRi) + " m/s" : "—"}
              </div>
            </article>

            <article className="duel-card">
              <div className="duel-card__head">
                <span className="duel-card__kicker">INITIAL INTENSITY</span>
                <i className="duel-card__icon">
                  <ArrowUpRight size={15} />
                </i>
              </div>
              <h2>平均初始风速</h2>
              <div className="duel-rows">
                <div className="duel-row">
                  <span>
                    <i className="compare-dot compare-dot--ri" />
                    RI 窗口
                  </span>
                  <strong>{stats.riCount ? stats.meanInitRi.toFixed(1) + " kt" : "—"}</strong>
                </div>
                <div className="duel-row">
                  <span>
                    <i className="compare-dot compare-dot--non" />
                    非 RI 窗口
                  </span>
                  <strong>{stats.nonCount ? stats.meanInitNon.toFixed(1) + " kt" : "—"}</strong>
                </div>
              </div>
              <div className="duel-card__foot">
                差值 {stats.riCount && stats.nonCount ? fmtSigned(stats.meanInitRi - stats.meanInitNon, 1) + " kt" : "—"} · 初始强度基准的口径对照
              </div>
            </article>

            <article className="duel-card">
              <div className="duel-card__head">
                <span className="duel-card__kicker">REACHING TYPHOON</span>
                <i className="duel-card__icon">
                  <ArrowUpRight size={15} />
                </i>
              </div>
              <h2>24 h 后达台风级（≥64 kt）</h2>
              <div className="duel-rows">
                <div className="duel-row">
                  <span>
                    <i className="compare-dot compare-dot--ri" />
                    RI 窗口
                  </span>
                  <strong>{stats.riCount ? fmtPct(stats.typhoonShareRi, 1) : "—"}</strong>
                </div>
                <div className="duel-row">
                  <span>
                    <i className="compare-dot compare-dot--non" />
                    非 RI 窗口
                  </span>
                  <strong>{stats.nonCount ? fmtPct(stats.typhoonShareNon, 1) : "—"}</strong>
                </div>
              </div>
              <div className="duel-card__foot">
                差值 {stats.riCount && stats.nonCount ? fmtSigned(stats.typhoonShareRi - stats.typhoonShareNon, 1) + " 个百分点" : "—"} · 按 24 h 后风速计算
              </div>
            </article>
          </section>

          <div className="compare-grid">
            <DeltaButterfly windows={windows} threshold={threshold} />
            <InitialRateChart windows={windows} threshold={threshold} />
            <EnvCompare ri={env.ri} nonRi={env.nonRi} />
            <MonthlyRateChart windows={windows} threshold={threshold} />
          </div>

          <div className="method-note">
            <Info size={15} aria-hidden="true" />
            <p>
              <strong>如何理解这些差异：</strong>RI 与非 RI 由阈值定义直接划分，因此风速变化分布不重叠；二者在初始强度、季节与环境背景上的差异属于描述性对照。滑动窗口彼此重叠，未做独立性检验；环境数据为 1991–2020 年月平均气候态，仅代表大尺度背景。
              <button type="button" className="text-link" onClick={() => navigate("method")}>
                查看数据与方法 <ArrowUpRight size={13} />
              </button>
            </p>
          </div>
        </>
      )}
    </div>
  );
}

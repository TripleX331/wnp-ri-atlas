import { ArrowRight, ArrowUpRight, CalendarRange, Compass, Flame, MapPin, Wind } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { MapView } from "../components/MapView";
import { EmptyState } from "../components/EmptyState";
import { TRACK_META, describeHotspot, topHotspot, type RiEvent, type RiWindow, type Track } from "../lib/data";
import type { PageKey } from "../lib/nav";
import { fmtDateTime, fmtInt, fmtLatLon, fmtMs, fmtPct } from "../lib/format";

interface OverviewPageProps {
  events: RiEvent[];
  baseStorms: Track[];
  filteredWindows: RiWindow[];
  riWindowCount: number;
  threshold: number;
  months: number[];
  selectedEventId: string | null;
  focusStormId: string | null;
  resetKey: string;
  onSelectEvent: (id: string | null) => void;
  onOpenDossier: (id: string) => void;
  onReset: () => void;
  navigate: (page: PageKey) => void;
}

function HeroSeal() {
  return (
    <div className="hero-seal" aria-hidden="true">
      <svg viewBox="0 0 200 200" className="hero-seal__svg">
        <defs>
          <path id="hero-seal-path" d="M 100,100 m -78,0 a 78,78 0 1,1 156,0 a 78,78 0 1,1 -156,0" />
        </defs>
        <circle cx="100" cy="100" r="96" fill="none" stroke="currentColor" strokeOpacity="0.16" />
        <circle cx="100" cy="100" r="62" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeDasharray="1.5 5" />
        <g className="hero-seal__ring">
          <text className="hero-seal__text">
            <textPath href="#hero-seal-path" startOffset="0">
              RAPID INTENSIFICATION · WESTERN NORTH PACIFIC · 1980—2025 ·
            </textPath>
          </text>
        </g>
        <g transform="translate(100 100)">
          <g transform="translate(-53 -53)">
            <BrandMark size={106} className="hero-seal__mark" />
          </g>
        </g>
        <g className="hero-seal__tick" fill="currentColor">
          <circle cx="100" cy="8" r="1.4" />
          <circle cx="100" cy="192" r="1.4" />
          <circle cx="8" cy="100" r="1.4" />
          <circle cx="192" cy="100" r="1.4" />
        </g>
        <text x="100" y="191" textAnchor="middle" className="hero-seal__caption">
          RI ATLAS · 46 SEASONS
        </text>
      </svg>
    </div>
  );
}

export function OverviewPage({
  events,
  baseStorms,
  filteredWindows,
  riWindowCount,
  threshold,
  months,
  selectedEventId,
  focusStormId,
  resetKey,
  onSelectEvent,
  onOpenDossier,
  onReset,
  navigate,
}: OverviewPageProps) {
  const eventCount = events.length;
  const stormCount = new Set(events.map((e) => e.stormId)).size;
  const meanDelta = eventCount ? events.reduce((s, e) => s + e.delta, 0) / eventCount : 0;
  const meanInitial = eventCount ? events.reduce((s, e) => s + e.initialWind, 0) / eventCount : 0;
  const meanFinal = eventCount ? events.reduce((s, e) => s + e.finalWind, 0) / eventCount : 0;
  const riShare = filteredWindows.length ? (riWindowCount / filteredWindows.length) * 100 : 0;
  const maxEvent = events.reduce<RiEvent | null>((best, e) => (!best || e.delta > best.delta ? e : best), null);
  const topEvents = [...events].sort((a, b) => b.delta - a.delta || b.ts - a.ts).slice(0, 5);
  const topDelta = topEvents.length ? topEvents[0].delta : 1;
  const stormShare = baseStorms.length ? (stormCount / baseStorms.length) * 100 : 0;

  const yearCounts = new Map<number, number>();
  const monthCounts = new Array<number>(13).fill(0);
  for (const e of events) {
    yearCounts.set(e.year, (yearCounts.get(e.year) ?? 0) + 1);
    monthCounts[e.month] += 1;
  }
  let peakYear = 0;
  let peakYearCount = 0;
  for (const [year, count] of yearCounts.entries()) {
    if (count > peakYearCount || (count === peakYearCount && year < peakYear)) {
      peakYear = year;
      peakYearCount = count;
    }
  }
  let peakMonth = 0;
  let peakMonthCount = 0;
  for (let m = 1; m <= 12; m++) {
    if (monthCounts[m] > peakMonthCount) {
      peakMonth = m;
      peakMonthCount = monthCounts[m];
    }
  }
  const seasonShare = eventCount ? (monthCounts[7] + monthCounts[8] + monthCounts[9] + monthCounts[10]) / eventCount * 100 : 0;
  const hotspot = topHotspot(events, 5);
  const hotspotLabel = hotspot ? describeHotspot(hotspot, 5) : "";
  const peakShare = eventCount ? (peakYearCount / eventCount) * 100 : 0;
  const hotspotShare = hotspot && eventCount ? (hotspot.count / eventCount) * 100 : 0;
  const seasonLabel = TRACK_META.period[0] + "—" + TRACK_META.period[1];
  const hasFilters = focusStormId !== null;

  return (
    <div className="page overview-page">
      <section className="hero">
        <div className="hero__copy">
          <div className="hero__kicker">
            <span className="hero__kicker-line" />
            <span>WESTERN NORTH PACIFIC · RAPID INTENSIFICATION ATLAS</span>
          </div>
          <h1 className="hero__title">
            西北太平洋台风
            <br />
            <span className="hero__title-em">快速增强</span>事件查询工具
          </h1>
          <p className="hero__lead">
            以 NOAA IBTrACS v04r01 最佳路径资料为基础，检索 {seasonLabel} 年西北太平洋热带气旋在 24 小时内风速跃升达到阈值的时刻，回看路径、强度变化与空间节律。
          </p>
          <div className="hero__meta">
            <span>
              <strong>{seasonLabel}</strong> 完整风季
            </span>
            <span className="hero__meta-dot" />
            <span>
              <strong>{fmtInt(TRACK_META.stormCount)}</strong> 条最佳路径
            </span>
            <span className="hero__meta-dot" />
            <span>
              <strong>{fmtInt(TRACK_META.windowCount)}</strong> 个有效 24 h 窗口
            </span>
          </div>
          <div className="hero__links">
            <a href="#/stats" className="text-link" onClick={(e) => { e.preventDefault(); navigate("stats"); }}>
              查看统计洞察 <ArrowRight size={14} />
            </a>
            <a href="#/method" className="text-link text-link--muted" onClick={(e) => { e.preventDefault(); navigate("method"); }}>
              了解数据口径 <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
        <HeroSeal />
      </section>

      <section className="kpi-ledger" aria-label="当前筛选概览">
        <article className="kpi kpi--primary">
          <div className="kpi__head">
            <span className="kpi__idx">01</span>
            <span>快速增强事件</span>
            <em>RI EVENTS</em>
          </div>
          <div className="kpi__value">
            {fmtInt(eventCount)}
            <small>次</small>
          </div>
          <div className="kpi__foot">
            {filteredWindows.length ? (
              <>达标窗口占全部有效 24 h 窗口的 <b>{fmtPct(riShare)}</b></>
            ) : (
              "当前范围暂无有效 24 h 窗口"
            )}
          </div>
        </article>
        <article className="kpi">
          <div className="kpi__head">
            <span className="kpi__idx">02</span>
            <span>涉及台风</span>
            <em>STORMS</em>
          </div>
          <div className="kpi__value">
            {fmtInt(stormCount)}
            <small>个</small>
          </div>
          <div className="kpi__foot">
            {baseStorms.length ? (
              <>占当前筛选台风（{fmtInt(baseStorms.length)} 个）的 <b>{fmtPct(stormShare)}</b></>
            ) : (
              "当前筛选范围内暂无台风"
            )}
          </div>
        </article>
        <article className="kpi">
          <div className="kpi__head">
            <span className="kpi__idx">03</span>
            <span>平均 24 h 增幅</span>
            <em>MEAN ΔV24</em>
          </div>
          <div className="kpi__value">
            {eventCount ? "+" : ""}
            {meanDelta.toFixed(1)}
            <small>kt</small>
          </div>
          <div className="kpi__foot">
            {eventCount ? (
              <>初始 {meanInitial.toFixed(1)} → 增强后 {meanFinal.toFixed(1)} kt · ≈ {fmtMs(meanDelta)} m/s</>
            ) : (
              "暂无事件可计算平均增幅"
            )}
          </div>
        </article>
        <article className="kpi">
          <div className="kpi__head">
            <span className="kpi__idx">04</span>
            <span>最大单次增幅</span>
            <em>PEAK ΔV24</em>
          </div>
          <div className={"kpi__value" + (maxEvent ? " kpi__value--coral" : "")}>
            {maxEvent ? "+" + maxEvent.delta : "—"}
            {maxEvent ? <small>kt</small> : null}
          </div>
          <div className="kpi__foot kpi__foot--storm">
            {maxEvent ? (
              <>
                <span>{maxEvent.stormName === "UNNAMED" ? "未命名" : maxEvent.stormName}</span>
                <span>{maxEvent.season} · {fmtDateTime(maxEvent.ts, false)} UTC</span>
              </>
            ) : (
              "当前筛选下暂无 RI 事件"
            )}
          </div>
        </article>
      </section>

      <MapView
        storms={baseStorms}
        events={events}
        threshold={threshold}
        months={months}
        selectedEventId={selectedEventId}
        focusStormId={focusStormId}
        resetKey={resetKey}
        onSelectEvent={onSelectEvent}
        onOpenDossier={onOpenDossier}
        onResetFilters={onReset}
      />

      <section className="overview-lower">
        <article className="panel focus-panel">
          <header className="panel__head">
            <div>
              <div className="figure-kicker">
                <span>FIG. 02</span>
                <span className="figure-kicker__line" />
                <span>STRONGEST RI EVENTS</span>
              </div>
              <h2>最强跃升</h2>
              <p>按 24 h 风速增幅排序的前 5 次 RI 事件，点击查看档案。</p>
            </div>
            <button type="button" className="panel-link" onClick={() => navigate("events")}>
              全部事件 <ArrowUpRight size={14} />
            </button>
          </header>
          {topEvents.length ? (
            <div className="focus-list">
              {topEvents.map((e, index) => {
                const name = e.stormName === "UNNAMED" ? "未命名" : e.stormName;
                return (
                  <button
                    key={e.id}
                    type="button"
                    className="focus-row"
                    onClick={() => onOpenDossier(e.id)}
                    aria-label={"查看 " + name + " " + e.season + " 年 RI 事件档案"}
                  >
                    <span className="focus-row__rank">0{index + 1}</span>
                    <span className="focus-row__main">
                      <span className="focus-row__title">
                        <strong>{name}</strong>
                        <em>{e.season}</em>
                      </span>
                      <span className="focus-row__meta">
                        {fmtDateTime(e.ts)} UTC · {fmtLatLon(e.lat, e.lon)} · {e.initialWind} → {e.finalWind} kt
                      </span>
                      <span className="focus-row__bar" aria-hidden="true">
                        <i style={{ width: Math.max(8, (e.delta / topDelta) * 100) + "%" }} />
                      </span>
                    </span>
                    <span className="focus-row__delta">
                      +{e.delta}
                      <small>kt</small>
                    </span>
                    <ArrowUpRight size={16} className="focus-row__arrow" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ) : (
            <EmptyState
              compact
              title={hasFilters ? "该台风在当前条件下没有 RI 事件" : "当前筛选下没有 RI 事件"}
              description="可以降低 24 h 增幅阈值、放宽月份或年份范围后重试。"
              action={
                <button type="button" className="btn btn--small btn--ghost" onClick={onReset}>
                  重置筛选
                </button>
              }
            />
          )}
          <div className="panel__foot">
            <span>共 {fmtInt(eventCount)} 次事件 · 阈值 ≥ {threshold} kt / 24 h</span>
            <button type="button" className="text-link" onClick={() => navigate("events")}>
              浏览事件明细 <ArrowRight size={13} />
            </button>
          </div>
        </article>

        <article className="panel readout-panel">
          <header className="panel__head panel__head--dark">
            <div>
              <div className="figure-kicker figure-kicker--light">
                <span>READOUT</span>
                <span className="figure-kicker__line" />
                <span>QUICK SIGNALS</span>
              </div>
              <h2>快速解读</h2>
              <p>随筛选条件实时重算的三条线索。</p>
            </div>
            <span className="readout-panel__glyph" aria-hidden="true">
              <Compass size={26} strokeWidth={1.3} />
            </span>
          </header>
          {eventCount > 0 ? (
            <div className="readout-list">
              <div className="readout-item">
                <div className="readout-item__icon">
                  <CalendarRange size={16} />
                </div>
                <div className="readout-item__body">
                  <span className="readout-item__label">年度峰值</span>
                  <h3>
                    {peakYear} 年 <em>{peakYearCount} 次</em>
                  </h3>
                  <p>
                    占当前命中事件的 {fmtPct(peakShare)}；{yearCounts.size > 1 ? "共 " + yearCounts.size + " 个年份出现 RI 事件。" : "当前仅选中这一个年份。"}
                  </p>
                </div>
              </div>
              <div className="readout-item">
                <div className="readout-item__icon">
                  <Flame size={16} />
                </div>
                <div className="readout-item__body">
                  <span className="readout-item__label">季节节律</span>
                  <h3>
                    {peakMonth} 月 <em>{peakMonthCount} 次</em>
                  </h3>
                  <p>
                    {peakMonth} 月占 {fmtPct(eventCount ? (peakMonthCount / eventCount) * 100 : 0)}；7–10 月合计贡献 {fmtPct(seasonShare)}。
                  </p>
                </div>
              </div>
              <div className="readout-item">
                <div className="readout-item__icon">
                  <MapPin size={16} />
                </div>
                <div className="readout-item__body">
                  <span className="readout-item__label">空间热点</span>
                  <h3>
                    {hotspotLabel} <em>{hotspot?.count ?? 0} 次</em>
                  </h3>
                  <p>
                    5° 网格 {hotspot?.lonMin}–{(hotspot?.lonMin ?? 0) + 5}°E / {hotspot?.latMin}–{(hotspot?.latMin ?? 0) + 5}°N，占当前事件的 {fmtPct(hotspotShare)}。
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="readout-empty">
              <Wind size={26} strokeWidth={1.4} />
              <p>当前条件下没有可解读的 RI 事件。调整左侧筛选后，这里会自动更新。</p>
            </div>
          )}
          <div className="readout-panel__cta">
            <button type="button" className="btn btn--coral btn--full" onClick={() => navigate("stats")}>
              查看完整统计分析
              <ArrowUpRight size={15} />
            </button>
            <button type="button" className="btn btn--ghost-dark btn--full" onClick={() => navigate("compare")}>
              对比 RI 与非 RI 窗口
            </button>
          </div>
        </article>
      </section>
    </div>
  );
}

import { useEffect, type CSSProperties } from "react";
import { RotateCcw, X } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { DualRange } from "./DualRange";
import { StormSearch } from "./StormSearch";
import { NAV_ITEMS, type PageKey } from "../lib/nav";
import { ALL_MONTHS, THRESHOLD_MAX, THRESHOLD_MIN, THRESHOLD_PRESETS, THRESHOLD_STEP, type Track } from "../lib/data";
import { fmtInt, fmtMonthList, fmtMs } from "../lib/format";

interface SidebarProps {
  page: PageKey;
  yearFrom: number;
  yearTo: number;
  onYearChange: (from: number, to: number) => void;
  months: number[];
  onToggleMonth: (month: number) => void;
  onAllMonths: () => void;
  threshold: number;
  onThresholdChange: (value: number) => void;
  allTracks: Track[];
  selectedStorm: Track | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSelectStorm: (storm: Track) => void;
  onClearSearch: () => void;
  onReset: () => void;
  eventCount: number;
  stormCount: number;
  open: boolean;
  onClose: () => void;
}

export function Sidebar({
  page,
  yearFrom,
  yearTo,
  onYearChange,
  months,
  onToggleMonth,
  onAllMonths,
  threshold,
  onThresholdChange,
  allTracks,
  selectedStorm,
  query,
  onQueryChange,
  onSelectStorm,
  onClearSearch,
  onReset,
  eventCount,
  stormCount,
  open,
  onClose,
}: SidebarProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const mq = window.matchMedia("(max-width: 1120px)");
    const sync = () => {
      document.body.classList.toggle("sidebar-locked", open && mq.matches);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => {
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", sync);
      document.body.classList.remove("sidebar-locked");
    };
  }, [open, onClose]);

  const thresholdPct = ((threshold - THRESHOLD_MIN) / (THRESHOLD_MAX - THRESHOLD_MIN)) * 100;
  const allMonthsSelected = months.length === 12;

  return (
    <>
      <button
        type="button"
        className={"sidebar-backdrop" + (open ? " is-open" : "")}
        aria-label="关闭筛选面板"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        onClick={onClose}
      />
      <aside className={"sidebar" + (open ? " is-open" : "")} id="app-sidebar" aria-label="导航与筛选">
        <div className="sidebar__scroll">
          <header className="brand">
            <a
              className="brand__link"
              href="#/overview"
              onClick={(e) => {
                onClose();
                if (page === "overview") {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              aria-label="RI ATLAS 首页"
            >
              <BrandMark size={44} className="brand__mark" />
              <span className="brand__text">
                <span className="brand__latin">RI ATLAS</span>
                <span className="brand__zh">
                  西北太平洋台风
                  <br />
                  快速增强事件查询工具
                </span>
              </span>
            </a>
            <button type="button" className="sidebar__close" onClick={onClose} aria-label="关闭筛选面板">
              <X size={18} />
            </button>
          </header>

          <div className="sidebar__rule" />

          <div className="side-section">
            <div className="side-kicker">
              <span>探索</span>
              <em>EXPLORE</em>
            </div>
            <nav className="side-nav" aria-label="页面导航">
              {NAV_ITEMS.map((item) => {
                const active = item.key === page;
                return (
                  <a
                    key={item.key}
                    href={item.href}
                    className={"side-nav__item" + (active ? " is-active" : "")}
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => {
                      onClose();
                      if (active) {
                        e.preventDefault();
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }
                    }}
                  >
                    <span className="side-nav__num">{item.num}</span>
                    <span className="side-nav__label">{item.label}</span>
                    <span className="side-nav__en">{item.en}</span>
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="sidebar__rule sidebar__rule--soft" />

          <div className="side-section side-section--filters">
            <div className="filter-head">
              <div className="side-kicker">
                <span>筛选条件</span>
                <em>FILTERS</em>
              </div>
              <button type="button" className="filter-reset" onClick={onReset} title="恢复默认筛选">
                <RotateCcw size={11} />
                <span>重置</span>
              </button>
            </div>

            <div className="filter-group">
              <label className="filter-label" htmlFor="storm-search-input">
                台风名称或编号
              </label>
              <StormSearch
                tracks={allTracks}
                selectedStorm={selectedStorm}
                query={query}
                onQueryChange={onQueryChange}
                onSelect={onSelectStorm}
                onClear={onClearSearch}
              />
            </div>

            <div className="filter-group">
              <div className="filter-group__head">
                <span className="filter-label">年份范围</span>
                <div className="filter-links">
                  <button type="button" onClick={() => onYearChange(2016, 2025)}>
                    近 10 年
                  </button>
                  <button type="button" onClick={() => onYearChange(1980, 2025)}>
                    全部
                  </button>
                </div>
              </div>
              <div className="range-values" aria-live="polite">
                <span className="range-values__cap">风季</span>
                <strong>{yearFrom}</strong>
                <em>—</em>
                <strong>{yearTo}</strong>
              </div>
              <DualRange min={1980} max={2025} from={yearFrom} to={yearTo} onChange={onYearChange} />
            </div>

            <div className="filter-group">
              <div className="filter-group__head">
                <span className="filter-label">发生月份</span>
                <button type="button" className="filter-text-btn" onClick={onAllMonths}>
                  全选
                </button>
              </div>
              <div className="month-grid" role="group" aria-label="选择发生月份">
                {ALL_MONTHS.map((month) => {
                  const selected = months.includes(month);
                  return (
                    <button
                      key={month}
                      type="button"
                      className={"month-pill" + (selected ? " is-active" : "")}
                      aria-pressed={selected}
                      onClick={() => onToggleMonth(month)}
                    >
                      {month}月
                    </button>
                  );
                })}
              </div>
              <p className="filter-hint">按增强起始时刻的 UTC 月份筛选</p>
            </div>

            <div className="filter-group">
              <div className="filter-group__head">
                <span className="filter-label">24 h 风速增幅阈值</span>
                <span className="filter-chip">RI 判定</span>
              </div>
              <div className="threshold-readout">
                <div className="threshold-main">
                  <span className="threshold-main__ge">≥</span>
                  <strong>{threshold}</strong>
                  <span className="threshold-main__unit">kt</span>
                </div>
                <div className="threshold-sub">
                  ≈ {fmtMs(threshold)} m/s
                  <span>每 24 小时</span>
                </div>
              </div>
              <input
                className="threshold-range"
                type="range"
                min={THRESHOLD_MIN}
                max={THRESHOLD_MAX}
                step={THRESHOLD_STEP}
                value={threshold}
                aria-label="24 小时风速增幅阈值（节）"
                aria-valuetext={threshold + " 节每 24 小时"}
                onChange={(e) => onThresholdChange(Number(e.target.value))}
                style={{ "--pct": thresholdPct + "%" } as CSSProperties}
              />
              <div className="threshold-scale" aria-hidden="true">
                <span>20</span>
                <span>30</span>
                <span>40</span>
                <span>50</span>
                <span>60 kt</span>
              </div>
              <div className="preset-row" role="group" aria-label="常用阈值">
                <span>常用</span>
                {THRESHOLD_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={"preset-pill" + (threshold === preset ? " is-active" : "")}
                    aria-pressed={threshold === preset}
                    onClick={() => onThresholdChange(preset)}
                  >
                    {preset}
                  </button>
                ))}
                <span className="preset-row__unit">kt / 24h</span>
              </div>
              <p className="filter-hint">经典 RI 定义为 30 kt / 24 h；降低阈值可纳入更多增强过程。</p>
            </div>

            <div className="filter-result" aria-live="polite">
              <div className="filter-result__top">
                <span className="pulse-dot" aria-hidden="true" />
                <span>当前命中</span>
                <span className="filter-result__tag">≥ {threshold} kt</span>
              </div>
              <div className="filter-result__main">
                <strong>{fmtInt(eventCount)}</strong>
                <span>次 RI 事件</span>
              </div>
              <div className="filter-result__sub">
                涉及 {fmtInt(stormCount)} 个台风 · {fmtMonthList(months)}
              </div>
            </div>
          </div>

          <div className="sidebar__rule sidebar__rule--soft" />
          <footer className="sidebar__foot">
            <div className="sidebar__source">
              <span className="source-dot" aria-hidden="true" />
              NOAA NCEI · IBTrACS v04r01
            </div>
            <div>1980—2025 · 95°E–180°E · 0°–55°N</div>
            <div className="sidebar__coord">数据更新时间 2026-12-24 · UTC 口径</div>
          </footer>
        </div>
      </aside>
    </>
  );
}

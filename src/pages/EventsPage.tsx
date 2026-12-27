import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronLeft, ChevronRight, ChevronsUpDown, Download, MapPin } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { FilterSummary } from "../components/FilterSummary";
import { IntensityBadge } from "../components/IntensityBadge";
import type { RiEvent, Track } from "../lib/data";
import { fmtDateTime, fmtEventEnd, fmtInt, fmtLatLon, fmtMs } from "../lib/format";
import { intensityOf, riInkColor } from "../lib/theme";

type SortKey = "time" | "initial" | "final" | "delta";
type SortDir = "asc" | "desc";

interface EventsPageProps {
  events: RiEvent[];
  threshold: number;
  yearFrom: number;
  yearTo: number;
  months: number[];
  selectedStorm: Track | null;
  query: string;
  filterKey: string;
  selectedEventId: string | null;
  onOpenEvent: (id: string) => void;
  onExport: () => void;
  onReset: () => void;
}

function pageItems(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current - 1, current, current + 1]);
  if (current <= 4) [2, 3, 4, 5].forEach((p) => pages.add(p));
  if (current >= total - 3) [total - 1, total - 2, total - 3, total - 4].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: Array<number | "ellipsis"> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("ellipsis");
    out.push(p);
  });
  return out;
}

export function EventsPage({
  events,
  threshold,
  yearFrom,
  yearTo,
  months,
  selectedStorm,
  query,
  filterKey,
  selectedEventId,
  onOpenEvent,
  onExport,
  onReset,
}: EventsPageProps) {
  const [sortKey, setSortKey] = useState<SortKey>("time");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setPage(1);
  }, [filterKey]);

  const sorted = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const valueOf = (e: RiEvent): number => {
      if (sortKey === "time") return e.ts;
      if (sortKey === "initial") return e.initialWind;
      if (sortKey === "final") return e.finalWind;
      return e.delta;
    };
    return [...events].sort((a, b) => dir * (valueOf(a) - valueOf(b)) || b.ts - a.ts || b.delta - a.delta);
  }, [events, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [page, currentPage]);

  const startIndex = (currentPage - 1) * pageSize;
  const rows = sorted.slice(startIndex, startIndex + pageSize);
  const endIndex = Math.min(sorted.length, startIndex + pageSize);
  const stormCount = useMemo(() => new Set(events.map((e) => e.stormId)).size, [events]);
  const meanDelta = events.length ? events.reduce((s, e) => s + e.delta, 0) / events.length : 0;

  const handleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
    setPage(1);
  };

  const sortButton = (key: SortKey, label: string) => {
    const active = sortKey === key;
    const ariaSort: "ascending" | "descending" | "none" = active ? (sortDir === "asc" ? "ascending" : "descending") : "none";
    return (
      <button
        type="button"
        className={"sort-btn" + (active ? " is-active" : "")}
        onClick={() => handleSort(key)}
        aria-label={"按" + label + "排序"}
        title={"按" + label + "排序"}
        data-sort={ariaSort}
      >
        <span>{label}</span>
        {active ? sortDir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} /> : <ChevronsUpDown size={12} />}
      </button>
    );
  };

  return (
    <div className="page events-page">
      <header className="page-head">
        <div className="page-head__main">
          <div className="page-kicker">
            <span>02 / EVENT LOG</span>
            <span className="page-kicker__line" />
            <span>RI EVENTS</span>
          </div>
          <h1>快速增强事件明细</h1>
          <p className="page-lead">
            每条记录代表一次合并后的 RI 过程：连续达标的 24 h 窗口合并为一次，取 24 h 增幅最大的窗口作为代表。点击任意事件，查看完整风速演变档案。
          </p>
        </div>
        <div className="page-head__mark" aria-hidden="true">
          02
        </div>
      </header>

      <FilterSummary yearFrom={yearFrom} yearTo={yearTo} months={months} threshold={threshold} selectedStorm={selectedStorm} query={query} />

      <div className="summary-strip">
        <div className="summary-strip__stat">
          <span>命中事件</span>
          <strong>
            {fmtInt(events.length)}
            <small>次</small>
          </strong>
        </div>
        <div className="summary-strip__stat">
          <span>涉及台风</span>
          <strong>
            {fmtInt(stormCount)}
            <small>个</small>
          </strong>
        </div>
        <div className="summary-strip__stat">
          <span>平均 24 h 增幅</span>
          <strong>
            {events.length ? "+" : ""}
            {meanDelta.toFixed(1)}
            <small>kt</small>
          </strong>
        </div>
        <div className="summary-strip__stat summary-strip__stat--threshold">
          <span>当前阈值</span>
          <strong>
            ≥ {threshold}
            <small>kt / 24 h</small>
          </strong>
        </div>
        <div className="summary-strip__actions">
          <button type="button" className="btn btn--small btn--ink" onClick={onExport} disabled={!events.length}>
            <Download size={14} />
            导出当前结果
          </button>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="card empty-card">
          <EmptyState
            title="当前筛选下没有 RI 事件"
            description="可以尝试降低 24 h 增幅阈值、放宽月份或年份范围，或清除台风搜索条件。"
            action={
              <button type="button" className="btn btn--coral" onClick={onReset}>
                重置筛选条件
              </button>
            }
          />
        </div>
      ) : (
        <section className="data-card" aria-label="RI 事件列表">
          <div className="data-card__toolbar">
            <div className="data-card__title">
              <span className="data-card__title-zh">事件列表</span>
              <span className="data-card__title-en">EVENT CATALOGUE</span>
              <span className="data-card__badge">{fmtInt(events.length)}</span>
            </div>
            <div className="data-card__tools">
              <span className="data-card__hint">点击表头可排序</span>
              <label className="page-size">
                <span>每页</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label="每页显示条数"
                >
                  <option value={10}>10 条</option>
                  <option value={15}>15 条</option>
                  <option value={25}>25 条</option>
                </select>
              </label>
            </div>
          </div>

          <div className="table-scroll">
            <table className="event-table">
              <thead>
                <tr>
                  <th scope="col">台风</th>
                  <th scope="col">{sortButton("time", "增强时段 (UTC)")}</th>
                  <th scope="col">起始位置</th>
                  <th scope="col">{sortButton("initial", "初始风速")}</th>
                  <th scope="col">{sortButton("final", "增强后风速")}</th>
                  <th scope="col">{sortButton("delta", "24 h 增幅")}</th>
                  <th scope="col">
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e, index) => {
                  const name = e.stormName === "UNNAMED" ? "未命名" : e.stormName;
                  const initLevel = intensityOf(e.initialWind);
                  const finalLevel = intensityOf(e.finalWind);
                  return (
                    <tr
                      key={e.id}
                      className={"event-row" + (selectedEventId === e.id ? " is-selected" : "")}
                      onClick={() => onOpenEvent(e.id)}
                    >
                      <td>
                        <div className="event-storm">
                          <strong>{name}</strong>
                          <span>
                            {e.season} · {e.stormId}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="event-window">
                          <span>{fmtDateTime(e.ts)}</span>
                          <small>→ {fmtEventEnd(e.ts, e.endTs)} UTC</small>
                        </div>
                      </td>
                      <td>
                        <div className="event-pos">
                          <span>{fmtLatLon(e.lat, e.lon)}</span>
                          <small>
                            {e.lat.toFixed(2)}°N, {e.lon.toFixed(2)}°E
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="event-wind">
                          <span className="event-wind__top">
                            <strong>{e.initialWind}</strong>
                            <em>kt</em>
                          </span>
                          <span className="event-wind__cat">
                            <i style={{ background: initLevel.color }} />
                            {initLevel.label}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="event-wind">
                          <span className="event-wind__top">
                            <strong>{e.finalWind}</strong>
                            <em>kt</em>
                          </span>
                          <span className="event-wind__cat">
                            <i style={{ background: finalLevel.color }} />
                            {finalLevel.label}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="event-delta">
                          <span className="event-delta__pill" style={{ color: riInkColor(e.delta, threshold), borderColor: riInkColor(e.delta, threshold) + "55" }}>
                            +{e.delta}
                            <small>kt</small>
                          </span>
                          <small>≈ {fmtMs(e.delta)} m/s</small>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="row-open"
                          aria-label={"查看 " + name + " " + e.season + " 年 RI 事件档案"}
                          title="查看事件档案"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onOpenEvent(e.id);
                          }}
                        >
                          <ArrowUpRight size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="event-mobile-list">
            {rows.map((e) => {
              const name = e.stormName === "UNNAMED" ? "未命名" : e.stormName;
              const initLevel = intensityOf(e.initialWind);
              const finalLevel = intensityOf(e.finalWind);
              return (
                <div
                  key={e.id}
                  className={"event-mobile-card" + (selectedEventId === e.id ? " is-selected" : "")}
                  role="button"
                  tabIndex={0}
                  aria-label={"查看 " + name + " " + e.season + " 年 RI 事件档案"}
                  onClick={() => onOpenEvent(e.id)}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      onOpenEvent(e.id);
                    }
                  }}
                >
                  <div className="event-mobile-card__head">
                    <div className="event-storm">
                      <strong>{name}</strong>
                      <span>{e.season} · {e.stormId}</span>
                    </div>
                    <span className="event-delta__pill" style={{ color: riInkColor(e.delta, threshold), borderColor: riInkColor(e.delta, threshold) + "55" }}>
                      +{e.delta}<small>kt</small>
                    </span>
                  </div>
                  <div className="event-mobile-card__window">
                    {fmtDateTime(e.ts)} → {fmtEventEnd(e.ts, e.endTs)} UTC
                  </div>
                  <div className="event-mobile-card__metrics">
                    <div>
                      <span>初始风速</span>
                      <strong>{e.initialWind}<small> kt</small></strong>
                      <em><i style={{ background: initLevel.color }} />{initLevel.label}</em>
                    </div>
                    <div>
                      <span>增强后风速</span>
                      <strong>{e.finalWind}<small> kt</small></strong>
                      <em><i style={{ background: finalLevel.color }} />{finalLevel.label}</em>
                    </div>
                    <div>
                      <span>24 h 增幅</span>
                      <strong style={{ color: riInkColor(e.delta, threshold) }}>+{e.delta}<small> kt</small></strong>
                      <em>≈ {fmtMs(e.delta)} m/s</em>
                    </div>
                  </div>
                  <div className="event-mobile-card__foot">
                    <span><MapPin size={12} aria-hidden="true" /> {fmtLatLon(e.lat, e.lon)}</span>
                    <span>查看档案 <ArrowUpRight size={13} aria-hidden="true" /></span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pagination">
            <span className="pagination__info">
              第 {fmtInt(startIndex + 1)}–{fmtInt(endIndex)} 条，共 {fmtInt(sorted.length)} 条
            </span>
            <div className="pagination__controls" role="navigation" aria-label="事件列表分页">
              <button
                type="button"
                className="page-btn page-btn--arrow"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                aria-label="上一页"
              >
                <ChevronLeft size={15} />
              </button>
              {pageItems(currentPage, totalPages).map((item, idx) =>
                item === "ellipsis" ? (
                  <span key={"e" + idx} className="page-ellipsis">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    className={"page-btn" + (item === currentPage ? " is-active" : "")}
                    onClick={() => setPage(item)}
                    aria-label={"第 " + item + " 页"}
                    aria-current={item === currentPage ? "page" : undefined}
                  >
                    {item}
                  </button>
                )
              )}
              <button
                type="button"
                className="page-btn page-btn--arrow"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                aria-label="下一页"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

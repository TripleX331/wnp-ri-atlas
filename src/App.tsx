import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Toast, type ToastState } from "./components/Toast";
import { EventDrawer } from "./components/EventDrawer";
import { BrandMark } from "./components/BrandMark";
import { OverviewPage } from "./pages/OverviewPage";
import { EventsPage } from "./pages/EventsPage";
import { StatsPage } from "./pages/StatsPage";
import { ComparePage } from "./pages/ComparePage";
import { MethodPage } from "./pages/MethodPage";
import {
  ALL_MONTHS,
  ALL_WINDOWS,
  DEFAULT_THRESHOLD,
  TRACK_BY_ID,
  TRACKS,
  extractEvents,
  type RiEvent,
  type Track,
} from "./lib/data";
import { downloadEventsCsv } from "./lib/csv";
import { navByKey, pageFromHash, type PageKey } from "./lib/nav";

const DEFAULT_YEAR_FROM = 1980;
const DEFAULT_YEAR_TO = 2025;
const BASE_TITLE = "西北太平洋台风快速增强事件查询工具 · RI ATLAS";

export default function App() {
  const [page, setPage] = useState<PageKey>(() => pageFromHash(window.location.hash));
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [yearFrom, setYearFrom] = useState(DEFAULT_YEAR_FROM);
  const [yearTo, setYearTo] = useState(DEFAULT_YEAR_TO);
  const [months, setMonths] = useState<number[]>(ALL_MONTHS);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [query, setQuery] = useState("");
  const [selectedStormId, setSelectedStormId] = useState<string | null>(null);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: "success" | "info" = "success") => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash(window.location.hash));
      setDrawerOpen(false);
      setSidebarOpen(false);
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("hashchange", onHash);
    if (!window.location.hash) {
      window.history.replaceState(null, "", "#/overview");
    }
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    document.title = page === "overview" ? BASE_TITLE : navByKey(page).label + " · RI ATLAS";
  }, [page]);

  const navigate = useCallback((next: PageKey) => {
    if (pageFromHash(window.location.hash) === next) {
      setPage(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.location.hash = "#/" + next;
    }
  }, []);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const trimmedQuery = query.trim().toLowerCase();

  const baseStorms = useMemo<Track[]>(() => {
    return TRACKS.filter((storm) => {
      if (storm.season < yearFrom || storm.season > yearTo) return false;
      if (selectedStormId) return storm.id === selectedStormId;
      if (!trimmedQuery) return true;
      return storm.name.toLowerCase().includes(trimmedQuery) || storm.id.toLowerCase().includes(trimmedQuery);
    });
  }, [yearFrom, yearTo, selectedStormId, trimmedQuery]);

  const baseStormIds = useMemo(() => new Set(baseStorms.map((s) => s.id)), [baseStorms]);
  const baseWindows = useMemo(() => ALL_WINDOWS.filter((w) => baseStormIds.has(w.stormId)), [baseStormIds]);
  const monthSet = useMemo(() => new Set(months), [months]);
  const filteredWindows = useMemo(() => baseWindows.filter((w) => monthSet.has(w.month)), [baseWindows, monthSet]);
  const allEvents = useMemo(() => extractEvents(baseWindows, threshold), [baseWindows, threshold]);
  const events = useMemo(() => allEvents.filter((event) => monthSet.has(event.month)), [allEvents, monthSet]);
  const riWindowCount = useMemo(() => {
    let count = 0;
    for (const w of filteredWindows) if (w.delta >= threshold) count += 1;
    return count;
  }, [filteredWindows, threshold]);

  const selectedStorm = selectedStormId ? TRACK_BY_ID[selectedStormId] ?? null : null;
  const selectedEvent = useMemo<RiEvent | null>(() => events.find((e) => e.id === selectedEventId) ?? null, [events, selectedEventId]);

  useEffect(() => {
    if (selectedEventId && !events.some((e) => e.id === selectedEventId)) {
      setSelectedEventId(null);
      setDrawerOpen(false);
    }
  }, [events, selectedEventId]);

  const focusStormId = selectedEvent?.stormId ?? selectedStormId ?? null;
  const resetKey = [yearFrom, yearTo, months.join(","), query, selectedStormId].join("|");
  const filterKey = [yearFrom, yearTo, months.join(","), threshold, selectedStormId, query].join("|");

  const handleYearChange = useCallback((from: number, to: number) => {
    setYearFrom(from);
    setYearTo(to);
  }, []);

  const handleToggleMonth = useCallback((month: number) => {
    setMonths((prev) => {
      if (prev.includes(month)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== month);
      }
      return [...prev, month].sort((a, b) => a - b);
    });
  }, []);

  const handleAllMonths = useCallback(() => setMonths(ALL_MONTHS), []);

  const handleQueryChange = useCallback((value: string) => {
    setSelectedStormId(null);
    setQuery(value);
  }, []);

  const handleSelectStorm = useCallback(
    (storm: Track) => {
      setSelectedStormId(storm.id);
      setQuery("");
      setYearFrom((from) => Math.min(from, storm.season));
      setYearTo((to) => Math.max(to, storm.season));
      setMonths(ALL_MONTHS);
      setSelectedEventId(null);
      setDrawerOpen(false);
      setSidebarOpen(false);
      showToast("已聚焦 " + storm.name + " · " + storm.season + " 年；月份已重置，年份必要时自动扩展", "info");
    },
    [showToast]
  );

  const handleClearSearch = useCallback(() => {
    setSelectedStormId(null);
    setQuery("");
  }, []);

  const handleReset = useCallback(() => {
    setYearFrom(DEFAULT_YEAR_FROM);
    setYearTo(DEFAULT_YEAR_TO);
    setMonths(ALL_MONTHS);
    setThreshold(DEFAULT_THRESHOLD);
    setQuery("");
    setSelectedStormId(null);
    setSelectedEventId(null);
    setDrawerOpen(false);
    showToast("已恢复默认筛选条件：1980–2025 · 全年 · ≥ 30 kt / 24 h", "info");
  }, [showToast]);

  const handleSelectEvent = useCallback((id: string | null) => {
    setSelectedEventId(id);
    if (!id) setDrawerOpen(false);
  }, []);

  const handleOpenDossier = useCallback((id: string) => {
    setSelectedEventId(id);
    setDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);

  const handleLocate = useCallback(
    (event: RiEvent) => {
      setSelectedEventId(event.id);
      setDrawerOpen(false);
      navigate("overview");
    },
    [navigate]
  );

  const handleExport = useCallback(() => {
    if (!events.length) {
      showToast("当前筛选下没有可导出的 RI 事件，请先放宽阈值或筛选范围", "info");
      return;
    }
    const result = downloadEventsCsv(events, threshold, yearFrom, yearTo);
    showToast("已导出 " + result.count + " 条 RI 事件 · " + result.filename);
  }, [events, threshold, yearFrom, yearTo, showToast]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <Sidebar
        page={page}
        yearFrom={yearFrom}
        yearTo={yearTo}
        onYearChange={handleYearChange}
        months={months}
        onToggleMonth={handleToggleMonth}
        onAllMonths={handleAllMonths}
        threshold={threshold}
        onThresholdChange={setThreshold}
        allTracks={TRACKS}
        selectedStorm={selectedStorm}
        query={query}
        onQueryChange={handleQueryChange}
        onSelectStorm={handleSelectStorm}
        onClearSearch={handleClearSearch}
        onReset={handleReset}
        eventCount={events.length}
        stormCount={new Set(events.map((e) => e.stormId)).size}
        open={sidebarOpen}
        onClose={closeSidebar}
      />

      <div className="app-main">
        <Topbar page={page} eventCount={events.length} menuOpen={sidebarOpen} onMenu={() => setSidebarOpen(true)} onExport={handleExport} />
        <main id="main-content" className="page-wrap" key={page}>
          {page === "overview" ? (
            <OverviewPage
              events={events}
              baseStorms={baseStorms}
              filteredWindows={filteredWindows}
              riWindowCount={riWindowCount}
              threshold={threshold}
              months={months}
              selectedEventId={selectedEventId}
              focusStormId={focusStormId}
              resetKey={resetKey}
              onSelectEvent={handleSelectEvent}
              onOpenDossier={handleOpenDossier}
              onReset={handleReset}
              navigate={navigate}
            />
          ) : null}
          {page === "events" ? (
            <EventsPage
              events={events}
              threshold={threshold}
              yearFrom={yearFrom}
              yearTo={yearTo}
              months={months}
              selectedStorm={selectedStorm}
              query={query}
              filterKey={filterKey}
              selectedEventId={selectedEventId}
              onOpenEvent={handleOpenDossier}
              onExport={handleExport}
              onReset={handleReset}
            />
          ) : null}
          {page === "stats" ? (
            <StatsPage
              events={events}
              yearFrom={yearFrom}
              yearTo={yearTo}
              months={months}
              threshold={threshold}
              selectedStorm={selectedStorm}
              query={query}
              onReset={handleReset}
              navigate={navigate}
            />
          ) : null}
          {page === "compare" ? (
            <ComparePage
              windows={filteredWindows}
              threshold={threshold}
              yearFrom={yearFrom}
              yearTo={yearTo}
              months={months}
              selectedStorm={selectedStorm}
              query={query}
              onReset={handleReset}
              navigate={navigate}
            />
          ) : null}
          {page === "method" ? (
            <MethodPage threshold={threshold} yearFrom={yearFrom} yearTo={yearTo} months={months} selectedStorm={selectedStorm} query={query} />
          ) : null}
        </main>
        <footer className="app-footer">
          <div className="app-footer__brand">
            <BrandMark size={22} />
            <span>RI ATLAS · 西北太平洋台风快速增强事件查询工具</span>
          </div>
          <div className="app-footer__meta">数据：NOAA NCEI IBTrACS v04r01 · NOAA PSL · Natural Earth</div>
          <div className="app-footer__note">仅供科研与教学参考 · 非官方产品 · UTC 口径</div>
        </footer>
      </div>

      <EventDrawer event={selectedEvent} threshold={threshold} open={drawerOpen && !!selectedEvent} onClose={handleCloseDrawer} onLocate={handleLocate} />
      <Toast toast={toast} />
    </div>
  );
}

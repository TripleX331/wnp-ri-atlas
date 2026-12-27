import { CalendarDays, Layers, SlidersHorizontal, Search } from "lucide-react";
import { fmtMonthList } from "../lib/format";
import type { Track } from "../lib/data";

export function FilterSummary({
  yearFrom,
  yearTo,
  months,
  threshold,
  selectedStorm,
  query,
}: {
  yearFrom: number;
  yearTo: number;
  months: number[];
  threshold: number;
  selectedStorm: Track | null;
  query: string;
}) {
  const years = yearFrom === yearTo ? String(yearFrom) : yearFrom + "—" + yearTo;
  return (
    <div className="filter-summary" aria-label="当前筛选条件">
      <span className="filter-summary__cap">当前条件</span>
      <span className="filter-summary__chip">
        <CalendarDays size={12} aria-hidden="true" />
        {years} 风季
      </span>
      <span className="filter-summary__chip">
        <Layers size={12} aria-hidden="true" />
        {fmtMonthList(months)}
      </span>
      <span className="filter-summary__chip filter-summary__chip--accent">
        <SlidersHorizontal size={12} aria-hidden="true" />≥ {threshold} kt / 24 h
      </span>
      {selectedStorm ? (
        <span className="filter-summary__chip filter-summary__chip--storm">
          <Search size={12} aria-hidden="true" />
          {selectedStorm.name} · {selectedStorm.season}
          <em>{selectedStorm.id}</em>
        </span>
      ) : query.trim() ? (
        <span className="filter-summary__chip filter-summary__chip--storm">
          <Search size={12} aria-hidden="true" />
          搜索 “{query.trim()}”
        </span>
      ) : null}
    </div>
  );
}

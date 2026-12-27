import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CornerDownLeft, Search, X } from "lucide-react";
import { POPULAR_STORM_IDS, TRACK_BY_ID, type Track } from "../lib/data";

interface StormSearchProps {
  tracks: Track[];
  selectedStorm: Track | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (storm: Track) => void;
  onClear: () => void;
}

export function StormSearch({ tracks, selectedStorm, query, onQueryChange, onSelect, onClear }: StormSearchProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const popular = useMemo(
    () => POPULAR_STORM_IDS.map((id) => TRACK_BY_ID[id]).filter(Boolean) as Track[],
    []
  );

  const isPopularView = !selectedStorm && query.trim() === "";

  const candidates = useMemo(() => {
    const text = (selectedStorm ? selectedStorm.name : query).trim().toLowerCase();
    if (!text) return popular;
    const matches = tracks.filter((t) => {
      const name = t.name.toLowerCase();
      const id = t.id.toLowerCase();
      return name.includes(text) || id.includes(text) || String(t.season) === text;
    });
    matches.sort((a, b) => {
      const an = a.name.toLowerCase();
      const bn = b.name.toLowerCase();
      const aExact = an === text ? 0 : an.startsWith(text) ? 1 : 2;
      const bExact = bn === text ? 0 : bn.startsWith(text) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return b.season - a.season || a.name.localeCompare(b.name);
    });
    return matches.slice(0, 8);
  }, [tracks, query, selectedStorm, popular]);

  const displayValue = selectedStorm ? selectedStorm.name + " · " + selectedStorm.id : query;

  useEffect(() => {
    const onDocDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDocDown);
    return () => document.removeEventListener("pointerdown", onDocDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (selectedStorm) {
      const idx = candidates.findIndex((c) => c.id === selectedStorm.id);
      setActiveIndex(idx >= 0 ? idx : 0);
    } else {
      setActiveIndex(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedStorm?.id]);

  const choose = (storm: Track) => {
    onSelect(storm);
    setOpen(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      setActiveIndex((i) => Math.min(candidates.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      if (open && candidates[activeIndex]) {
        e.preventDefault();
        choose(candidates[activeIndex]);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const activeId = open && candidates[activeIndex] ? "storm-option-" + activeIndex : undefined;

  return (
    <div className="storm-search" ref={wrapRef}>
      <div className={"storm-search__field" + (open ? " is-open" : "")}>
        <Search size={15} className="storm-search__icon" aria-hidden="true" />
        <input
          ref={inputRef}
          id="storm-search-input"
          className="storm-search__input"
          type="text"
          role="combobox"
          aria-label="搜索台风名称或 IBTrACS 编号"
          aria-expanded={open}
          aria-controls="storm-search-listbox"
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoComplete="off"
          spellCheck={false}
          placeholder="名称或编号，如 HAIYAN"
          value={displayValue}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onFocus={(e) => {
            setOpen(true);
            if (selectedStorm) {
              e.currentTarget.select();
            }
          }}
          onKeyDown={handleKeyDown}
        />
        {displayValue ? (
          <button
            type="button"
            className="storm-search__clear"
            aria-label="清空台风搜索"
            title="清空搜索"
            onClick={() => {
              onClear();
              setOpen(false);
              inputRef.current?.focus();
            }}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="storm-search__pop" id="storm-search-listbox" role="listbox" aria-label="台风候选">
          <div className="storm-search__pophead">
            <span>{isPopularView ? "快速查看" : "匹配台风"}</span>
            <span className="storm-search__count">{candidates.length} 条</span>
          </div>
          {candidates.length ? (
            <div className="storm-search__list">
              {candidates.map((storm, index) => {
                const active = index === activeIndex;
                const selected = selectedStorm?.id === storm.id;
                return (
                  <button
                    key={storm.id}
                    id={"storm-option-" + index}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={"storm-option" + (active ? " is-active" : "") + (selected ? " is-selected" : "")}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(storm)}
                  >
                    <span className="storm-option__top">
                      <strong>{storm.name === "UNNAMED" ? "未命名" : storm.name}</strong>
                      <span className="storm-option__year">{storm.season}</span>
                    </span>
                    <span className="storm-option__meta">{storm.id} · 峰值 {storm.maxWind} kt</span>
                    {active ? <CornerDownLeft size={13} className="storm-option__enter" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="storm-search__empty">
              未找到匹配的台风
              <span>试试英文名（如 HAIYAN）或 SID 编号片段</span>
            </div>
          )}
          <div className="storm-search__hint">
            <span>↑ ↓ 选择</span>
            <span>Enter 确认</span>
            <span>Esc 关闭</span>
          </div>
        </div>
      ) : null}
      <p className="filter-hint">支持英文名或 IBTrACS 编号（SID）</p>
    </div>
  );
}

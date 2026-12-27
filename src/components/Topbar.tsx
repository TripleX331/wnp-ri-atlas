import { Download, Menu } from "lucide-react";
import { navByKey, type PageKey } from "../lib/nav";

interface TopbarProps {
  page: PageKey;
  eventCount: number;
  menuOpen: boolean;
  onMenu: () => void;
  onExport: () => void;
}

export function Topbar({ page, eventCount, menuOpen, onMenu, onExport }: TopbarProps) {
  const item = navByKey(page);
  return (
    <header className="topbar">
      <div className="topbar__left">
        <button type="button" className="topbar__menu" onClick={onMenu} aria-label="打开导航与筛选" aria-controls="app-sidebar" aria-expanded={menuOpen}>
          <Menu size={20} />
        </button>
        <div className="topbar__crumb">
          <span className="topbar__root">RI ATLAS</span>
          <span className="topbar__slash">/</span>
          <span className="topbar__page">{item.label}</span>
        </div>
      </div>
      <div className="topbar__right">
        <div className="topbar__meta">
          <span className="status-dot" aria-hidden="true" />
          <span className="topbar__meta-strong">IBTrACS v04r01</span>
          <span className="topbar__meta-sep">·</span>
          <span>1980—2025</span>
        </div>
        <button type="button" className="export-btn" onClick={onExport} aria-label={"导出当前筛选的 " + eventCount + " 条 RI 事件 CSV"}>
          <Download size={15} aria-hidden="true" />
          <span>导出 CSV</span>
          <span className="export-btn__count">{eventCount}</span>
        </button>
      </div>
    </header>
  );
}

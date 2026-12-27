import type { RiEvent } from "./data";
import { fmtDateTime, KT_TO_MS } from "./format";
import { INTENSITY_BY_KEY } from "./theme";

const HEADERS = [
  "台风名称",
  "IBTrACS编号",
  "风季",
  "增强开始时间_UTC",
  "增强结束时间_UTC",
  "起始纬度_°N",
  "起始经度_°E",
  "结束纬度_°N",
  "结束经度_°E",
  "初始风速_kt",
  "初始风速_m/s",
  "增强后风速_kt",
  "增强后风速_m/s",
  "24h增幅_kt",
  "24h增幅_m/s",
  "增强前等级",
  "增强后等级",
  "合并达标窗口数",
  "所用阈值_kt",
];

function esc(value: unknown): string {
  const s = String(value ?? "");
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function buildCsv(events: RiEvent[], threshold: number): string {
  const rows = [...events].sort((a, b) => a.ts - b.ts || a.stormId.localeCompare(b.stormId));
  const lines = [HEADERS.map(esc).join(",")];
  for (const e of rows) {
    lines.push(
      [
        e.stormName,
        e.stormId,
        e.season,
        fmtDateTime(e.ts) + " UTC",
        fmtDateTime(e.endTs) + " UTC",
        e.lat.toFixed(2),
        e.lon.toFixed(2),
        e.endLat.toFixed(2),
        e.endLon.toFixed(2),
        e.initialWind,
        (e.initialWind * KT_TO_MS).toFixed(1),
        e.finalWind,
        (e.finalWind * KT_TO_MS).toFixed(1),
        e.delta,
        (e.delta * KT_TO_MS).toFixed(1),
        INTENSITY_BY_KEY[e.initialCat].label,
        INTENSITY_BY_KEY[e.finalCat].label,
        e.groupSize,
        threshold,
      ]
        .map(esc)
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export interface CsvDownloadResult {
  filename: string;
  count: number;
}

export function downloadEventsCsv(events: RiEvent[], threshold: number, yearFrom: number, yearTo: number): CsvDownloadResult {
  const span = yearFrom === yearTo ? String(yearFrom) : yearFrom + "-" + yearTo;
  const filename = "WNP_RI_events_" + span + "_thr" + threshold + "kt.csv";
  const csv = buildCsv(events, threshold);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { filename, count: events.length };
}

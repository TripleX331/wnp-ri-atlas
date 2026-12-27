export const KT_TO_MS = 0.514444;
export const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number): string => String(n).padStart(2, "0");

export const MONTH_LABELS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
export const MONTH_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function ktToMs(kt: number): number {
  return kt * KT_TO_MS;
}

export function fmtMs(kt: number, digits = 1): string {
  return (kt * KT_TO_MS).toFixed(digits);
}

export function fmtInt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function fmtSigned(value: number, digits = 0): string {
  const v = Number(value.toFixed(digits));
  return (v > 0 ? "+" : "") + v.toFixed(digits);
}

export function fmtDecimal(value: number, digits = 1): string {
  return value.toFixed(digits);
}

export function fmtPct(value: number, digits = 0): string {
  return value.toFixed(digits) + "%";
}

export function fmtDate(ts: number, withYear = true): string {
  const d = new Date(ts);
  return (withYear ? d.getUTCFullYear() + "-" : "") + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
}

export function fmtClock(ts: number): string {
  const d = new Date(ts);
  return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
}

export function fmtDateTime(ts: number, withYear = true): string {
  return fmtDate(ts, withYear) + " " + fmtClock(ts);
}

export function fmtDateTimeUTC(ts: number, withYear = true): string {
  return fmtDateTime(ts, withYear) + " UTC";
}

export function fmtEventEnd(startTs: number, endTs: number): string {
  const a = new Date(startTs);
  const b = new Date(endTs);
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  return (sameYear ? "" : b.getUTCFullYear() + "-") + pad(b.getUTCMonth() + 1) + "-" + pad(b.getUTCDate()) + " " + pad(b.getUTCHours()) + ":" + pad(b.getUTCMinutes());
}

export function fmtMonthDayTime(ts: number): string {
  const d = new Date(ts);
  return pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
}

export function fmtLatLon(lat: number, lon: number, digits = 1): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return Math.abs(lat).toFixed(digits) + "°" + ns + ", " + Math.abs(lon).toFixed(digits) + "°" + ew;
}

export function fmtMonthList(months: number[]): string {
  const sorted = [...months].sort((a, b) => a - b);
  if (sorted.length === 12) return "全部月份";
  if (sorted.length === 0) return "未选择月份";
  const runs: Array<[number, number]> = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const m = sorted[i];
    if (m === prev + 1) {
      prev = m;
    } else {
      runs.push([start, prev]);
      start = m;
      prev = m;
    }
  }
  runs.push([start, prev]);
  return runs.map(([a, b]) => (a === b ? a + " 月" : a + "–" + b + " 月")).join("、");
}

export function mean(values: number[]): number {
  if (!values.length) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export interface NiceAxis {
  max: number;
  ticks: number[];
  step: number;
}

export function niceAxis(maxValue: number, tickCount = 4, integer = true): NiceAxis {
  if (!isFinite(maxValue) || maxValue <= 0) {
    const step = 1;
    return { max: tickCount, step, ticks: Array.from({ length: tickCount + 1 }, (_, i) => i * step) };
  }
  const rawStep = maxValue / tickCount;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  let niceNorm = 1;
  if (norm <= 1) niceNorm = 1;
  else if (norm <= 2) niceNorm = 2;
  else if (norm <= 5) niceNorm = 5;
  else niceNorm = 10;
  let step = niceNorm * mag;
  if (integer && step < 1) step = 1;
  const max = Math.ceil(maxValue / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return { max, step, ticks };
}

export function compactNumber(value: number): string {
  if (Math.abs(value) >= 10000) return (value / 10000).toFixed(1).replace(/\.0$/, "") + " 万";
  return fmtInt(value);
}

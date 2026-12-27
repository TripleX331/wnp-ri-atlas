export type PageKey = "overview" | "events" | "stats" | "compare" | "method";

export interface NavItem {
  key: PageKey;
  num: string;
  label: string;
  en: string;
  href: string;
  title: string;
}

export const NAV_ITEMS: NavItem[] = [
  { key: "overview", num: "01", label: "路径总览", en: "OVERVIEW", href: "#/overview", title: "路径总览" },
  { key: "events", num: "02", label: "事件明细", en: "EVENT LOG", href: "#/events", title: "事件明细" },
  { key: "stats", num: "03", label: "统计分析", en: "PATTERNS", href: "#/stats", title: "统计分析" },
  { key: "compare", num: "04", label: "RI 对比", en: "COMPARE", href: "#/compare", title: "快速增强 vs 非快速增强" },
  { key: "method", num: "05", label: "数据方法", en: "METHODOLOGY", href: "#/method", title: "数据与方法" },
];

export function pageFromHash(hash: string): PageKey {
  const raw = hash.replace(/^#\/?/, "").split("?")[0].trim();
  const found = NAV_ITEMS.find((item) => item.key === raw);
  return found ? found.key : "overview";
}

export function navByKey(key: PageKey): NavItem {
  return NAV_ITEMS.find((item) => item.key === key) ?? NAV_ITEMS[0];
}

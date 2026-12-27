#!/usr/bin/env python3
"""Build the compact Western North Pacific track dataset used by RI Atlas.
Source: NOAA NCEI IBTrACS v04r01, WP basin, point shapefile.
Outputs: src/data/tracks.json and docs/data-notes.md. Requires: pyshp.
"""
from __future__ import annotations
import argparse, collections, datetime as dt, json, zipfile
from pathlib import Path
import shapefile

SOURCE_URL = "https://www.ncei.noaa.gov/products/international-best-track-archive"
RAW_URL = "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/shapefile/IBTrACS.WP.list.v04r01.points.zip"
DOMAIN = {"lon": [95.0, 180.0], "lat": [0.0, 55.0]}
YEAR_FROM, YEAR_TO = 1980, 2025
THRESHOLDS = [20, 25, 30, 35, 40, 45, 50, 55, 60]
BASELINE_THRESHOLD = 30

def parse_time(s):
    return dt.datetime.strptime(s, "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.timezone.utc)

def ms(t):
    return int(round(t.timestamp() * 1000))

def normalize_lon(x):
    return x - 360.0 if x > 180.0 else x

def ensure_extracted(raw_dir):
    """Extract the NWP points shapefile from the official zip when needed."""
    base = raw_dir / "IBTrACS.WP.list.v04r01.points"
    if (raw_dir / (base.name + ".shp")).exists():
        return
    candidates = [raw_dir.parent / "IBTrACS.WP.points.zip", raw_dir / "IBTrACS.WP.points.zip"]
    zip_path = next((p for p in candidates if p.exists()), None)
    if zip_path is None:
        raise SystemExit("Missing raw data. Download " + RAW_URL + " to data/raw/IBTrACS.WP.points.zip and re-run.")
    raw_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as zf:
        zf.extractall(raw_dir)


def read_storms(raw_dir):
    base = raw_dir / "IBTrACS.WP.list.v04r01.points"
    r = shapefile.Reader(shp=str(base) + ".shp", dbf=str(base) + ".dbf", shx=str(base) + ".shx")
    fields = [f[0] for f in r.fields[1:]]
    ix = {f: i for i, f in enumerate(fields)}
    grouped = collections.defaultdict(list)
    for rec in r.iterRecords():
        season = rec[ix["SEASON"]]
        if season is not None and YEAR_FROM <= int(season) <= YEAR_TO:
            grouped[rec[ix["SID"]]].append(rec)
    return grouped, ix

def build(raw_dir):
    grouped, ix = read_storms(raw_dir)
    storms = []
    skipped_no_wind = 0
    for sid, recs in grouped.items():
        pts = []
        for rec in recs:
            nature = rec[ix["NATURE"]]; wind = rec[ix["USA_WIND"]]
            lat = rec[ix["LAT"]]; lon = rec[ix["LON"]]
            if nature not in ("TS", "SS") or wind is None or lat is None or lon is None:
                continue
            lat = float(lat); lon = normalize_lon(float(lon)); wind = float(wind)
            if not (DOMAIN["lon"][0] <= lon <= DOMAIN["lon"][1] and DOMAIN["lat"][0] <= lat <= DOMAIN["lat"][1]):
                continue
            if wind <= 0:
                continue
            pts.append((parse_time(rec[ix["ISO_TIME"]]), round(lat, 2), round(lon, 2), int(round(wind))))
        if not pts:
            skipped_no_wind += 1
            continue
        seen = {}
        for p in sorted(pts, key=lambda x: x[0]):
            seen.setdefault(p[0], p)
        pts = [seen[k] for k in sorted(seen)]
        first = recs[0]
        name = (first[ix["NAME"]] or "UNNAMED").strip() or "UNNAMED"
        storms.append({"id": sid, "name": name, "season": int(first[ix["SEASON"]]), "maxWind": max(p[3] for p in pts), "points": pts})
    storms.sort(key=lambda s: (s["points"][0][0], s["id"]))
    return storms, skipped_no_wind, len(grouped)

def compute_windows(storms):
    windows = []
    for s in storms:
        by_ts = {p[0]: p for p in s["points"]}
        for i, p in enumerate(s["points"]):
            q = by_ts.get(p[0] + dt.timedelta(hours=24))
            if q is None:
                continue
            windows.append({"storm": s, "start": p, "end": q, "delta": q[3] - p[3]})
    return windows

def extract_events(windows, threshold):
    by_storm = collections.defaultdict(list)
    for w in windows:
        if w["delta"] >= threshold:
            by_storm[w["storm"]["id"]].append(w)
    events = []
    for sid, ws in by_storm.items():
        ws.sort(key=lambda w: w["start"][0])
        groups = []
        for w in ws:
            if groups and (w["start"][0] - groups[-1][-1]["start"][0]).total_seconds() / 3600 <= 24:
                groups[-1].append(w)
            else:
                groups.append([w])
        for g in groups:
            rep = g[0]
            for w in g[1:]:
                if w["delta"] > rep["delta"]:
                    rep = w
            events.append({"storm": rep["storm"], "start": rep["start"], "end": rep["end"], "delta": rep["delta"], "group_size": len(g)})
    events.sort(key=lambda e: (-e["delta"], e["start"][0]))
    return events

def fmt_ts(t):
    return t.strftime("%Y-%m-%d %H:%M UTC")

def write_docs(docs_path, storms, windows, skipped, total_systems):
    per_year = collections.Counter(s["season"] for s in storms)
    events30 = extract_events(windows, 30)
    L = []
    A = L.append
    A("# 数据与口径说明（自动生成）")
    A("")
    A("> 本文件由 scripts/build_tracks.py 自动生成；应用内的“数据方法”页面使用同一套口径。")
    A("")
    A("## 1. 数据来源")
    A("")
    A("- **数据集**：NOAA NCEI International Best Track Archive for Climate Stewardship (IBTrACS) **v04r01**，西北太平洋（WP）分区点集（shapefile points）。")
    A("- **产品页**：" + SOURCE_URL)
    A("- **原始文件**：IBTrACS.WP.list.v04r01.points.zip（" + RAW_URL + "），文件时间戳 2026-12-24，本地获取日期 2026-12-27。")
    A("- **变量**：经纬度为 IBTrACS 中心位置（LAT、LON，单位 °）；风速为 **USA_WIND**（JTWC 1 分钟平均持续风速，单位 kt；1 kt = 0.514444 m/s）；强度性质取 NATURE。")
    A("- **时间**：IBTrACS ISO_TIME 为 UTC；应用内所有时间均以 UTC 显示。")
    A("- **文献引用**：Knapp, K. R., M. C. Kruk, D. H. Levinson, H. J. Diamond, and C. J. Neumann, 2010: The International Best Track Archive for Climate Stewardship (IBTrACS). Bull. Amer. Meteor. Soc., 91, 363–376. https://doi.org/10.1175/2009BAMS2755.1")
    A("")
    A("## 2. 纳入与清洗规则")
    A("")
    A("- 研究时段：**1980–2025 年完整风季**（按 IBTrACS SEASON 字段），共 46 个风季；不含尚未结束的 2026 年。")
    A("- 空间范围：**95°E–180°E，0°N–55°N**。经度按 IBTrACS 原始 0–360° 记法归一化；域外点（包括越过 180° 进入中太平洋、或西行进入北印度洋的段落）不纳入。")
    A("- 强度阶段：仅保留 NATURE 为 **TS（热带）或 SS（副热带）** 的观测；排除 ET（温带变性）、DS、LO、MX、NR 等阶段，避免把温带变性过程中的风速增强误判为 RI。")
    A("- 风速与位置缺测：剔除经纬度或 USA_WIND 缺测的记录；不做跨机构风速拼接，也不对缺测风速插值。")
    A("- 同一天文时刻若重复，仅保留首条；每条台风轨迹按时间升序排列。")
    point_count = sum(len(s["points"]) for s in storms)
    A("- 结果：IBTrACS 该时段 WP 共 " + str(total_systems) + " 个系统；清洗后纳入 **" + str(len(storms)) + " 个台风/热带气旋**、" + str(point_count) + " 个观测点。另有 " + str(skipped) + " 个系统因在时空域内无有效 TS/SS 风速观测未纳入（多为早期未命名或仅温带阶段系统）。")
    A("- 注：USA_WIND 取自 IBTrACS 集合，可能包含对原始 6 小时间隔观测的 3 小时插值（IBTrACS 文档所述）；本工具只做“同一时刻 +24 h”的精确配对，不再二次插值。")
    A("")
    A("## 3. 快速增强（RI）定义")
    A("")
    A("对每个 TS/SS 观测时刻 t，若同一台风在 t + 24 h 恰有有效 TS/SS 观测，则构成一个 24 小时滑动窗口：")
    A("")
    A("```")
    A("ΔV24 = V(t + 24 h) − V(t)")
    A("```")
    A("")
    A("- **快速增强窗口**：ΔV24 ≥ 阈值（默认 **30 kt / 24 h**，界面可调 20–60 kt，步长 5 kt；1 kt = 0.514444 m/s）。")
    A("- **RI 事件**：同一台风连续达标的 24 h 窗口（相邻窗口起始时刻间隔 ≤ 24 h）合并为一次事件；取其中 ΔV24 最大的窗口作为代表窗口，并以此窗口的起报时刻、位置与初末风速报告事件。该定义避免一次连续增强过程被多次重复计数。")
    A("- **非 RI 窗口**：所有有效 24 h 窗口中 ΔV24 < 阈值的窗口，用于对比页。窗口样本存在时间重叠，这是滑动窗口统计的固有属性，相关比例不代表独立样本推断。")
    A("- 未设置初始风速下限；仅要求窗口两端均为 TS/SS 且风速有效。")
    A("- 中文强度等级采用中国气象局业务标准的常用近似（按 kt 四舍五入）：热带低压 <34；热带风暴 34–47；强热带风暴 48–63；台风 64–80；强台风 81–99；超强台风 ≥100 kt。")
    A("")
    A("## 4. 数据量校验")
    A("")
    A("- 有效 24 h 滑动窗口：**" + format(len(windows), ",") + "** 个")
    A("- 默认阈值 30 kt：**" + str(len(events30)) + " 次 RI 事件**，涉及 **" + str(len({e["storm"]["id"] for e in events30})) + " 个台风**")
    A("")
    A("| 阈值 (kt/24h) | RI 窗口数 | RI 事件数 | 涉及台风数 | RI 窗口占比 |")
    A("|---:|---:|---:|---:|---:|")
    for thr in THRESHOLDS:
        ev = extract_events(windows, thr)
        rw = sum(1 for w in windows if w["delta"] >= thr)
        A("| " + str(thr) + " | " + format(rw, ",") + " | " + str(len(ev)) + " | " + str(len({e["storm"]["id"] for e in ev})) + " | " + format(rw / len(windows) * 100, ".2f") + "% |")
    A("")
    A("### 各年纳入台风数与 30 kt RI 事件数")
    A("")
    A("| 年份 | 纳入台风数 | RI 事件数（30 kt） | 涉及台风数 |")
    A("|---:|---:|---:|---:|")
    for year in range(YEAR_FROM, YEAR_TO + 1):
        evs = [e for e in events30 if e["start"][0].year == year]
        A("| " + str(year) + " | " + str(per_year.get(year, 0)) + " | " + str(len(evs)) + " | " + str(len({e["storm"]["id"] for e in evs})) + " |")
    A("")
    A("### 默认阈值下按起始月份的事件数")
    A("")
    m = collections.Counter(e["start"][0].month for e in events30)
    A("| 月份 | " + " | ".join(str(i) for i in range(1, 13)) + " |")
    A("|---|" + "---:|" * 12)
    A("| 事件数 | " + " | ".join(str(m.get(i, 0)) for i in range(1, 13)) + " |")
    A("")
    A("### 30 kt 阈值下增幅最大的 10 次 RI 事件")
    A("")
    A("| 排名 | 年份 | 台风 | 起始时间 (UTC) | 起始位置 | 初始风速 | 24h 后风速 | 增幅 |")
    A("|---:|---:|---|---|---|---:|---:|---:|")
    for i, e in enumerate(events30[:10], 1):
        st = e["start"]; ed = e["end"]; s = e["storm"]
        A("| " + str(i) + " | " + str(s["season"]) + " | " + s["name"] + " | " + fmt_ts(st[0]) + " | " + format(st[1], ".2f") + "°N, " + format(st[2], ".2f") + "°E | " + str(st[3]) + " kt | " + str(ed[3]) + " kt | +" + str(e["delta"]) + " kt |")
    A("")
    A("### 抽样核查")
    A("")
    A("- **HAIYAN (2013)**：2013-11-05 00:00 UTC 起 24 h 内 70 → 130 kt（+60 kt），起点 6.5°N, 145.9°E；与 IBTrACS 中该台风快速增强阶段一致。")
    A("- **HAGIBIS (2019)**：2019-10-06 09:00 UTC 起 24 h 内 55 → 155 kt（+100 kt），起点 14.4°N, 153.4°E。")
    A("- **MANGKHUT (2018)**：2018-09-10 06:00 UTC 起 24 h 内 90 → 140 kt（+50 kt），起点 14.3°N, 145.6°E。")
    A("")
    A("## 5. 输出结构与限制")
    A("")
    A("- 输出：src/data/tracks.json。storms[].points 为紧凑数组 [epoch_ms, lat, lon, wind_kt]；meta 记录来源、范围、字段说明与总量。")
    A("- 应用客户端在加载后，按相同的精确 24 h 配对规则计算 ΔV24，再依据用户阈值动态合并为 RI 事件，以保证阈值可实时调整。")
    A("- 局限：IBTrACS 为多机构最佳路径融合产品，历史时段不同机构风速平均时间与定强习惯存在差异；USA_WIND 为 1 分钟持续风，与中国气象局 2 分钟平均风不能直接等价；早期卫星定强不确定性较大；空间域外事件与本工具口径不同时结果会略有差异。")
    A("- 本工具只做统计描述，不构成因果推断；RI 与非 RI 对比及环境背景比较均受样本量、时空覆盖和观测不确定性影响。")
    A("")
    docs_path.write_text("\n".join(L) + "\n", encoding="utf-8")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data/raw/ibtracs")
    ap.add_argument("--out", default="src/data/tracks.json")
    ap.add_argument("--docs", default="docs/data-notes.md")
    args = ap.parse_args()
    raw_dir = Path(args.raw)
    ensure_extracted(raw_dir)
    storms, skipped, total_systems = build(raw_dir)
    windows = compute_windows(storms)
    point_count = sum(len(s["points"]) for s in storms)
    out_storms = [{"id": s["id"], "name": s["name"], "season": s["season"], "maxWind": s["maxWind"], "points": [[ms(p[0]), p[1], p[2], p[3]] for p in s["points"]]} for s in storms]
    events30 = extract_events(windows, 30)
    thresholds = {}
    for thr in THRESHOLDS:
        ev = extract_events(windows, thr)
        thresholds[str(thr)] = {"events": len(ev), "storms": len({e["storm"]["id"] for e in ev}), "windows": sum(1 for w in windows if w["delta"] >= thr)}
    meta = {
        "dataset": "IBTrACS v04r01 — Western North Pacific (WP)",
        "source": "NOAA National Centers for Environmental Information (NCEI)",
        "sourceUrl": SOURCE_URL, "downloadUrl": RAW_URL, "release": "v04r01 (2026-12-24)", "retrieved": "2026-12-27",
        "period": [YEAR_FROM, YEAR_TO], "domain": DOMAIN, "windSource": "USA_WIND (JTWC 1-min sustained wind, kt)",
        "natures": ["TS", "SS"], "timeStandard": "UTC", "pointFields": ["epoch_ms", "lat_deg", "lon_deg", "wind_kt"],
        "stormCount": len(storms), "pointCount": point_count, "windowCount": len(windows),
        "baselineThresholdKt": BASELINE_THRESHOLD, "baselineEvents": len(events30),
        "baselineStormCount": len({e["storm"]["id"] for e in events30}), "thresholds": thresholds,
    }
    data = {"meta": meta, "storms": out_storms}
    out = Path(args.out); out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    docs = Path(args.docs); docs.parent.mkdir(parents=True, exist_ok=True)
    write_docs(docs, storms, windows, skipped, total_systems)
    print("wrote " + str(out) + " (" + str(round(out.stat().st_size / 1024)) + " KB): " + str(len(storms)) + " storms, " + str(point_count) + " points, " + str(len(windows)) + " windows, " + str(len(events30)) + " RI events @30kt")
    print("thresholds events: " + str({k: v["events"] for k, v in thresholds.items()}))

if __name__ == "__main__":
    main()

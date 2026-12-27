# 西北太平洋台风 RI 查询工具 · 地图底图预处理说明

> 任务：task-2（basemap）｜写作用域：`scripts/build_basemap.py`、`src/data/basemap.json`、`docs/basemap-notes.md`、`data/raw/basemap_preview*`  
> 构建脚本：[scripts/build_basemap.py](../scripts/build_basemap.py)｜底图数据：[src/data/basemap.json](../src/data/basemap.json)｜离线预览：[data/raw/basemap_preview.png](../data/raw/basemap_preview.png)  
> 最后构建：2026-12-27（Asia/Shanghai）｜环境：Python 3.12.14 / Shapely 2.2.0 / Pillow 12.3.0｜构建耗时约 0.9 s

## 1. 交付物一览

| 文件 | 内容 | 大小 |
|---|---|---|
| [src/data/basemap.json](../src/data/basemap.json) | 最终底图：`meta` + `land`（297 个陆地多边形）+ `boundaries`（24 对国家的 25 条共享陆界） | 101,931 字节 = **99.5 KiB** |
| [scripts/build_basemap.py](../scripts/build_basemap.py) | 可复现构建脚本（读取原始 Natural Earth → 展开/裁剪/简化/取整/国界提取 → 写出 → 回读 QA → 离线预览） | 52,173 字节 |
| [data/raw/basemap_preview.png](../data/raw/basemap_preview.png) | 自检用离线预览图（Pillow 绘制，不使用任何在线瓦片），1526 × 1244 px | 312,122 字节 = 304.8 KiB |
| [docs/basemap-notes.md](basemap-notes.md) | 本说明 | — |

SHA-256（本次最终构建）：

```text
src/data/basemap.json     2307563ef594a347b974323f037a0578ee606da603b0d9f5df07363e87c62a6c
scripts/build_basemap.py  81e34f938498d0fb9d3f3a50a157794f2fa4349af420d1603c1de0b529753673
data/raw/basemap_preview.png  b8df5cc30945bf817b901911436304c708d09070c8725d6503ceeee05f4dea88
```

> 说明：`scripts/build_basemap.py` 的哈希对应交付时的脚本；继续改脚本后请以重新生成的 JSON 哈希为准。构建结果**确定性**：不写入时间戳，重复执行（`--no-preview --out ...`）得到逐字节相同的 JSON（已实测一致）。

## 2. 数据来源与许可

| 图层 | 原始文件（未改动） | 字节数 | SHA-256 |
|---|---|---|---|
| 陆地 | [data/raw/ne_50m_land.geojson](../data/raw/ne_50m_land.geojson) | 1,636,166 | `e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b` |
| 国家/地区 | [data/raw/ne_50m_admin_0_countries.geojson](../data/raw/ne_50m_admin_0_countries.geojson) | 3,083,490 | `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb` |

- **来源**：Natural Earth 1:50m 矢量数据（Physical → Land；Cultural → Admin 0 – Countries）。
  - <https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/>
  - <https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/>
- **许可**：Public Domain（Natural Earth Terms of Use：<https://www.naturalearthdata.com/about/terms-of-use/>）。底图与衍生数据建议保留署名：`Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com.`（已写入 `meta.attribution`）。
- **离线**：构建全程只读取上述本地原始文件，不联网；预览图由 Pillow 直接根据 `basemap.json` 绘制，不使用任何在线瓦片或外部字体。
- **原始文件未被修改**：构建前后重新计算 SHA-256，与 `meta.source_sha256` 及上表一致（已校验）。
- 原始文件哈希同时记录在 `meta.source_sha256` 中，便于复现与审计。

## 3. 地图范围、跨 180° 处理与轨迹经度提醒

- **范围**：`region = [94, -5, 183, 56]`，即经度 94°E–183°E、纬度 5°S–56°N（`[west, south, east, north]`，单位：度，WGS84 经纬度 / EPSG:4326）。覆盖南海、菲律宾、台湾、海南、日本、朝鲜半岛、中国东部与东北、中南半岛、马来群岛、关岛/北马里亚纳、帕劳、密克罗尼西亚、马绍尔群岛、基里巴斯部分岛礁、俄罗斯远东/千岛群岛，以及 180°E 以东的两座阿留申小岛。
- **经度采用线性展开坐标 94…183，不回卷**。底图内**没有任何负经度**；180–183°E 的要素直接以 180…183 的数值存储。
- **展开规则**（`unwrap_polygon`）：
  1. 整个多边形位于 0° 以西（`maxx <= 0`）→ 整体平移 +360°；
  2. 真正横跨日界线的多边形（经度同时接近 −180 与 +180）→ 逐顶点把负经度 +360° 展开；
  3. 其他（如欧亚大陆主多边形，最东恰好到 180.0°E）保持不变。
  先在 0…360 框架下展开，再用矩形 `[94, -5, 183, 56]` 裁剪。
- **180–183°E 区域保留情况**：最终陆地有 **2 个**要素含 >180°E 的坐标，共 **16 个**坐标点，全部落在 [180, 183] 内：

| 要素（land.features 索引） | 经度范围 | 纬度范围 | 输出面积（平方度） | 顶点数 |
|---|---|---|---|---|
| feature[256] | 182.33–182.94°E | 51.68–51.93°N | 0.0489 | 7 |
| feature[257] | 181.81–182.36°E | 51.62–51.92°N | 0.0688 | 9 |

  这两座岛属于阿留申群岛西端（约 182°E 与 182.6°E 附近，通常对应 Tanaga / Kanaga 一带；名称未写入数据）。再往东的 Adak（约 183.4°E）及更东岛链在 183°E 之外，按范围约定不纳入。
- **陆地实测外包框**：`[94, -5, 182.94, 56]`。北边界 56°N 截断俄罗斯远东（2 个要素触及），南边界 5°S 截断印度尼西亚/巴布亚新几内亚（6 个要素触及），西边界 94°E 截断南亚/中亚方向陆地（1 个要素触及）；东边界 183°E 没有陆地触及（最东 182.94°E）。这些裁剪边在预览图上表现为直边，属于范围裁剪的正常现象。
- **给轨迹/事件数据的提醒（重要）**：IBTrACS WP（1980–2025）的经度采用 −180…180（实测最小 −179.9、最大 180.0，**没有 >180 的点**）。对本底图范围统计：
  - 纬度 −5…56°N 内，经度 −180…−177°（等价于 180–183°E）共有 **638 个记录点、207 个风暴**；
  - 同一区域内同时出现 `>170°E` 与 `<0°` 经度的风暴有 **210 个**（即跨 180°E 的轨迹）。
  - 因此，叠加轨迹或按经度范围筛选事件时，请先做归一化：`lon < 0 → lon + 360`（`180.0` 保持不变），再使用 `[94, 183]` 过滤/投影；否则 180°E 以东的点会被画到图外，或整段轨迹被筛掉。若只在 94–180°E 显示，也应明确过滤掉 `lon<0` 的点，避免它们出现在画布左侧。
  - 以上 IBTrACS 统计来自 `data/raw/ibtracs/IBTrACS.WP.list.v04r01.points.*`，仅用于集成提醒，不属于本底图产物。

## 4. 处理方法与参数

| 参数 | 默认值 | 说明 |
|---|---|---|
| 区域 `REGION` | `(94, -5, 183, 56)` | 经度展开后的线性范围；裁剪盒与元数据 `region` 同源 |
| 简化算法 | Douglas–Peucker（`shapely.simplify(preserve_topology=True)`） | 陆地与共享国界均使用 |
| 简化容差 `simplified_tolerance` | **0.03°** | 赤道约 3.3 km，30°N 约 2.9 km，50°N 约 2.1 km；陆地与国界同值 |
| 最小陆地多边形面积 `min_polygon_area_sq_deg` | **0.001 平方度** | 赤道约 12 km²，30°N 约 11 km²；小于此值的碎岛/礁剔除，但含关键岛屿检查点的多边形强制保留 |
| 最小国界链长度 `min_border_length_deg` | 0.02° | 取整后再过滤；本次 0 条被剔除 |
| 坐标小数位 `coordinate_precision` | **2 位** | 约 1.1 km（赤道）～0.7 km（50°N）量化；整数坐标以整数写出以省字节 |
| 环方向 | RFC 7946：外环逆时针、内环顺时针 | 由 `shapely.geometry.polygon.orient(..., sign=1.0)` 保证 |
| JSON 编码 | 纯 ASCII（`ensure_ascii=True`） | 仅国界名称含 25 个 en dash（U+2013），写作 `\u2013` 转义；任何解码器均可安全读取，解析后仍显示为 – |
| 体积上限 | 900 KiB | 回读 QA 硬性检查；当前 99.5 KiB（11.1%） |

**陆地流程**（`clip_parts` → `build_land`）：

1. 读取 `ne_50m_land.geojson`，拆出所有 Polygon 部件，按 `unwrap_polygon` 展开经度；
2. 跳过与 `[94, -5, 183, 56]` 不相交的部件；无效几何用 `make_valid` 修复（区域内的输入本身均有效，未触发修复）；
3. 用 `box(94, -5, 183, 56)` 裁剪；
4. 按面积无关的统一容差 0.03° 简化（保留拓扑）；简化后**再次裁剪到区域**，确保没有顶点越界；
5. 面积 < 0.001 平方度的部件丢弃；但若部件包含任一关键岛屿检查点则强制保留（本次关键检查点全部落在大岛上，强制保留分支未单独触发，所有 14 个检查点均覆盖）；
6. 坐标取 2 位小数（连续重复点去重、闭合环）；若取整后无效则用 `shapely.set_precision(..., 0.01, mode="valid_output")` 兜底并重新取整（本次 **0 次兜底**）；取整后有效、面积为正、方向符合 RFC 7946；
7. 按 (源要素索引, 面积降序, 质心, 环数) 稳定排序输出。陆地图层每个 Feature 的 `properties` 为 `{}`（不写岛名/国名，标签由 lead 的标签数据提供）。

**共享国界流程**（`build_boundaries`）：

1. 读取 `ne_50m_admin_0_countries.geojson`，同样展开、裁剪，按 `ADMIN` 分组（区域内 29 个国家/地区、321 个多边形部件）；
2. 对每一对国家 `(A, B)` 计算 `boundary(A) ∩ boundary(B)`（只保留共享**陆界**，天然排除海岸线，也不会重复描绘海岸线），`unary_union` + `linemerge` 合并成链；
3. 每条链按 0.03° 简化、再次裁剪到区域、坐标取 2 位小数；短于 0.02° 的链剔除（本次 0 条）；
4. 输出为 LineString Feature，`properties = {"name": "国家A–国家B", "countries": ["国家A", "国家B"]}`。名称一般取 Natural Earth `ADMIN`，仅把 `Hong Kong S.A.R.` → `Hong Kong`、`Macao S.A.R` → `Macao` 以适合展示；连接号为 en dash（U+2013）。
5. 不包含海岸线、海上边界/EEZ、争议区界线、九段线；港澳与内地之间的陆界作为真实共享边界保留（China–Hong Kong、China–Macao）。

**关键岛屿检查点**（`KEY_POINTS`，均为各岛内部点，用于“必须保留”闸门与回读核验）：台湾 (120.90, 23.70)、海南 (109.70, 19.20)、关岛 (144.78, 13.45)、冲绳本岛 (127.90, 26.50)、吕宋 (121.00, 16.50)、棉兰老 (122.50, 7.80)、巴拉望 (118.50, 9.50)、本州 (138.50, 36.80)、北海道 (143.00, 43.50)、九州 (130.90, 32.50)、四国 (133.50, 33.80)、帕劳巴伯尔图阿普岛 (134.60, 7.50)、阿留申 ~182.0°E (182.06, 51.79)、阿留申 ~182.6°E (182.70, 51.77)。最终数据中 14 个点全部被陆地多边形覆盖（见 `5.3`）。

**JSON 结构**（顶层 3 个键）：

```json
{
  "meta": {
    "source": "Natural Earth 1:50m",
    "source_urls": ["https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/", "..."],
    "region": [94, -5, 183, 56],
    "simplified_tolerance": 0.03,
    "min_polygon_area_sq_deg": 0.001,
    "license": "Public Domain",
    "feature_counts": { "land_polygons": 297, "land_vertices": 4113, "boundary_lines": 25, "boundary_pairs": 24, "...": "..." },
    "land_bounds": [94, -5, 182.94, 56],
    "land_area_sq_deg": 1558.83,
    "boundary_length_deg": 229.4,
    "key_island_checkpoints": { "Taiwan": [120.9, 23.7], "...": ["..."] },
    "source_sha256": { "ne_50m_land.geojson": "e874...", "ne_50m_admin_0_countries.geojson": "3e45..." },
    "raw_clipped": { "land_parts": 304, "land_vertices": 8435, "land_area_sq_deg": 1559.48, "country_parts": 321, "countries": 29 }
  },
  "land": {
    "type": "FeatureCollection",
    "features": [
      { "type": "Feature", "properties": {}, "geometry": { "type": "Polygon", "coordinates": [[[94, 56], [137.42, 56], "..."]] } }
    ]
  },
  "boundaries": {
    "type": "FeatureCollection",
    "features": [
      { "type": "Feature", "properties": { "name": "Brunei–Malaysia", "countries": ["Brunei", "Malaysia"] },
        "geometry": { "type": "LineString", "coordinates": [[115.14, 4.9], "..."] } }
    ]
  }
}
```

> 注：`meta` 实际字段更全（见文件 `meta` 键：`source`、`source_files`、`source_urls`、`source_sha256`、`license`、`license_url`、`attribution`、`region`、`region_note`、`simplified_tolerance`、`simplified_tolerance_unit`、`border_simplified_tolerance`、`simplification`、`min_polygon_area_sq_deg`、`min_border_length_deg`、`coordinate_precision`、`antimeridian_handling`、`boundary_note`、`feature_counts`、`land_bounds`、`land_area_sq_deg`、`boundary_length_deg`、`key_island_checkpoints`、`raw_clipped`、`build_script`、`schema_version`）。上例中的 `"..."` 为省略。

## 5. 自检结果

自检由脚本 `validate_output` 在写出文件后**重新从磁盘读回 JSON** 完成；另做独立 Python 读取复核与重复构建哈希比对。

### 5.1 构建统计（原始裁剪 → 输出）

| 指标 | 原始数据裁剪后 | 最终 `basemap.json` | 变化 |
|---|---|---|---|
| 陆地多边形部件/要素 | 304 | **297** | 剔除 7 个极小岛礁 |
| 陆地顶点数（含环闭合点） | 8,435 | **4,113** | 简化 −51.2% |
| 环 / 内环（孔洞） | — | 297 / **0** | 区域内无湖泊孔洞 |
| 陆地面积（平方度） | 1,559.48（union） | **1,558.83**（sum = union） | −0.65（保留 **99.96%**） |
| 多边形重叠面积 | — | **0.0**（0.0000%） | 无重叠 |
| 共享国界 | 24 对（countries 裁剪后 321 部件 / 29 国家地区） | **24 对 / 25 条 / 793 顶点 / 229.4°** | 国界涉及 17 个国家/地区 |
| 文件大小 | 原始两文件 4,719,656 字节 | **101,931 字节（99.5 KiB）** | 预算 900 KiB 的 **11.1%** |

- 297 个多边形全部通过 `is_valid`；所有环闭合；外环逆时针、内环顺时针（实际无内环）；无面积为负/零的要素；无重复点造成的退化环。
- 经度范围：`94 → 182.94`；纬度范围：`−5 → 56`。`|lon|` 最大 182.94，`|lat|` 最大 56；**0 个负经度坐标**、**0 个 |lon|>360 或 |lat|>90 的异常坐标**；**16 个坐标 >180°E**（全部 ≤182.94，见第 3 节）。
- 最大相邻经度跳变 43.42°，位于 feature[292] 的 56°N 裁剪边上：`[137.42, 56] → [94, 56]`——这是欧亚大陆被 56°N 顶边截断形成的直线边，不是跨日界线回卷伪影；真正需要警惕的 >180° 跳变数为 0。国界最大相邻经度跳变 2.26°。
- 国界全部在区域内（经度 94–140.97°E，纬度 −5–53.55°N）；无 >180°E 坐标；0 条界线因过短被剔除；Indonesia–Malaysia 有 2 条不连续链（婆罗洲主界 + 塞巴蒂克岛一带小段），其余 23 对均为 1 条链。
- 共 17 个国家/地区出现在边界属性中：Brunei、Cambodia、China、Hong Kong、India、Indonesia、Laos、Macao、Malaysia、Mongolia、Myanmar、North Korea、Papua New Guinea、Russia、South Korea、Thailand、Vietnam。
- 24 对国家/地区对：Brunei–Malaysia；Cambodia–Laos；Cambodia–Thailand；Cambodia–Vietnam；China–Hong Kong；China–India；China–Laos；China–Macao；China–Mongolia；China–Myanmar；China–North Korea；China–Russia；China–Vietnam；India–Myanmar；Indonesia–Malaysia（2 段）；Indonesia–Papua New Guinea；Laos–Myanmar；Laos–Thailand；Laos–Vietnam；Malaysia–Thailand；Mongolia–Russia；Myanmar–Thailand；North Korea–Russia；North Korea–South Korea。

### 5.2 极小岛礁取舍

阈值 0.001 平方度下共剔除 **7 个**极小岛礁（均为简化后面积 <0.001 平方度，约 <11 km²；国别为按 countries 图层近似匹配，仅用于说明位置）：

| 近似归属（countries 图层） | 简化后面积（平方度） | 经度范围 | 纬度范围 |
|---|---|---|---|
| 基里巴斯 | 0.00091 | 172.89–172.97°E | 3.10–3.15°N |
| 俄罗斯（千岛群岛） | 0.00080 | 145.89–145.94°E | 43.42–43.46°N |
| 俄罗斯（千岛群岛） | 0.00027 | 146.27–146.35°E | 43.63–43.64°N |
| 俄罗斯（千岛群岛） | 0.00062 | 146.05–146.10°E | 43.41–43.44°N |
| 帕劳 | 0.00052 | 131.15–131.19°E | 3.03–3.06°N |
| 马绍尔群岛 | 0.00027 | 166.84–166.90°E | 11.15–11.17°N |
| 基里巴斯（巴纳巴岛 Banaba 附近） | 0.00023 | 169.52–169.56°E | 0.87–0.85°S |

这些是 1:50m 数据里的碎小岛礁；剔除后避免地图上出现 <0.001 平方度的碎片。**保留**的微小岛屿示例：瑙鲁（166.91–166.96°E，0.55–0.49°S，5 顶点）、密克罗尼西亚联邦的小岛（162.92–162.99°E，5.28–5.33°N，5 顶点）、马绍尔群岛小岛（168.68–168.83°E，7.30–7.32°N，4 顶点）、楚克附近小岛（151.86–151.91°E，7.43–7.47°N，5 顶点）、基里巴斯小岛（172.75–172.89°E，3.03–3.07°N，4 顶点）。最小保留多边形面积 0.0011 平方度。**台湾、海南、关岛、冲绳本岛、菲律宾主要岛屿、日本主要岛屿全部保留**（见下表）。

### 5.3 关键岛屿覆盖核验（点在多边形内）

| 检查点 | 坐标（经, 纬） | 覆盖多边形数 | 输出面积（平方度） | 输出顶点数 | 结果 |
|---|---|---|---|---|---|
| Taiwan（台湾） | 120.90, 23.70 | 1 | 3.1617 | 21 | OK |
| Hainan（海南） | 109.70, 19.20 | 1 | 2.8900 | 29 | OK |
| Guam（关岛） | 144.78, 13.45 | 1 | 0.0387 | 9 | OK |
| Okinawa（冲绳本岛） | 127.90, 26.50 | 1 | 0.1242 | 16 | OK |
| Luzon（吕宋） | 121.00, 16.50 | 1 | 8.8803 | 104 | OK |
| Mindanao（棉兰老） | 122.50, 7.80 | 1 | 7.6700 | 85 | OK |
| Palawan（巴拉望） | 118.50, 9.50 | 1 | 0.9386 | 25 | OK |
| Honshu（本州） | 138.50, 36.80 | 1 | 23.0574 | 157 | OK |
| Hokkaido（北海道） | 143.00, 43.50 | 1 | 8.7490 | 69 | OK |
| Kyushu（九州） | 130.90, 32.50 | 1 | 3.5250 | 65 | OK |
| Shikoku（四国） | 133.50, 33.80 | 1 | 1.8293 | 35 | OK |
| Palau (Babeldaob)（帕劳） | 134.60, 7.50 | 1 | 0.0230 | 5 | OK |
| Aleutian island ~182.0E | 182.06, 51.79 | 1 | 0.0688 | 9 | OK |
| Aleutian island ~182.6E | 182.70, 51.77 | 1 | 0.0489 | 7 | OK |

原始对应面积（裁剪后）：台湾 3.1712、海南 2.9005、关岛 0.0401、冲绳 0.1183、吕宋 8.8678、棉兰老 7.7045、巴拉望 0.9418、本州 22.9841、北海道 8.7495、九州 3.5102、四国 1.8015、帕劳 0.0264。0.03° 简化 + 0.01° 取整后，大岛面积变化多在 ±2% 以内；小岛受概化/取整影响相对更大（关岛 −3.5%、冲绳 +5.0%、帕劳 −12.9%），但位置、轮廓与拓扑均保留；放大查看可见关岛、冲绳、台湾、海南、菲律宾各岛轮廓完整。

### 5.4 回读 QA 清单（15/15 通过）

| 检查项（`report.checks`） | 结果 | 说明 |
|---|---|---|
| `file_size_under_limit` | PASS | 101,931 B < 921,600 B（900 KiB） |
| `no_nan_tokens` | PASS | JSON 文本无 NaN / Infinity |
| `land_type_featurecollection` | PASS | `land.type == "FeatureCollection"` |
| `coords_in_region` | PASS | 陆地全部坐标在 [94, 183] × [−5, 56] 内 |
| `no_negative_longitude` | PASS | 负经度坐标数 = 0 |
| `rings_closed` | PASS | 297/297 环首尾一致 |
| `ring_orientation_rfc7946` | PASS | 外环逆时针、内环顺时针 |
| `polygons_valid` | PASS | 297/297 `is_valid`，面积 > 0 |
| `no_large_polygon_overlap` | PASS | 重叠面积 0.0 平方度（0.0000%） |
| `key_islands_covered` | PASS | 14/14 检查点被覆盖 |
| `boundaries_type_featurecollection` | PASS | `boundaries.type == "FeatureCollection"` |
| `boundaries_non_empty` | PASS | 25 条线，非空 |
| `boundaries_valid` | PASS | 全部为有效 LineString，坐标在区域内 |
| `boundaries_properties_named` | PASS | 每条线均有 `name` 与 2 个 `countries` |
| `meta_consistent` | PASS | `feature_counts`、`land_bounds`、`land_area_sq_deg`、`boundary_length_deg` 与回读结果一致 |

其他独立复核：直接用 Python 重新读取 `src/data/basemap.json`，确认顶层键 `['meta','land','boundaries']`、纯 ASCII（非 ASCII 字符 0 个，`\u2013` 转义 25 处）、陆地 297 要素 / 4,113 坐标对 / 16 个 >180°E 坐标 / 最小面积 0.0011；重复构建哈希一致；原始两文件 SHA-256 与 `meta.source_sha256` 一致。完整构建与 QA 日志可用 `python scripts/build_basemap.py` 重新生成（退出码 0 表示通过）。

### 5.5 预览图自检

[data/raw/basemap_preview.png](../data/raw/basemap_preview.png)（1526 × 1244 px，304.8 KiB）由 Pillow 从最终 JSON 离线绘制：海洋浅蓝、陆地米色、海岸线深灰、共享国界棕红、关键岛屿红点、180°E 为虚线，右侧窄条即 180–183°E（阿留申群岛西端），并用 14 个红点标出检查点、配经纬网刻度（100–180°E、0–50°N 及 94°E/183°E/5°S）。预览仅用于人工核对，不是应用运行时依赖，也不包含瓦片或外部资源。通过预览确认：台湾、海南、关岛、冲绳、菲律宾、日本主要岛屿、朝鲜半岛、中南半岛、马来群岛、中国东部海岸线均清晰；180–183°E 区间正确显示，没有被回卷到 −180°。

## 6. 已知取舍与局限

1. **数据精度**：Natural Earth 1:50m 本身是概化数据，海岸线与国界并非测绘级；叠加 0.03°（约 2–3.3 km）简化与 0.01° 取整后，适合天气尺度/区域尺度可视化与事件查询底图，**不适合**导航、精确距离量算、法律边界认定或高倍放大制图。
2. **小岛与环礁**：面积 <0.001 平方度（约 10–12 km²）的岛礁被剔除（本次 7 个），因此部分环礁/礁盘、南海微小岛礁不显示；50m 数据中本来就没有的极小人造/礁盘也不会出现。台湾、海南、关岛、冲绳本岛、菲律宾与日本主要岛屿均已保留并通过检查点核验。若以后需要保留更多微小岛屿，可降低 `--min-area`（例如 0.0005），代价是碎片与小多边形增多。
3. **简化容差统一为 0.03°**：大块陆地与岛屿同容差，未做分区/分级简化；优点是参数单一、复现简单，代价是欧亚大陆 56°N 顶边与 94°E 西侧仍有 864 个顶点（最大多边形），文件 99.5 KiB 仍有充足余量；如需更小可提高 `--tolerance`（例如 `--tolerance 0.05` 实测 83.4 KiB、292 个多边形、3,219 个顶点，QA 通过）；如需更细可降低到 0.02，以实际 QA 输出为准。
4. **裁剪边**：陆地在 94°E（1 个要素）、56°N（2 个）、−5°S（6 个）被矩形硬切，出现直线边；183°E 无陆地触及。前端可按需用画布边框或遮罩弱化这些人为直边。预览图已如实展示。
5. **经度体系**：底图是 94–183°E 线性展开坐标。**不可**对其做 −180…180 回卷；任何叠加图层（台风轨迹、环境场等）必须先把负经度 +360 归一化（见第 3 节的 IBTrACS 统计）。若前端的地图投影库默认把 >180 经度回卷到 −180，请改用线性等距圆柱（equirectangular）或自行投影。
6. **陆地无属性**：`land` 的 297 个 Feature 的 `properties` 均为空对象，不含岛名、国名、面积等；国家名称仅存在于 `boundaries` 的 `name` / `countries` 属性中。标签点、地名与交互标注由 lead 的标签数据另行定义。
7. **国界层覆盖范围**：只含 24 对国家的 **25 条共享陆界**；不含海岸线（海岸线由 `land` 提供，避免双线）、不含海上边界/EEZ、不含九段线、不含争议区/停火线等特殊界线。香港、澳门与内地的陆界保留。台湾在 Natural Earth 中为独立岛屿多边形，与大陆无共享陆界，故边界层无两岸线；本底图仅作地理可视化，不代表任何政治立场。
8. **国界与陆地来自不同 NE 图层**：海岸线取自 `ne_50m_land`，国界取自 `ne_50m_admin_0_countries`；两者概化细节可能略有差异；本底图不绘制“国家面”的海岸线，故不会出现双海岸线问题。
9. **国名与连接号**：国名来自 Natural Earth `ADMIN`（仅裁剪 Hong Kong / Macao 后缀）；边界名使用 en dash（U+2013），JSON 中以 `\u2013` 转义保存，纯 ASCII 文件。若前端需显示为 “China - Russia”，可在展示层替换。
10. **180–183°E 的完整性**：仅两座阿留申小岛落在 180–183°E；更东的 Adak 等因 183°E 上限被截去。若未来业务需要覆盖整个阿留申，可把 `REGION` 东界改为 188 或 190 并重新构建。
11. **无湖泊/河流/地形/海洋水深**：区域内裁剪后陆地无孔洞（0 个）；底图不含湖泊、河流、地形晕渲、海洋深度等。预览海洋颜色只是自检配色，不属于数据。
12. **边界与岛礁的政治敏感性**：Natural Earth 的命名与归属（如 Taiwan、Hong Kong S.A.R.、Macao S.A.R、South Korea、North Korea 等）为数据源原有划分；本底图仅作科研/查询工具底图，不构成官方边界或立场声明。若面向正式发布，建议在界面注明 “Made with Natural Earth” 与“边界不代表官方立场”。
13. **性能**：JSON 99.5 KiB、297 个多边形、4,113 个坐标对，浏览器可直接一次加载并每帧绘制（无需 TopoJSON 或额外拓扑库）；预览 PNG 不参与运行时加载。

## 7. 复现方式

环境：Windows PowerShell + 指定 Python（已装 shapely 2.2.0、Pillow 12.3.0、pyshp、numpy、pandas）。

```powershell
# 在项目根目录（本文件所在目录的上一级）执行；默认读取 data/raw 下原始文件，
# 写出 src/data/basemap.json 与 data/raw/basemap_preview.png，并运行回读 QA：
& 'C:\Users\99418\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/build_basemap.py

# 只重建数据、不重绘预览：
& 'C:\Users\99418\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/build_basemap.py --no-preview

# 覆盖参数示例（会同步写入 meta，不会改动默认脚本常量）：
& 'C:\Users\99418\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' scripts/build_basemap.py --tolerance 0.04 --min-area 0.002
```

通用写法（若 `python` 已在 PATH 中）：`python scripts/build_basemap.py`。

可用参数：`--land`、`--countries`（输入路径）；`--out`（输出 JSON）；`--preview`（预览路径）；`--no-preview`；`--tolerance`（默认 0.03°）；`--border-tolerance`（默认同 `--tolerance`）；`--min-area`（默认 0.001 平方度）；`--border-min-length`（默认 0.02°）；`--precision`（默认 2）。脚本固定写入区域 `REGION` 与关键检查点 `KEY_POINTS`；如需扩展区域/增删关键岛，请编辑脚本顶部常量（并同步更新本说明）。脚本退出码：0 = 构建与 QA 全部通过；1 = QA 有错误（错误会逐条打印）。

脚本每次运行都会：读取原始文件（不修改）→ 构建 → 写出紧凑 ASCII JSON → 从磁盘读回并执行 15 项 QA → 打印统计与检查结果 → 可选渲染预览。构建耗时约 0.9–1.2 s。

## 8. 前端集成建议

- **读取**：`const basemap = await (await fetch('./src/data/basemap.json')).json();`（JSON 为纯 ASCII，UTF-8 读取同样兼容）。
- **坐标与投影**：`[lon, lat]` 顺序、WGS84 度。底图经度线性 94…183；按等距圆柱投影映射（可与预览图一致：x 随经度线性、y 随纬度线性），**不要回卷** >180 的点；若所用地图库自动回卷，请改用手动投影或在其投影前对经度做平移。
- **绘制顺序**：先海洋底色 → `land.features` 填充（可加细描边）→ `boundaries.features` 描边（可开关）→ 轨迹/事件点 → 标签。陆地多边形均为单个 `Polygon`、无孔洞、逆时针外环；不需要 `MultiPolygon` 处理，也不需要容错修复。
- **轨迹经度归一化（必须）**：在筛选/投影之前统一 `lon = lon < 0 ? lon + 360 : lon`；范围过滤用 `lon ∈ [94, 183]`。否则 IBTrACS 中 180°E 以东的点（−180…−177）会错位或丢失；本次统计到 638 个点 / 207 个风暴（详见第 3 节）。若事件筛选只在 94–180°E 内进行，请显式排除 `lon<0` 的记录，避免它们在左侧越界。
- **边界层**：可选图层。每条 Feature 的 `properties.name` 可直接作为 tooltip/图例（如 “China–Mongolia”），`properties.countries` 为二元数组；如果需要按国家高亮，可预先把 `countries` 建索引。共有 24 对、25 条线；香港/澳门两段很短，可按缩放级别决定是否显示。
- **参考线 180°E**：数据中没有单独的经纬网/180° 参考线（预览图里的虚线只是自检绘制）；前端可用 `meta.region` 在 lon=180 处自行画一条淡色虚线并标注，以提示 180–183°E 区间是连续的展开坐标。
- **标签**：底图不带地名标签；lead 手动定义的标签点（城市/海区/岛名等）叠加在底图上即可。经度同样需要遵循 94–183 线性坐标（若标签含负经度请先归一化）。
- **体积/性能**：99.5 KiB，约 4,113 个坐标对；gzip -9 后实测 25.0 KiB，适合直接内嵌进前端包或作为静态资源加载；无需 TopoJSON、无需 shapely/geojson 拓扑库。

最小读取与叠加示意：

```js
const basemap = await (await fetch('./src/data/basemap.json')).json();
const normLon = (lon) => (lon < 0 ? lon + 360 : lon); // IBTrACS 等 -180..180 数据先归一化
const inRegion = (lon, lat) => {
  const L = normLon(lon);
  return L >= 94 && L <= 183 && lat >= -5 && lat <= 56;
};
// 绘制：land.features 填充；boundaries.features 视需要描边；
// 轨迹点 (normLon(lon), lat) 采用与底图一致的线性经度映射。
```

## 9. 版本与验证记录

- **v1.0 / 2026-12-27**：首个完整版本（task-2）。产出 `scripts/build_basemap.py`、`src/data/basemap.json`、`docs/basemap-notes.md`、`data/raw/basemap_preview.png`；未改动原始文件与其它成员文件。
- 参数决策：容差 0.03°（下限，优先保留海岸线/岛屿细节）；最小面积 0.001 平方度（比初版 0.002 多保留 8 个小岛、含瑙鲁，仅增加约 1.2 KiB；被剔除的只剩 7 个 <0.001 平方度的碎岛）；共享国界仅取 `boundary(A) ∩ boundary(B)`（避免与海岸线重复，且只有 25 条线、序列化后约 15 KB）；JSON 采用纯 ASCII 转义 en dash（Windows 解码器安全）。
- 最终自检：回读 QA **15/15 通过**；陆地 297 个多边形全部有效且无重叠；14 个关键岛屿检查点全部覆盖；0 个负经度、16 个 >180°E 坐标均在 180–183 内；24 对国界 / 25 条线全部在区域内；文件 101,931 B（99.5 KiB，占 900 KiB 预算 11.1%）；重复构建哈希一致；原始文件哈希未变。
- 复现命令与完整数字：执行 `python scripts/build_basemap.py`，stdout 即包含本文件第 5 节的全部统计与逐项检查结果；退出码 0。

## 10. 集成阶段修订（v1.1 / 2026-12-27，以此节为准）

应用集成时为了消除地图卡片内部出现的陆地裁切硬边，对底图范围做了一次扩展，并调整了前端投影方式：

- **范围**：由 `[94, -5, 183, 56]` 扩展为 **`[80, -12, 180, 60]`**（西/南/北侧留出陆地与海洋环境，东界止于 180°E；不再保留 180°E 以东的两座阿留申小岛）。研究域仍为 95°E–180°E、0°N–55°N，仅用于地图留白与边框衔接。
- **规模**：419 个 Polygon / 5,670 顶点 / 0 孔洞 / 419 环；陆域面积 2,405.4 sq deg；共享国界 40 国 / 35 对 / 41 条线 / 1,196 顶点；文件 **142,775 B（139.4 KiB）**；回读 QA 15/15 通过，0 个经度 >180° 坐标。
- **投影**：前端采用手动等距圆柱投影（`geoEquirectangular().scale(...).translate(...).center(...)`），显示区域 92°E–180°E、3°S–53°N，不再使用 `fitExtent` 拟合多边形，避免球形绕序与跨日界线边界造成的缩放偏差。
- **环绕序**：源 `basemap.json` 仍按 RFC 7946 保持外环逆时针；d3-geo 对小于半球的球面多边形要求**顺时针外环**，因此应用在加载时统一反转每个 Polygon 环（`src/lib/data.ts`），源文件本身保持不变。若改用 Leaflet/MapLibre 等库直接加载源文件，无需反转。
- **标签与网格**：前端在 92°E–180°E、3°S–53°N 的视图内自行绘制经纬网与中文/英文地名标签；经度均为 80–180 线性展开坐标，无负经度。
- **复现**：直接执行 `python scripts/build_basemap.py --no-preview`；脚本内的范围、关键岛屿清单与元数据说明已同步更新。本节以下以上数据取代第 1–9 节中的旧范围数字（94–183°E、-5–56°N、297 个多边形、101,931 B 等）。

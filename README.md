# RI ATLAS · 西北太平洋台风快速增强事件查询工具

基于 **NOAA NCEI IBTrACS v04r01** 最佳路径资料构建的交互式数据应用：检索 1980–2025 年西北太平洋热带气旋的快速增强（Rapid Intensification, RI）事件，在本地矢量地图上查看路径与增强位置，并从年份、季节、空间、强度等级与环境背景等角度进行统计与对比。

**在线体验**：[GitHub Pages](https://triplex331.github.io/wnp-ri-atlas/) · **源码仓库**：[TripleX331/wnp-ri-atlas](https://github.com/TripleX331/wnp-ri-atlas) · **更新记录**：[CHANGELOG.md](CHANGELOG.md)

![总览页](docs/screenshots/01-overview.png)

> 默认筛选（1980–2025、全年、阈值 30 kt / 24 h）：**1,345 个台风 / 65,888 个有效观测点 / 54,516 个有效 24 h 窗口 / 582 次 RI 事件（涉及 514 个台风）**。

## 快速开始

环境要求：Node.js ≥ 20（开发时使用 Node 24）。所有前端数据、字体、底图均已本地打包，**运行时不需要联网或地图瓦片服务**。

```bash
git clone https://github.com/TripleX331/wnp-ri-atlas.git
cd wnp-ri-atlas
pnpm install
pnpm build      # 类型检查 + 生产构建（输出 dist/）
pnpm start      # 启动本地静态服务，默认 http://127.0.0.1:5180
```

其他常用命令：

```bash
pnpm dev                         # Vite 开发服务器（127.0.0.1:5180）
pnpm check                       # 仅运行 TypeScript 类型检查
pnpm test                        # 端到端冒烟测试（9 组检查；需 Chrome 或 Edge）
CHROME_PATH=/path/to/chrome pnpm test
pnpm deploy:pages                # 重新构建并发布 dist/ 到 gh-pages 分支
```

`pnpm start` 默认监听 `127.0.0.1:5180`；可用环境变量 `PORT` / `HOST` 修改，例如 `PORT=8080 pnpm start`。

## 功能一览

### 1. 数据查询（全局筛选，所有页面实时联动）

- **年份范围**：1980–2025 双滑块（支持键盘 ←/→、PageUp/PageDown、Home/End），快捷「近 10 年 / 全部」。
- **发生月份**：1–12 月多选（按 RI 起始时刻的 UTC 月份；至少保留一个月）。
- **台风名称或编号**：可搜索英文名（如 `HAIYAN`、`HAGIBIS`）或 IBTrACS SID（如 `2013306N07162`、`2019278N16165`）；候选列表支持键盘 ↑/↓/Enter/Esc。选择台风后自动重置月份，并在必要时扩展年份范围以展示完整过程。
- **24 h 风速增幅阈值**：20–60 kt 连续可调，步长 5 kt，常用预设 25 / 30 / 35 / 40 kt；实时显示 kt 与 m/s（1 kt = 0.514444 m/s）。
- 侧栏与顶栏实时显示命中事件数、涉及台风数与导出条数；支持一键重置。

### 2. 路径与快速增强位置地图

- 本地 Natural Earth 1:50m 矢量底图 + 经纬网 + 中英文地名，不依赖外部瓦片。
- 展示筛选范围内的台风路径：背景路径、RI 台风路径、选中台风完整路径、选中事件的 24 h 增强路段分层渲染。
- 582 个 RI 起始位置按 **24 h 增幅分级着色**（30–39 / 40–49 / 50–59 / ≥60 kt，阈值变化时自动重分档），点径随增幅增大。
- **悬停**：RI 标记显示台风名、SID、时间窗口、起点经纬度、初始/增强后风速（kt 与 m/s）及增幅；路径节点显示时间、位置、风速与 24 h 变幅（无配对时明确提示）。
- **点击** RI 标记选中事件：高亮完整路径与 24 h 增强段，弹出事件卡片，可打开完整「事件档案」抽屉。
- **密度图层**：以 2.5° 网格聚合 RI 起始点，颜色由青绿到暖红；悬停单元格显示次数、经纬范围与主要台风。
- 支持滚轮/双指缩放、拖动平移、放大/缩小/重置视图、全屏查看；筛选变化自动重置视图。

![地图](docs/screenshots/02-map.png)

### 3. 事件明细与档案

- 表格支持按时间、初始风速、增强后风速、24 h 增幅排序；每页 10 / 15 / 25 条；分页与页码导航。
- 点击任意事件打开右侧**事件档案**：
  - 事件关键指标（初始/增强后风速与等级、起止位置、增幅 kt 与 m/s）；
  - 以事件起始时刻为基准的 −24 h 至 +48 h 风速演变折线图（阴影为 24 h 增强窗口）；
  - 事件起点的月平均环境背景（SST、垂直风切变、600 hPa 相对湿度）；
  - 事件合并口径与达标窗口数。
- **CSV 导出**：导出当前筛选后的合并 RI 事件（按起始时间升序，UTF-8 with BOM，CRLF）；包含台风名、SID、起止时间/经纬度、初末风速（kt/m/s）、增幅（kt/m/s）、等级、合并窗口数、阈值等 19 个字段。可从顶栏或事件页导出。

![事件明细](docs/screenshots/03-events.png)

### 4. 统计分析

- **各年份 RI 事件数量**：切换「事件数 / 涉及台风 / 平均增幅」三种指标，标注峰值与均值线；悬停读取当年明细。
- **各月份发生频次**：12 个月柱状图，标注峰值与 7–10 月集中度；悬停显示事件数、占比与涉及台风数。
- **空间分布**：独立 2.5° 经纬网格地图 + 高发网格 TOP 5；悬停网格读取次数与主要台风；标注高发区占比。
- **增强前后的强度跃迁**：桑基图展示初始等级 → 24 h 后等级的事件流向；悬停流带/节点读取次数、占比与平均增幅；底部给出平均风速变化与达台风级比例。

![统计图表](docs/screenshots/05-stats-charts.png)

### 5. RI 与非 RI 对比 + 环境背景

- 对比单元为**全部有效 24 h 滑动窗口**：`ΔV24 ≥ 阈值` 为 RI 窗口，其余为非 RI 窗口；与统计页的「合并事件」口径明确区分。
- 指标卡：RI 窗口占比、平均 24 h 风速变化、平均初始风速、24 h 后达台风级（≥64 kt）比例。
- **24 h 风速变化分布**：RI / 非 RI 双向归一化直方图，阈值线标注；悬停显示各区间窗口数与组内占比。
- **不同初始风速下的 RI 发生率**：10 kt 初始风速分组的 RI 窗口占比与样本量。
- **逐月 RI 发生率**：逐月 RI 窗口 / 全部有效窗口的折线，叠加整体占比参考线。
- **环境背景对照**：海表温度 SST、200–850 hPa 垂直风切变、600 hPa 相对湿度在 RI / 非 RI 窗口起点的月平均气候态均值，附差值、读法说明与口径警示。

![RI 对比](docs/screenshots/07-compare-charts.png)

### 6. 数据方法

- 可追溯的数据来源、纳入/清洗规则、RI 定义与事件合并、强度等级换算、统计与对比口径、环境变量定义、已知局限、引用与复现文档。
- 页面内提供可下载的完整说明：[数据与口径](docs/data-notes.md)、[环境气候态](docs/env-notes.md)、[底图处理](docs/basemap-notes.md)（应用内链接指向 `public/docs/` 副本）。
- 筛选阈值、年份、月份实时带入数据方法页速查卡。

### 7. 响应式与可访问性

- 桌面（≥1121px）左侧固定导航与筛选；移动端抽屉式侧栏、卡片化事件列表、自适应地图与图表。
- 经真实 Chrome 测试：1440×1000、1440×900、390×844（移动）；移动端无横向溢出。
- 滑块/按钮/选项具备 ARIA 标签与键盘操作；抽屉支持焦点管理、Esc 关闭与 Tab 焦点循环；支持 `prefers-reduced-motion`。

## 数据口径速览

| 项目 | 口径 |
|---|---|
| 数据源 | NOAA NCEI **IBTrACS v04r01**，WP 分区点集（文件更新 2026-12-24；获取 2026-12-27） |
| 时段 | 1980–2025 年完整风季（46 季；不含尚未结束的 2026 年） |
| 空间域 | 95°E–180°E，0°N–55°N |
| 风速 | `USA_WIND`（JTWC 1 分钟持续风，kt）；时间均为 UTC |
| 阶段/清洗 | 仅 `NATURE` = TS/SS；剔除缺测；不跨机构拼接、不对缺测风速插值；共 1,345 个台风、65,888 个观测点（162 个系统因无有效 TS/SS 风速未纳入） |
| 有效 24 h 窗口 | 同一台风在 `t` 与 `t + 24 h` 恰有 TS/SS 观测；共 54,516 个 |
| RI 窗口 | `ΔV24 = V(t+24h) − V(t) ≥ 阈值`（默认 30 kt / 24 h） |
| RI 事件 | 同一台风连续达标窗口（相邻起始间隔 ≤ 24 h）合并为一次；取 ΔV24 最大的窗口为代表；默认阈值下 582 次、涉及 514 个台风 |
| 非 RI 窗口 | 所有有效 24 h 窗口中 `ΔV24 < 阈值` 的窗口 |
| 空间网格 | 2.5° × 2.5°（地图概览的快速解读热点为 5° 网格） |
| 强度等级 | 按中国气象局常用业务标准的 kt 近似区间：TD <34、TS 34–47、STS 48–63、TY 64–80、STY 81–99、SuperTY ≥100 kt |
| 环境背景 | 1991–2020 年月平均气候态；取窗口起点最近 2.5° 格点；**非事件时刻再分析值** |

### 环境变量来源

- **SST**：NOAA OISST v2.1 高分辨率（0.25°）月平均 LTM 1991–2020；双线性插值到 2.5°，陆/近岸格点用最近有效海洋格点填补（仅保持数组完整，不代表陆地表面温度）。
- **200–850 hPa 垂直风切变**：NCEP/NCAR Reanalysis 1 月平均 LTM 的 `uwnd` / `vwnd`（200、850 hPa），`sqrt((u200−u850)² + (v200−v850)²)`，单位 m/s。
- **600 hPa 相对湿度**：NCEP/NCAR Reanalysis 1 月平均 LTM 的 `rhum` 600 hPa（%）。
- 环境数据完整说明、QA 与引用见 [环境气候态说明](docs/env-notes.md)。

> 重要限制：环境数据是 1991–2020 年月平均气候态，不是台风事件时刻的瞬时环境；月平均风场计算的切变会平滑槽脊、急流与台风外流。环境对照只作大尺度背景描述，不能用于单次事件环境判定或因果推断。

## 项目结构

```text
├─ src/
│  ├─ App.tsx                 # 全局筛选状态、Hash 路由、CSV 导出与页面装配
│  ├─ pages/                  # 路径总览 / 事件明细 / 统计分析 / RI 对比 / 数据方法
│  ├─ components/             # 地图、抽屉、侧栏、顶栏与图表组件
│  ├─ lib/                    # 数据装载、RI 事件提取、CSV、环境采样、格式化、主题与导航
│  ├─ data/                   # tracks.json / basemap.json / env_climatology.json
│  ├─ assets/fonts/           # 自托管 Noto Serif/Sans SC、Bricolage Grotesque、IBM Plex Mono 子集
│  └─ styles/                 # 设计令牌与各页面/组件样式
├─ scripts/
│  ├─ build_tracks.py         # IBTrACS 清洗、24h 窗口、事件校验与 docs/data-notes.md
│  ├─ build_basemap.py        # Natural Earth 裁剪/简化/国界/QA/预览
│  ├─ fetch_env.py            # 环境气候态下载、合成、质检与写出
│  ├─ fetch_raw.py            # 下载 IBTrACS points zip 与 Natural Earth 原始文件（不入库）
│  ├─ fetch_fonts.mjs         # 按界面实际字符子集化并自托管字体
│  ├─ deploy_pages.mjs        # 将 dist/ 发布到 gh-pages 分支
│  └─ serve.mjs               # 轻量静态服务器（dist/，SPA fallback，无依赖）
├─ tests/smoke.mjs            # 9 组端到端检查（桌面 + 移动）
├─ docs/                      # 数据/环境/底图说明与截图
├─ public/docs/               # 应用内可下载的说明文档副本
├─ data/raw/                  # 原始/中间数据（不入库；由 fetch_raw.py / fetch_env.py 下载）
└─ dist/                      # 构建产物（pnpm build）
```

## 重新生成数据（可选）

原始大文件（约 20MB 的 IBTrACS + Natural Earth，以及环境 LTM 约 35MB）**不纳入 Git 版本控制**；应用运行所需的成品数据已提交在 `src/data/` 中，因此仅运行应用无需下载它们。需要重建数据时，依赖 Python 3.12 + `pyshp`、`shapely`、`netCDF4`、`numpy`、`Pillow` 等。

```bash
# 0) 下载原始输入（IBTrACS points zip + Natural Earth 50m，带 SHA-256 校验）
python scripts/fetch_raw.py
# 1) 最佳路径（脚本会自动从 data/raw/IBTrACS.WP.points.zip 解压）
python scripts/build_tracks.py
# 2) 底图（读取 data/raw/ne_50m_*.geojson）
python scripts/build_basemap.py --no-preview
# 3) 环境气候态（从 NOAA PSL 下载 LTM 并写出 src/data/env_climatology.json；约 70MB 原始文件）
python scripts/fetch_env.py --help
# 4) 字体子集（需要联网访问 Google Fonts；仅当界面文案新增汉字后需要重跑）
node scripts/fetch_fonts.mjs
pnpm build
```

- `build_tracks.py` 重复构建哈希一致（已验证自动解压前后 `tracks.json` SHA-256 相同）；`build_basemap.py` 回读 QA 15/15 通过。
- 底图范围 80°E–180°E、12°S–60°N（含周边陆海上下文）；应用显示域 92°E–180°E、3°S–53°N，研究域 95°E–180°E、0°N–55°N。源文件外环遵循 RFC 7946（逆时针），应用加载时反转以适配 d3-geo 顺时针约定；详见 [底图处理说明](docs/basemap-notes.md) 第 10 节。
- 字体：Noto Serif SC / Noto Sans SC / IBM Plex Mono / Bricolage Grotesque（SIL Open Font License），字符子集覆盖全部静态界面文案；动态英文台风名由 Latin 字体与系统回退覆盖。
- `fetch_raw.py` 会校验 SHA-256：Natural Earth 固定 v5.1.2；IBTrACS 若 NOAA 就地更新了 v04r01 文件会给出警告并拒绝使用，可用 `--allow-changed-ibtracs` 接受新版（结果可能与当前数据略有差异）。

## GitHub 独立仓库与 Pages 部署

- 本应用作为独立仓库维护：[`TripleX331/wnp-ri-atlas`](https://github.com/TripleX331/wnp-ri-atlas)，与其它项目互不混放。
- **分支约定**：`main` 保存源码、文档、测试与成品数据；`gh-pages` 仅保存 `dist/` 构建产物，由 GitHub Pages 托管在线版本。
- **在线地址**：<https://triplex331.github.io/wnp-ri-atlas/>（Vite `base: './'`，可直接在子路径下运行）。
- **版本发布**：[Releases](https://github.com/TripleX331/wnp-ri-atlas/releases)；`v1.0.0` 起每个版本提供源码归档与可直接部署的 `dist` 静态构建包。
- **更新发布**：

  ```bash
  pnpm build
  pnpm deploy:pages    # 在临时目录创建孤立 gh-pages 提交并推送，不污染 main
  ```

  首次启用 Pages 时，在仓库 **Settings → Pages** 选择 `Deploy from a branch`，分支选 `gh-pages`、目录 `/ (root)`；也可使用 GitHub CLI：

  ```bash
  gh api -X POST repos/TripleX331/wnp-ri-atlas/pages \
    -f 'source[branch]=gh-pages' -f 'source[path]=/'
  ```

  若在其它 GitHub 账号/仓库复刻：先创建空仓库并添加 `origin`，运行 `pnpm build && pnpm deploy:pages`，再按上述方式启用 Pages 即可。

## 测试

`pnpm test` 会自动在 5199 端口启动静态服务、以无头 Chrome/Edge 运行 9 组断言并关闭服务；由于 `dist/` 不入库，**首次运行测试前请先执行 `pnpm build`**：

1. 总览：582 事件 / 582 标记 / 字体加载 / KPI；
2. 地图：RI 标记悬停、点击选中、打开档案、Esc 关闭；
3. 地图：路径节点悬停、密度图层、缩放与重置；
4. 筛选：阈值、台风搜索、CSV 下载（列名/行数）、重置与 SID 检索；
5. 事件明细：排序、分页、打开档案；
6. 统计：四类图表渲染与年度悬停；
7. 对比：占比、环境读法、初始风速发生率悬停；
8. 数据方法：数据规模与 3 份说明文档 HTTP 200；
9. 移动端：无横向溢出、菜单导航、卡片列表、抽屉打开/关闭。

测试同时断言浏览器 console/page error 为空。最近一次运行：**9/9 通过，0 浏览器错误**。

## 技术实现

- **React 19 + TypeScript + Vite 6**；D3 仅用于 `d3-geo`（投影/路径）与 `d3-zoom`（平移缩放），无重型图表库。
- 图表均为定制 SVG / DOM 组件：年度/月度柱图、双向分布图、发生率柱图、逐月折线、桑基图、空间网格小地图；采用 `ResizeObserver` 自适应宽度与自绘 tooltip。
- 事件归并、窗口比较与环境采样均在浏览器内基于打包数据实时计算；阈值/月份/年份/搜索联动无需请求后端。
- 生产构建：JS ≈ 2.77 MB（gzip ≈ 755 KB）+ CSS ≈ 112 KB（gzip ≈ 20 KB）+ 字体 ≈ 669 KB；因内嵌全部最佳路径与环境数据，首次加载需下载约 2.77 MB 脚本，之后所有筛选与图表交互均为本地计算。
- 零运行时外部请求：底图、字体、数据均在包内；仅数据方法页的外部引用链接会在用户点击时跳转。

## 已知局限（摘要）

完整列表见应用内「数据方法」页与 [数据与口径说明](docs/data-notes.md)。

- IBTrACS 为多机构最佳路径融合；不同年代、机构风速平均时距与定强习惯差异明显，早期卫星定强不确定性更大；`USA_WIND` 1 分钟风不能与 CMA 2 分钟风逐例等价。
- 仅做“同一时刻 +24 h”的精确配对（不再插值），且限定 95–180°E、0–55°N 与 TS/SS 阶段；域外/其他阶段事件不计入。
- 事件合并规则（相邻达标窗口间隔 ≤ 24 h）为经验口径；改变阈值会同时改变事件与合并结果。
- 对比页的 24 h 窗口高度重叠、由阈值直接划分；仅为描述性对照，未做独立性或显著性检验。
- 环境变量为月平均气候态，不是事件时刻瞬时环境；SST 陆格点为最近海洋代理值；不能据此推断因果。
- 本工具仅供科研、教学与数据探索，**非 NOAA 官方产品**，不构成预警、业务定强或防灾决策依据。

## 许可

- **本项目代码与原创文档**：MIT License（见 [LICENSE](LICENSE)）。
- **第三方数据与字体**：IBTrACS、NCEP/NCAR Reanalysis、NOAA OISST、Natural Earth、Noto / IBM Plex / Bricolage 字体分别遵循其各自许可与引用要求；详见文末引用与 `docs/`。

## 数据与文献引用

- Knapp, K. R., M. C. Kruk, D. H. Levinson, H. J. Diamond, and C. J. Neumann, 2010: The International Best Track Archive for Climate Stewardship (IBTrACS). *Bull. Amer. Meteor. Soc.*, 91, 363–376. <https://doi.org/10.1175/2009BAMS2755.1>
- Kaplan, J., and M. DeMaria, 2003: Large-Scale Characteristics of Rapidly Intensifying Tropical Cyclones in the North Atlantic Basin. *Wea. Forecasting*, 18, 1093–1108.
- Kalnay, E., et al., 1996: The NCEP/NCAR 40-Year Reanalysis Project. *Bull. Amer. Meteor. Soc.*, 77, 437–471.
- Kistler, R., et al., 2001: The NCEP–NCAR 50-Year Reanalysis: Monthly Means CD-ROM and Documentation. *Bull. Amer. Meteor. Soc.*, 82, 247–267.
- Reynolds, R. W., et al., 2002: An Improved In Situ and Satellite SST Analysis for Climate. *J. Climate*, 15, 1609–1625.
- Banzon, V., et al., 2016: A long-term record of blended satellite and in situ sea-surface temperature for climate monitoring, modeling and environmental studies. *Earth Syst. Sci. Data*, 8, 165–176. <https://doi.org/10.5194/essd-8-165-2016>
- NOAA/NCEI OISST v2.1 DOI: <https://doi.org/10.25921/RE9P-PT57>
- Natural Earth 1:50m（公有领域）: <https://www.naturalearthdata.com/>
- 数据产品页：[IBTrACS](https://www.ncei.noaa.gov/products/international-best-track-archive)、[NOAA PSL NCEP/NCAR Reanalysis 1](https://psl.noaa.gov/data/gridded/data.ncep.reanalysis.derived.html)、[NOAA PSL OISST v2](https://psl.noaa.gov/data/gridded/data.noaa.oisst.v2.html)

## 更多截图

| 事件明细 | 统计总览 | 对比与环境 |
|---|---|---|
| ![事件](docs/screenshots/03-events.png) | ![统计](docs/screenshots/04-stats-top.png) | ![对比](docs/screenshots/06-compare-top.png) |

| 移动端总览 | 移动端事件 | 移动端筛选 |
|---|---|---|
| ![移动总览](docs/screenshots/09-mobile-overview.png) | ![移动事件](docs/screenshots/12-mobile-events.png) | ![移动侧栏](docs/screenshots/11-mobile-sidebar.png) |

---

RI ATLAS · 西北太平洋台风快速增强事件查询工具 · 2026

import { ArrowUpRight, BookOpen, Database, ExternalLink, FileText, Scale, ShieldAlert } from "lucide-react";
import { FilterSummary } from "../components/FilterSummary";
import { TRACK_META, type Track } from "../lib/data";
import { INTENSITY_LEVELS } from "../lib/theme";
import { fmtInt, fmtMs, KT_TO_MS } from "../lib/format";

interface MethodPageProps {
  threshold: number;
  yearFrom: number;
  yearTo: number;
  months: number[];
  selectedStorm: Track | null;
  query: string;
}

const NAV_SECTIONS = [
  { id: "source", num: "01", title: "数据来源与覆盖" },
  { id: "definition", num: "02", title: "快速增强如何判定" },
  { id: "scale", num: "03", title: "强度等级与换算" },
  { id: "metrics", num: "04", title: "统计与对比口径" },
  { id: "limits", num: "05", title: "已知局限" },
  { id: "cite", num: "06", title: "引用、许可与复现" },
];
const CMA_MS_RANGES = ["< 17.2", "17.2–24.4", "24.5–32.6", "32.7–41.4", "41.5–50.9", "≥ 51.0"];

export function MethodPage({ threshold, yearFrom, yearTo, months, selectedStorm, query }: MethodPageProps) {
  return (
    <div className="page method-page">
      <header className="page-head">
        <div className="page-head__main">
          <div className="page-kicker">
            <span>05 / METHODOLOGY</span>
            <span className="page-kicker__line" />
            <span>DATA &amp; DEFINITIONS</span>
          </div>
          <h1>数据、口径与边界</h1>
          <p className="page-lead">
            一份可追溯的快速增强图鉴：说明数据从何而来、RI 如何被识别、图表里的每个数字如何计算，以及哪些结论不能从本工具中读出。
          </p>
        </div>
        <div className="page-head__mark" aria-hidden="true">
          05
        </div>
      </header>

      <FilterSummary yearFrom={yearFrom} yearTo={yearTo} months={months} threshold={threshold} selectedStorm={selectedStorm} query={query} />

      <div className="method-ledger" aria-label="数据规模速览">
        <div>
          <span>完整风季</span>
          <strong>46<small>季</small></strong>
          <em>1980—2025</em>
        </div>
        <div>
          <span>纳入台风</span>
          <strong>{fmtInt(TRACK_META.stormCount)}<small>个</small></strong>
          <em>有效 TS/SS 观测</em>
        </div>
        <div>
          <span>观测点</span>
          <strong>{fmtInt(TRACK_META.pointCount)}<small>个</small></strong>
          <em>USA_WIND 有效</em>
        </div>
        <div>
          <span>有效 24 h 窗口</span>
          <strong>{fmtInt(TRACK_META.windowCount)}<small>个</small></strong>
          <em>精确时刻配对</em>
        </div>
        <div>
          <span>默认 RI 事件</span>
          <strong>{fmtInt(TRACK_META.baselineEvents)}<small>次</small></strong>
          <em>30 kt / 24 h</em>
        </div>
      </div>

      <div className="method-layout">
        <main className="method-content">
          <section id="source" className="method-section">
            <div className="method-section__head">
              <span className="method-section__num">01</span>
              <h2>数据来源与覆盖</h2>
            </div>
            <div className="method-source-card">
              <div className="method-source-card__main">
                <div className="method-source-card__icon">
                  <Database size={20} />
                </div>
                <div>
                  <strong>NOAA NCEI IBTrACS v04r01</strong>
                  <span>International Best Track Archive for Climate Stewardship · Western North Pacific (WP) · points</span>
                </div>
              </div>
              <a className="method-source-card__link" href="https://www.ncei.noaa.gov/products/international-best-track-archive" target="_blank" rel="noreferrer">
                NOAA 产品页 <ExternalLink size={13} />
              </a>
            </div>
            <p>
              本工具使用 NOAA 国家环境信息中心（NCEI）发布的 <strong>IBTrACS v04r01</strong> 西北太平洋（WP）分区点集，文件时间戳为 2026-12-24，本地获取日期为 2026-12-27。研究时段为 <strong>1980–2025 年共 46 个完整风季</strong>（按 IBTrACS SEASON 字段），不包含尚未结束的 2026 年。
            </p>
            <ul className="method-list">
              <li>
                <strong>风速：</strong>使用 <code>USA_WIND</code>（JTWC 1 分钟平均持续风速，单位 kt）；<strong>位置：</strong><code>LAT</code> / <code>LON</code>；<strong>时间：</strong>IBTrACS <code>ISO_TIME</code>，全部以 UTC 显示。
              </li>
              <li>
                <strong>空间域：</strong>95°E–180°E、0°N–55°N。越过 180° 进入中太平洋或西行进入北印度洋的段落不纳入；经度按 IBTrACS 原始 0–360° 记法归一化。
              </li>
              <li>
                <strong>阶段：</strong>仅保留 <code>NATURE</code> 为 TS（热带）或 SS（副热带）的观测，排除 ET（温带变性）、DS、LO、MX、NR 等阶段，避免把温带变性过程中的风速增强误判为 RI。
              </li>
              <li>
                <strong>清洗：</strong>剔除经纬度或 <code>USA_WIND</code> 缺测的记录；不跨机构拼接风速，不对缺测风速插值。同一天文时刻若重复仅保留首条。最终纳入 <strong>{fmtInt(TRACK_META.stormCount)} 个台风/热带气旋</strong>、<strong>{fmtInt(TRACK_META.pointCount)} 个观测点</strong>；{fmtInt(1507 - TRACK_META.stormCount)} 个系统因无有效 TS/SS 风速观测未纳入。
              </li>
            </ul>
            <div className="method-callout">
              <BookOpen size={16} aria-hidden="true" />
              <p>
                推荐引用：Knapp, K. R., M. C. Kruk, D. H. Levinson, H. J. Diamond, and C. J. Neumann, 2010: The International Best Track Archive for Climate Stewardship (IBTrACS). <em>Bull. Amer. Meteor. Soc.</em>, 91, 363–376.{' '}
                <a href="https://doi.org/10.1175/2009BAMS2755.1" target="_blank" rel="noreferrer">
                  doi:10.1175/2009BAMS2755.1
                </a>
              </p>
            </div>
          </section>

          <section id="definition" className="method-section">
            <div className="method-section__head">
              <span className="method-section__num">02</span>
              <h2>快速增强如何判定</h2>
            </div>
            <p>
              快速增强（Rapid Intensification, RI）通常定义为热带气旋在 24 小时内最大持续风速增加达到或超过某一阈值。本工具采用 24 小时滑动窗口，默认阈值为经典的 <strong>30 kt / 24 h</strong>，并允许在 20–60 kt 间以 5 kt 步长实时调整。
            </p>
            <div className="formula-card">
              <div className="formula-card__eq">
                <span>ΔV<sub>24</sub></span>
                <span>=</span>
                <span>V(t + 24 h)</span>
                <span>−</span>
                <span>V(t)</span>
                <span className="formula-card__op">≥</span>
                <span className="formula-card__thr">{threshold} kt</span>
              </div>
              <div className="formula-card__meta">
                <span>当前界面阈值：≥ {threshold} kt / 24 h</span>
                <span>≈ {fmtMs(threshold)} m/s / 24 h</span>
                <span>1 kt = {KT_TO_MS} m/s</span>
              </div>
            </div>
            <ul className="method-list">
              <li>
                <strong>窗口：</strong>对每个 TS/SS 观测时刻 t，若同一台风在 t + 24 h 恰有有效 TS/SS 观测，则构成一个有效 24 h 窗口。本工具只做“同一时刻 +24 h”的精确配对，不再二次插值；未设置初始风速下限。
              </li>
              <li>
                <strong>事件合并：</strong>同一台风连续达标的 24 h 窗口（相邻窗口起始时刻间隔 ≤ 24 h）合并为一次 RI 事件；取其中 ΔV24 最大的窗口作为代表窗口，并以其起始时刻、起始位置、初始风速与 24 h 后风速报告事件。因此，事件数通常小于达标窗口数。
              </li>
              <li>
                <strong>非 RI 窗口：</strong>所有有效 24 h 窗口中 ΔV24 &lt; 当前阈值的窗口，用于对比页。有效窗口彼此存在时间重叠，属于滑动窗口样本。
              </li>
              <li>
                <strong>强度等级：</strong>按事件初始风速与 24 h 后风速落入的中国气象局业务等级近似区间，分别标注“增强前 / 增强后”等级。
              </li>
            </ul>
            <div className="method-example">
              <div className="method-example__tag">抽样核对 · HAIYAN 2013</div>
              <div className="method-example__body">
                <div>
                  <span>2013-11-05 00:00 UTC</span>
                  <strong>70 → 130 kt</strong>
                    <em>+60 kt / 24 h</em>
                </div>
                <div>
                  <span>起始位置</span>
                  <strong>6.5°N, 145.9°E</strong>
                  <em>2013 年第 30 号台风海燕</em>
                </div>
              </div>
              <p>同一口径下，HAGIBIS (2019) 于 10-06 09:00 UTC 起 24 h 内 55 → 155 kt（+100 kt）；MANGKHUT (2018) 于 09-10 06:00 UTC 起 24 h 内 90 → 140 kt（+50 kt）。</p>
            </div>
          </section>

          <section id="scale" className="method-section">
            <div className="method-section__head">
              <span className="method-section__num">03</span>
              <h2>强度等级与换算</h2>
            </div>
            <p>
              等级标签用于直观阅读，不替代各机构正式定强。下表按 kt 阈值近似对应中国气象局（CMA）常用业务标准；由于 IBTrACS <code>USA_WIND</code> 为 1 分钟平均持续风，而 CMA 业务定强使用 2 分钟平均风，两者不能逐例等价。
            </p>
            <div className="table-scroll">
              <table className="method-table">
                <thead>
                  <tr>
                    <th scope="col">等级</th>
                    <th scope="col">英文缩写</th>
                    <th scope="col">风速区间（kt）</th>
                    <th scope="col">近似风速区间（m/s）</th>
                  </tr>
                </thead>
                <tbody>
                  {INTENSITY_LEVELS.map((level, index) => {
                    const minKt = level.minKt;
                    const nextKt = INTENSITY_LEVELS[index + 1]?.minKt;
                    const ktLabel = nextKt ? (index === 0 ? "< " + nextKt : minKt + "–" + (nextKt - 1)) : "≥ " + minKt;
                    const msLabel = CMA_MS_RANGES[index] ?? "—";
                    return (
                      <tr key={level.key}>
                        <td>
                          <span className="method-table__cat">
                            <i style={{ background: level.color }} />
                            {level.label}
                          </span>
                        </td>
                        <td>
                          <code>{level.abbr}</code>
                        </td>
                        <td>{ktLabel}</td>
                        <td>{msLabel}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="unit-strip">
              <Scale size={16} aria-hidden="true" />
              <span>
                换算关系：<code>1 kt = 0.514444 m/s</code>，<code>1 m/s = 1.943844 kt</code>。界面与导出文件以 kt 为主单位，并在需要处给出 m/s 参考值。
              </span>
            </div>
          </section>

          <section id="metrics" className="method-section">
            <div className="method-section__head">
              <span className="method-section__num">04</span>
              <h2>统计与对比口径</h2>
            </div>
            <div className="method-grid">
              <div className="method-mini">
                <h3>年 / 月统计</h3>
                <p>
                  年度、月度图表均按<strong>代表窗口起始时刻</strong>归属；年份为 UTC 日历年，月份为 UTC 月。侧栏年份筛选按 IBTrACS SEASON（风季），极少数跨年个例可能与图表日历年归属不同。年度指标可切换为事件数、涉及台风数或平均 24 h 增幅。
                </p>
              </div>
              <div className="method-mini">
                <h3>空间分布</h3>
                <p>
                  地图与统计页空间分布均使用 RI 事件<strong>起始点</strong>坐标；空间网格为 <strong>2.5° × 2.5°</strong>（地图概览中的快速解读热点为 5° 网格）。路径图按当前月份筛选显示路径时段，选中的事件/台风会显示完整路径。
                </p>
              </div>
              <div className="method-mini">
                <h3>RI 与非 RI 对比</h3>
                <p>
                  对比页以<strong>全部有效 24 h 窗口</strong>为样本（而非合并事件）：ΔV24 ≥ 阈值归入 RI 窗口，否则归入非 RI 窗口。展示平均增幅、平均初始风速、24 h 后达台风级比例、ΔV24 分布、初始风速分组发生率、逐月发生率与环境背景；窗口相互重叠，未做独立性或显著性检验。
                </p>
              </div>
              <div className="method-mini">
                <h3>环境背景</h3>
                <p>
                  SST、200–850 hPa 垂直风切变与 600 hPa 相对湿度取窗口起点最近 2.5° 格点的 <strong>1991–2020 年月平均气候态</strong>（按日历月）。这是大尺度背景对照，<strong>不是事件时刻的瞬时再分析值</strong>，不能据此推断因果。
                </p>
              </div>
              <div className="method-mini">
                <h3>CSV 导出</h3>
                <p>
                  导出当前筛选后的<strong>合并 RI 事件</strong>，按起始时间升序；含台风名、IBTrACS 编号、起止时间（UTC）、起止经纬度、初末风速（kt 与 m/s）、24 h 增幅、等级、合并窗口数与当前阈值。文件为 UTF-8 with BOM，便于 Excel 直接打开。
                </p>
              </div>
              <div className="method-mini">
                <h3>地图交互</h3>
                <p>
                  路径/密度双图层；支持拖动平移、滚轮/双指缩放、全屏与重置。悬停 RI 标记或路径节点读取详情；点击 RI 标记选中事件并显示档案入口；密度图层以 2.5° 网格聚合事件起点，悬停显示次数与主要台风。
                </p>
              </div>
            </div>
            <div className="env-definition">
              <h3>环境变量定义</h3>
              <ul className="method-list">
                <li>
                  <strong>海表温度（SST，°C）：</strong>NOAA OISST v2.1 高分辨率 0.25° 月平均长期平均（1991–2020）的 0 m 海温，双线性插值到 2.5° 目标网格；陆格点/近岸格点用最近有效海洋格点填补，仅为数组完整，不代表陆地表面温度。
                </li>
                <li>
                  <strong>垂直风切变（m/s）：</strong><code>sqrt((u200 − u850)² + (v200 − v850)²)</code>，其中 u、v 为 NCEP/NCAR Reanalysis 1 月平均 LTM（1991–2020）的 200 hPa 与 850 hPa 纬向/经向风。
                </li>
                <li>
                  <strong>中层相对湿度（%）：</strong>NCEP/NCAR Reanalysis 1 月平均 LTM（1991–2020）的 600 hPa 相对湿度 <code>rhum</code>，四舍五入取整；未做截断。
                </li>
                <li>
                  <strong>采样方式：</strong>对每个有效 24 h 窗口，取窗口起点的经纬度与起始月份，匹配最近的 2.5° 气候态格点；对比页报告 RI 与非 RI 两组的算术平均。环境数据来源：NOAA PSL；访问日期 2026-12-27。
                </li>
              </ul>
            </div>
          </section>

          <section id="limits" className="method-section">
            <div className="method-section__head">
              <span className="method-section__num">05</span>
              <h2>已知局限</h2>
            </div>
            <div className="limits-card">
              <div className="limits-card__icon">
                <ShieldAlert size={20} />
              </div>
              <ul className="limits-list">
                <li><strong>最佳路径的不确定性：</strong>IBTrACS 融合多机构最佳路径；不同年代、不同机构的定强习惯与平均风时距存在差异，早期卫星时代（尤其 1980 年代）定强不确定性更大。</li>
                <li><strong>风速口径：</strong><code>USA_WIND</code> 为 JTWC 1 分钟持续风，与中国气象局 2 分钟平均风、日本气象厅 10 分钟平均风不能直接等价；中文等级标签仅为近似映射。</li>
                <li><strong>精确 24 h 配对：</strong>只使用恰有 t + 24 h 观测的窗口；若某时刻缺少配对观测，该窗口被跳过。IBTrACS 3 小时间隔记录中对原始 6 小时观测的插值可能影响 ΔV24 细节。</li>
                <li><strong>域外与阶段：</strong>仅统计 95°E–180°E、0°N–55°N 内的 TS/SS 阶段；越过 180° 或已转为温带气旋后的增强不计入，因此与不设空间/阶段限制的研究结果会有差异。</li>
                <li><strong>事件合并规则：</strong>“相邻达标窗口起始间隔 ≤ 24 h 即合并”为经验规则；阈值改变会同时改变事件数与合并结果，比较不同阈值的事件数时需注意。</li>
                <li><strong>滑动窗口重叠：</strong>对比页的 24 h 窗口高度重叠，RI / 非 RI 由阈值直接划分，组间差异为描述性统计；未进行独立性检验，不能把比例差异当作独立样本推断。</li>
                <li><strong>环境数据限制：</strong>环境变量为 1991–2020 年月平均气候态，缺少事件时刻的天气尺度变率；样本处在同一网格/月份时会共享相同背景值，且陆格点 SST 为海洋邻近填补。相关差异不能解释为因果机制。</li>
                <li><strong>用途：</strong>本工具用于科研、教学与数据探索，不构成官方预警、业务定强或防灾决策依据。</li>
              </ul>
            </div>
          </section>

          <section id="cite" className="method-section">
            <div className="method-section__head">
              <span className="method-section__num">06</span>
              <h2>引用、许可与复现</h2>
            </div>
            <div className="cite-grid">
              <div className="cite-card">
                <h3><FileText size={16} /> 数据与文献</h3>
                <ul>
                  <li>Knapp, K. R., et al., 2010: The International Best Track Archive for Climate Stewardship (IBTrACS). <em>Bull. Amer. Meteor. Soc.</em>, 91, 363–376. <a href="https://doi.org/10.1175/2009BAMS2755.1" target="_blank" rel="noreferrer">doi:10.1175/2009BAMS2755.1</a></li>
                  <li>Kaplan, J., and M. DeMaria, 2003: Large-Scale Characteristics of Rapidly Intensifying Tropical Cyclones in the North Atlantic Basin. <em>Wea. Forecasting</em>, 18, 1093–1108. <a href="https://doi.org/10.1175/1520-0434(2003)018%3C1093:LSORIT%3E2.0.CO;2" target="_blank" rel="noreferrer">doi:10.1175/1520-0434(2003)018&lt;1093:LSORIT&gt;2.0.CO;2</a></li>
                  <li>Kalnay, E., et al., 1996: The NCEP/NCAR 40-Year Reanalysis Project. <em>Bull. Amer. Meteor. Soc.</em>, 77, 437–471.</li>
                  <li>Kistler, R., et al., 2001: The NCEP–NCAR 50-Year Reanalysis: Monthly Means CD-ROM and Documentation. <em>Bull. Amer. Meteor. Soc.</em>, 82, 247–267.</li>
                  <li>Reynolds, R. W., et al., 2002: An Improved In Situ and Satellite SST Analysis for Climate. <em>J. Climate</em>, 15, 1609–1625.</li>
                  <li>Banzon, V., et al., 2016: A long-term record of blended satellite and in situ sea-surface temperature. <em>Earth Syst. Sci. Data</em>, 8, 165–176. <a href="https://doi.org/10.5194/essd-8-165-2016" target="_blank" rel="noreferrer">doi:10.5194/essd-8-165-2016</a></li>
                  <li>NOAA/NCEI OISST v2.1 DOI: <a href="https://doi.org/10.25921/RE9P-PT57" target="_blank" rel="noreferrer">10.25921/RE9P-PT57</a></li>
                </ul>
              </div>
              <div className="cite-card">
                <h3><Database size={16} /> 数据产品</h3>
                <ul>
                  <li>NOAA NCEI IBTrACS v04r01：<a href="https://www.ncei.noaa.gov/products/international-best-track-archive" target="_blank" rel="noreferrer">产品页</a> · <a href={TRACK_META.downloadUrl} target="_blank" rel="noreferrer">WP points 原始文件</a></li>
                  <li>NOAA PSL NCEP/NCAR Reanalysis 1：<a href="https://psl.noaa.gov/data/gridded/data.ncep.reanalysis.derived.html" target="_blank" rel="noreferrer">派生气压层产品</a></li>
                  <li>NOAA PSL OISST v2 高分辨率：<a href="https://psl.noaa.gov/data/gridded/data.noaa.oisst.v2.html" target="_blank" rel="noreferrer">数据集说明</a></li>
                  <li>Natural Earth 1:50m（底图，Public Domain）：<a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">naturalearthdata.com</a></li>
                </ul>
                <p className="cite-card__note">IBTrACS 与再分析/海温资料的使用请遵循 NOAA 相应条款；底图为 Natural Earth 公有领域数据。本工具为独立分析展示，非 NOAA 官方产品。</p>
              </div>
            </div>
            <div className="repro-card">
              <div>
                <h3><Database size={16} /> 复现与文档</h3>
                <p>数据构建脚本已随应用提供：最佳路径清洗与校验、底图裁剪简化、环境气候态提取与质检。</p>
              </div>
              <div className="repro-links">
                <a href="./docs/data-notes.md" target="_blank" rel="noreferrer">数据与口径说明 <ArrowUpRight size={13} /></a>
                <a href="./docs/env-notes.md" target="_blank" rel="noreferrer">环境气候态说明 <ArrowUpRight size={13} /></a>
                <a href="./docs/basemap-notes.md" target="_blank" rel="noreferrer">底图处理说明 <ArrowUpRight size={13} /></a>
              </div>
            </div>
          </section>
        </main>

        <aside className="method-aside">
          <div className="method-quick">
            <div className="method-quick__head">
              <span>口径速查</span>
              <em>AT A GLANCE</em>
            </div>
            <dl>
              <div>
                <dt>时间标准</dt>
                <dd>UTC（协调世界时）</dd>
              </div>
              <div>
                <dt>风速</dt>
                <dd>USA_WIND · 1 分钟持续风 · kt</dd>
              </div>
              <div>
                <dt>空间域</dt>
                <dd>95°E–180°E · 0°N–55°N</dd>
              </div>
              <div>
                <dt>当前阈值</dt>
                <dd className="is-accent">≥ {threshold} kt / 24 h <small>≈ {fmtMs(threshold)} m/s</small></dd>
              </div>
              <div>
                <dt>事件定义</dt>
                <dd>连续达标窗口合并，取最大增幅窗口</dd>
              </div>
              <div>
                <dt>空间网格</dt>
                <dd>2.5° × 2.5°</dd>
              </div>
              <div>
                <dt>环境背景</dt>
                <dd>1991–2020 月平均气候态</dd>
              </div>
            </dl>
            <div className="method-quick__foot">
              <span className="source-dot" aria-hidden="true" />
              NOAA NCEI · IBTrACS v04r01 · UTC 口径
            </div>
          </div>
          <nav className="method-toc" aria-label="本页目录">
            <span className="method-toc__cap">本页目录</span>
            {NAV_SECTIONS.map((s) => (
              <a key={s.id} href={"#" + s.id} onClick={(e) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                <span>{s.num}</span>
                {s.title}
              </a>
            ))}
          </nav>
        </aside>
      </div>
    </div>
  );
}

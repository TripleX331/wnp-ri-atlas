import { Droplets, Thermometer, Wind } from "lucide-react";
import { ChartCard } from "../ChartCard";
import type { EnvMeans } from "../../lib/env";
import { fmtInt, fmtSigned } from "../../lib/format";

interface EnvItem {
  key: "sst" | "shear" | "rh";
  label: string;
  sub: string;
  unit: string;
  min: number;
  max: number;
  digits: number;
  diffUnit: string;
  icon: typeof Thermometer;
  accent: string;
}

const ITEMS: EnvItem[] = [
  { key: "sst", label: "海表温度", sub: "SST · 0 m", unit: "°C", min: 20, max: 32, digits: 1, diffUnit: "°C", icon: Thermometer, accent: "#e66a4c" },
  { key: "shear", label: "垂直风切变", sub: "200–850 hPa 矢量差", unit: "m/s", min: 0, max: 20, digits: 1, diffUnit: "m/s", icon: Wind, accent: "#d3a445" },
  { key: "rh", label: "中层相对湿度", sub: "600 hPa", unit: "%", min: 20, max: 80, digits: 1, diffUnit: "pp", icon: Droplets, accent: "#3f8f92" },
];

function pct(value: number, min: number, max: number): number {
  return Math.max(2, Math.min(100, ((value - min) / (max - min)) * 100));
}

export function EnvCompare({ ri, nonRi }: { ri: EnvMeans; nonRi: EnvMeans }) {
  const hasRi = ri.n > 0;
  const hasNon = nonRi.n > 0;
  const sstDiff = ri.sst - nonRi.sst;
  const shearDiff = ri.shear - nonRi.shear;
  const rhDiff = ri.rh - nonRi.rh;
  const dir = (v: number) => (v >= 0 ? "偏高" : "偏低");

  return (
    <ChartCard
      index="FIG. 09"
      tag="ENVIRONMENTAL CONTEXT"
      title="RI 与非 RI 窗口的环境背景"
      subtitle="按窗口起点的位置与月份，采样 1991–2020 年月平均气候态，比较三类大尺度环境变量。"
      footer={
        <>
          样本：RI 窗口 {fmtInt(ri.n)} 个、非 RI 窗口 {fmtInt(nonRi.n)} 个。环境值取窗口起点最近 2.5° 格点的月平均气候态（NCEP/NCAR Reanalysis 1 风场与 600 hPa RH；NOAA OISST v2.1 海温）。月气候态<strong>不是事件时刻的瞬时环境</strong>，差异仅作背景对照，不能据此推断因果。
        </>
      }
      className="env-card"
    >
      <div className="env-grid">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const riVal = hasRi ? ri[item.key] : 0;
          const nonVal = hasNon ? nonRi[item.key] : 0;
          const diff = hasRi && hasNon ? riVal - nonVal : 0;
          return (
            <div className="env-item" key={item.key}>
              <div className="env-item__head">
                <span className="env-item__icon" style={{ color: item.accent, background: item.accent + "18" }}>
                  <Icon size={16} />
                </span>
                <div>
                  <h3>{item.label}</h3>
                  <span>{item.sub}</span>
                </div>
                <span className="env-item__unit">{item.unit}</span>
              </div>
              <div className="env-bars">
                <div className="env-bar-row">
                  <div className="env-bar-row__top">
                    <span>
                      <i className="compare-dot compare-dot--ri" />
                      RI 窗口
                    </span>
                    <strong>{hasRi ? riVal.toFixed(item.digits) + " " + item.unit : "—"}</strong>
                  </div>
                  <div className="env-bar">
                    <i style={{ width: (hasRi ? pct(riVal, item.min, item.max) : 0) + "%", background: "#e66a4c" }} />
                  </div>
                </div>
                <div className="env-bar-row">
                  <div className="env-bar-row__top">
                    <span>
                      <i className="compare-dot compare-dot--non" />
                      非 RI 窗口
                    </span>
                    <strong>{hasNon ? nonVal.toFixed(item.digits) + " " + item.unit : "—"}</strong>
                  </div>
                  <div className="env-bar">
                    <i style={{ width: (hasNon ? pct(nonVal, item.min, item.max) : 0) + "%", background: "#347f85" }} />
                  </div>
                </div>
              </div>
              <div className="env-item__diff">
                <span>差值（RI − 非 RI）</span>
                <strong style={{ color: item.accent }}>
                  {hasRi && hasNon ? fmtSigned(diff, item.digits) + " " + item.diffUnit : "—"}
                </strong>
              </div>
            </div>
          );
        })}
      </div>
      {hasRi && hasNon ? (
        <p className="env-insight">
          <strong>读法：</strong>在当前筛选的月平均气候态背景中，RI 窗口的 SST {dir(sstDiff)} {Math.abs(sstDiff).toFixed(1)} °C，200–850 hPa 垂直风切变{dir(shearDiff)} {Math.abs(shearDiff).toFixed(1)} m/s，600 hPa 相对湿度{dir(rhDiff)} {Math.abs(rhDiff).toFixed(1)} 个百分点。
          <span>以上为窗口起点月气候态均值的描述性对照，不代表事件时刻环境，也不构成因果解释。</span>
        </p>
      ) : null}
    </ChartCard>
  );
}

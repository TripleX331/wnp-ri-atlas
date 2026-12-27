import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { ChartCard } from "../ChartCard";
import { FloatingTip } from "../Tooltip";
import { useSize } from "../../hooks/useSize";
import type { RiEvent } from "../../lib/data";
import { INTENSITY_BY_KEY, INTENSITY_LEVELS, type IntensityKey } from "../../lib/theme";
import { fmtInt, fmtPct } from "../../lib/format";

const TOP = 48;
const BOTTOM = 20;
const GAP = 6;
const MIN_NODE_H = 8;
const ORDER: Record<IntensityKey, number> = { TD: 0, TS: 1, STS: 2, TY: 3, STY: 4, SuperTY: 5 };

interface FlowStat {
  count: number;
  deltaSum: number;
}

interface Flow {
  key: string;
  source: IntensityKey;
  target: IntensityKey;
  count: number;
  deltaSum: number;
  avgDelta: number;
  d: string;
  h: number;
}

interface NodeLayout {
  key: IntensityKey;
  side: "left" | "right";
  x: number;
  y: number;
  h: number;
  count: number;
  meanWind: number;
}

export function SankeyChart({ events }: { events: RiEvent[] }) {
  const [wrapRef, size] = useSize<HTMLDivElement>();
  const [tip, setTip] = useState<{ x: number; y: number; kind: "flow" | "node"; key: string } | null>(null);

  const stats = useMemo(() => {
    const left: Record<IntensityKey, number> = { TD: 0, TS: 0, STS: 0, TY: 0, STY: 0, SuperTY: 0 };
    const right: Record<IntensityKey, number> = { TD: 0, TS: 0, STS: 0, TY: 0, STY: 0, SuperTY: 0 };
    const leftWind: Record<IntensityKey, number> = { TD: 0, TS: 0, STS: 0, TY: 0, STY: 0, SuperTY: 0 };
    const rightWind: Record<IntensityKey, number> = { TD: 0, TS: 0, STS: 0, TY: 0, STY: 0, SuperTY: 0 };
    const flows = new Map<string, FlowStat>();
    let initSum = 0;
    let finalSum = 0;
    let reachTyphoon = 0;
    for (const e of events) {
      left[e.initialCat] += 1;
      right[e.finalCat] += 1;
      leftWind[e.initialCat] += e.initialWind;
      rightWind[e.finalCat] += e.finalWind;
      initSum += e.initialWind;
      finalSum += e.finalWind;
      if (e.finalWind >= 64) reachTyphoon += 1;
      const key = e.initialCat + "|" + e.finalCat;
      const rec = flows.get(key);
      if (rec) {
        rec.count += 1;
        rec.deltaSum += e.delta;
      } else {
        flows.set(key, { count: 1, deltaSum: e.delta });
      }
    }
    const leftKeys = INTENSITY_LEVELS.filter((l) => left[l.key] > 0).map((l) => l.key);
    const rightKeys = INTENSITY_LEVELS.filter((l) => right[l.key] > 0).map((l) => l.key);
    const total = events.length;
    return {
      left,
      right,
      leftWind,
      rightWind,
      flows,
      leftKeys,
      rightKeys,
      total,
      avgInit: total ? initSum / total : 0,
      avgFinal: total ? finalSum / total : 0,
      avgDelta: total ? (finalSum - initSum) / total : 0,
      reachTyphoonShare: total ? (reachTyphoon / total) * 100 : 0,
    };
  }, [events]);

  const layout = useMemo(() => {
    const width = size.width;
    const height = size.height || 330;
    if (width < 220 || stats.total === 0) return null;
    const compact = width < 410;
    const pad = compact ? 10 : 14;
    const labelW = compact ? 78 : 94;
    const nodeW = compact ? 9 : 10;
    const leftNodeX = pad + labelW;
    const rightNodeX = width - pad - labelW - nodeW;
    const x0 = leftNodeX + nodeW + 4;
    const x1 = rightNodeX - 4;
    const avail = height - TOP - BOTTOM;
    const maxN = Math.max(stats.leftKeys.length, stats.rightKeys.length);
    const gap = GAP;
    const flowScale0 = Math.max(0.01, (avail - gap * Math.max(0, maxN - 1)) / stats.total);

    const layoutSide = (keys: IntensityKey[], counts: Record<IntensityKey, number>) => {
      let heights = keys.map((k) => Math.max(MIN_NODE_H, counts[k] * flowScale0));
      const gaps = gap * Math.max(0, keys.length - 1);
      const sum = heights.reduce((a, b) => a + b, 0);
      if (sum + gaps > avail && sum > 0) {
        const factor = Math.max(0.15, (avail - gaps) / sum);
        heights = heights.map((h) => h * factor);
      }
      const ys: number[] = [];
      let y = TOP;
      for (let i = 0; i < keys.length; i++) {
        ys.push(y);
        y += heights[i] + gap;
      }
      return { ys, hs: heights };
    };

    const leftLayout = layoutSide(stats.leftKeys, stats.left);
    const rightLayout = layoutSide(stats.rightKeys, stats.right);

    let ribbonScale = flowScale0;
    for (let i = 0; i < stats.leftKeys.length; i++) {
      const k = stats.leftKeys[i];
      ribbonScale = Math.min(ribbonScale, leftLayout.hs[i] / Math.max(1, stats.left[k]));
    }
    for (let i = 0; i < stats.rightKeys.length; i++) {
      const k = stats.rightKeys[i];
      ribbonScale = Math.min(ribbonScale, rightLayout.hs[i] / Math.max(1, stats.right[k]));
    }
    ribbonScale = Math.max(0.01, ribbonScale);

    const leftNodes: NodeLayout[] = stats.leftKeys.map((key, i) => ({
      key,
      side: "left",
      x: leftNodeX,
      y: leftLayout.ys[i],
      h: leftLayout.hs[i],
      count: stats.left[key],
      meanWind: stats.left[key] ? stats.leftWind[key] / stats.left[key] : 0,
    }));
    const rightNodes: NodeLayout[] = stats.rightKeys.map((key, i) => ({
      key,
      side: "right",
      x: rightNodeX,
      y: rightLayout.ys[i],
      h: rightLayout.hs[i],
      count: stats.right[key],
      meanWind: stats.right[key] ? stats.rightWind[key] / stats.right[key] : 0,
    }));

    const leftOffset = new Map<IntensityKey, number>();
    for (const n of leftNodes) {
      const used = n.count * ribbonScale;
      leftOffset.set(n.key, n.y + Math.max(0, (n.h - used) / 2));
    }
    const rightOffset = new Map<IntensityKey, number>();
    for (const n of rightNodes) {
      const used = n.count * ribbonScale;
      rightOffset.set(n.key, n.y + Math.max(0, (n.h - used) / 2));
    }

    const flows: Flow[] = [];
    const leftCursor = new Map<IntensityKey, number>(leftOffset);
    const rightCursor = new Map<IntensityKey, number>(rightOffset);
    const midX = (x0 + x1) / 2;
    for (const source of stats.leftKeys) {
      for (const target of stats.rightKeys) {
        const rec = stats.flows.get(source + "|" + target);
        if (!rec) continue;
        const h = Math.max(0.5, rec.count * ribbonScale);
        const sy = leftCursor.get(source) ?? TOP;
        const ty = rightCursor.get(target) ?? TOP;
        leftCursor.set(source, sy + h);
        rightCursor.set(target, ty + h);
        const d =
          "M " + x0 + " " + sy +
          " C " + midX + " " + sy + ", " + midX + " " + ty + ", " + x1 + " " + ty +
          " L " + x1 + " " + (ty + h) +
          " C " + midX + " " + (ty + h) + ", " + midX + " " + (sy + h) + ", " + x0 + " " + (sy + h) + " Z";
        flows.push({
          key: source + "|" + target,
          source,
          target,
          count: rec.count,
          deltaSum: rec.deltaSum,
          avgDelta: rec.deltaSum / rec.count,
          d,
          h,
        });
      }
    }
    return { compact, pad, labelW, nodeW, leftNodeX, rightNodeX, x0, x1, leftNodes, rightNodes, flows, width, height };
  }, [size.width, size.height, stats]);

  const activeSource = tip?.kind === "flow" ? tip.key.split("|")[0] : tip?.kind === "node" && tip.key.startsWith("left:") ? tip.key.slice(5) : null;
  const activeTarget = tip?.kind === "flow" ? tip.key.split("|")[1] : tip?.kind === "node" && tip.key.startsWith("right:") ? tip.key.slice(6) : null;

  const flowOpacity = (flow: Flow): number => {
    if (!tip) return 0.34;
    if (tip.kind === "flow") return flow.key === tip.key ? 0.86 : 0.1;
    return flow.source === activeSource || flow.target === activeTarget ? 0.74 : 0.08;
  };

  const tipFlow = tip?.kind === "flow" && layout ? layout.flows.find((f) => f.key === tip.key) : null;
  const tipNode = tip?.kind === "node" && layout
    ? (tip.key.startsWith("left:") ? layout.leftNodes.find((n) => n.key === tip.key.slice(5)) : layout.rightNodes.find((n) => n.key === tip.key.slice(6)))
    : null;

  const footer = events.length ? (
    <>
      增强后达到台风及以上等级（≥64 kt）的事件占 <strong>{fmtPct(stats.reachTyphoonShare, 1)}</strong>；平均风速由 {stats.avgInit.toFixed(1)} kt 升至 {stats.avgFinal.toFixed(1)} kt（<strong>+{stats.avgDelta.toFixed(1)} kt</strong>）。流带宽度与事件数成比例。
    </>
  ) : (
    "当前筛选下暂无等级跃迁数据。"
  );

  return (
    <ChartCard
      index="FIG. 06"
      tag="INTENSITY TRANSITION"
      title="增强前后的强度跃迁"
      subtitle="从初始等级流向 24 h 后等级；悬停流带或节点读取事件数与平均增幅。"
      footer={footer}
      className="sankey-card"
    >
      <div className="sankey-topline">
        <div>
          <span>平均初始风速</span>
          <strong>{stats.avgInit.toFixed(1)} <small>kt</small></strong>
        </div>
        <ArrowRight size={16} className="sankey-topline__arrow" aria-hidden="true" />
        <div>
          <span>平均增强后风速</span>
          <strong>{stats.avgFinal.toFixed(1)} <small>kt</small></strong>
        </div>
        <div className="sankey-topline__delta">
          <span>平均 24 h 增幅</span>
          <strong>+{stats.avgDelta.toFixed(1)} <small>kt</small></strong>
        </div>
      </div>
      <div className="sankey-wrap" ref={wrapRef}>
        {layout ? (
          <svg
            className={"sankey-svg" + (layout.compact ? " is-compact" : "")}
            width={layout.width}
            height={layout.height}
            viewBox={"0 0 " + layout.width + " " + layout.height}
            role="img"
            aria-label="RI 事件增强前与增强后强度等级流向图"
          >
            <g className="sankey-heads" aria-hidden="true">
              <text x={(layout.pad + layout.leftNodeX + layout.nodeW) / 2} y={20} textAnchor="middle" className="sankey-head">
                增强前
              </text>
              <text x={(layout.pad + layout.leftNodeX + layout.nodeW) / 2} y={33} textAnchor="middle" className="sankey-head__sub">
                V(t)
              </text>
              <text x={(layout.rightNodeX + layout.width - layout.pad) / 2} y={20} textAnchor="middle" className="sankey-head">
                增强后 · 24 h
              </text>
              <text x={(layout.rightNodeX + layout.width - layout.pad) / 2} y={33} textAnchor="middle" className="sankey-head__sub">
                V(t + 24h)
              </text>
              <line x1={layout.pad} x2={layout.width - layout.pad} y1={40} y2={40} className="sankey-rule" />
            </g>

            <g className="sankey-flows">
              {layout.flows.map((flow) => {
                const active = tip?.kind === "flow" && tip.key === flow.key;
                return (
                  <path
                    key={flow.key}
                    d={flow.d}
                    fill={INTENSITY_BY_KEY[flow.target].color}
                    fillOpacity={flowOpacity(flow)}
                    stroke={active ? "#fff7e8" : "none"}
                    strokeWidth={active ? 1 : 0}
                    style={{ cursor: "pointer" }}
                    onPointerEnter={(e) => setTip({ x: e.clientX, y: e.clientY, kind: "flow", key: flow.key })}
                    onPointerMove={(e) => setTip((t) => (t && t.kind === "flow" && t.key === flow.key ? { x: e.clientX, y: e.clientY, kind: "flow", key: flow.key } : t))}
                    onPointerLeave={() => setTip((t) => (t && t.kind === "flow" && t.key === flow.key ? null : t))}
                  />
                );
              })}
            </g>

            <g className="sankey-nodes">
              {[...layout.leftNodes, ...layout.rightNodes].map((node) => {
                const meta = INTENSITY_BY_KEY[node.key];
                const isLeft = node.side === "left";
                const nodeKey = node.side + ":" + node.key;
                const isActive = tip?.kind === "node" && tip.key === nodeKey;
                const dim = tip && !isActive
                  ? tip.kind === "flow"
                    ? !(node.key === activeSource || node.key === activeTarget)
                    : true
                  : false;
                const textX = isLeft ? layout.leftNodeX - 8 : layout.rightNodeX + layout.nodeW + 8;
                const cy = node.y + node.h / 2;
                const hitX = isLeft ? layout.pad : layout.rightNodeX - 2;
                const hitW = layout.labelW + layout.nodeW + 4;
                const hitH = Math.max(node.h, 16);
                return (
                  <g
                    key={nodeKey}
                    className="sankey-node"
                    opacity={dim ? 0.35 : 1}
                    style={{ cursor: "pointer" }}
                    onPointerEnter={(e) => setTip({ x: e.clientX, y: e.clientY, kind: "node", key: nodeKey })}
                    onPointerMove={(e) => setTip((t) => (t && t.kind === "node" && t.key === nodeKey ? { x: e.clientX, y: e.clientY, kind: "node", key: nodeKey } : t))}
                    onPointerLeave={() => setTip((t) => (t && t.kind === "node" && t.key === nodeKey ? null : t))}
                  >
                    <rect x={hitX} y={cy - hitH / 2} width={hitW} height={hitH} fill="transparent" />
                    <rect x={node.x} y={node.y} width={layout.nodeW} height={Math.max(1.2, node.h)} rx={2} fill={meta.color} />
                    <text x={textX} y={cy + 3.8} textAnchor={isLeft ? "end" : "start"} className="sankey-label">
                      <tspan className="sankey-label__name">{meta.label}</tspan>
                      <tspan className="sankey-count" dx="5">
                        {node.count}
                      </tspan>
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        ) : null}
      </div>

      {tip && tipFlow ? (
        <FloatingTip x={tip.x} y={tip.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>
                {INTENSITY_BY_KEY[tipFlow.source].label} → {INTENSITY_BY_KEY[tipFlow.target].label}
              </strong>
              <span>TRANSITION</span>
            </div>
            <div className="chart-tip__big">
              {tipFlow.count}
              <span>次事件</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>占全部事件</span>
                <strong>{fmtPct((tipFlow.count / stats.total) * 100, 1)}</strong>
              </div>
              <div>
                <span>平均 24 h 增幅</span>
                <strong>+{tipFlow.avgDelta.toFixed(1)} kt</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}

      {tip && tipNode ? (
        <FloatingTip x={tip.x} y={tip.y}>
          <div className="chart-tip">
            <div className="chart-tip__head">
              <strong>{INTENSITY_BY_KEY[tipNode.key].label}</strong>
              <span>{tipNode.side === "left" ? "初始等级" : "24 h 后等级"}</span>
            </div>
            <div className="chart-tip__big">
              {tipNode.count}
              <span>次事件</span>
            </div>
            <div className="chart-tip__rows">
              <div>
                <span>占全部事件</span>
                <strong>{fmtPct((tipNode.count / stats.total) * 100, 1)}</strong>
              </div>
              <div>
                <span>{tipNode.side === "left" ? "该等级平均初始风速" : "该等级平均增强后风速"}</span>
                <strong>{tipNode.meanWind.toFixed(1)} kt</strong>
              </div>
            </div>
          </div>
        </FloatingTip>
      ) : null}
    </ChartCard>
  );
}

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { clamp } from "../lib/format";

interface DualRangeProps {
  min: number;
  max: number;
  from: number;
  to: number;
  onChange: (from: number, to: number) => void;
  ariaLabelFrom?: string;
  ariaLabelTo?: string;
}

export function DualRange({ min, max, from, to, onChange, ariaLabelFrom = "起始年份", ariaLabelTo = "结束年份" }: DualRangeProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<"from" | "to" | null>(null);
  const [active, setActive] = useState<"from" | "to" | null>(null);
  const latest = useRef({ from, to, onChange, min, max });
  latest.current = { from, to, onChange, min, max };

  const valueAt = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return from;
    const rect = el.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    return Math.round(min + ratio * (max - min));
  };

  const apply = (which: "from" | "to", raw: number) => {
    const cur = latest.current;
    if (which === "from") {
      cur.onChange(clamp(raw, cur.min, Math.min(cur.to, cur.max)), cur.to);
    } else {
      cur.onChange(cur.from, clamp(raw, Math.max(cur.from, cur.min), cur.max));
    }
  };

  const beginDrag = (which: "from" | "to") => {
    draggingRef.current = which;
    setActive(which);
    document.body.style.userSelect = "none";
  };

  const endDrag = () => {
    draggingRef.current = null;
    setActive(null);
    document.body.style.userSelect = "";
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      apply(draggingRef.current, valueAt(e.clientX));
    };
    const onUp = () => {
      if (draggingRef.current) endDrag();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const handleTrackDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const v = valueAt(e.clientX);
    let which: "from" | "to";
    if (v <= from) which = "from";
    else if (v >= to) which = "to";
    else which = Math.abs(v - from) <= Math.abs(v - to) ? "from" : "to";
    apply(which, v);
    beginDrag(which);
  };

  const handleThumbDown = (which: "from" | "to") => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    beginDrag(which);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const handleKey = (which: "from" | "to") => (e: KeyboardEvent<HTMLButtonElement>) => {
    const cur = which === "from" ? from : to;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = cur - 1;
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = cur + 1;
        break;
      case "PageDown":
        next = cur - 5;
        break;
      case "PageUp":
        next = cur + 5;
        break;
      case "Home":
        next = min;
        break;
      case "End":
        next = max;
        break;
      default:
        return;
    }
    e.preventDefault();
    apply(which, next);
  };

  const range = max - min;
  const fromPct = ((from - min) / range) * 100;
  const toPct = ((to - min) / range) * 100;
  const style = { "--from": fromPct + "%", "--to": toPct + "%" } as CSSProperties;

  return (
    <div className="dual-range" style={style}>
      <div className="dual-range__track" ref={trackRef} onPointerDown={handleTrackDown}>
        <div className="dual-range__rail" />
        <div className="dual-range__fill" />
        <button
          type="button"
          role="slider"
          aria-label={ariaLabelFrom}
          aria-valuemin={min}
          aria-valuemax={to}
          aria-valuenow={from}
          aria-valuetext={from + " 年"}
          className={"dual-range__thumb dual-range__thumb--from" + (active === "from" ? " is-active" : "")}
          style={{ left: fromPct + "%" }}
          onPointerDown={handleThumbDown("from")}
          onKeyDown={handleKey("from")}
          onFocus={() => setActive("from")}
          onBlur={() => setActive((a) => (a === "from" ? null : a))}
        />
        <button
          type="button"
          role="slider"
          aria-label={ariaLabelTo}
          aria-valuemin={from}
          aria-valuemax={max}
          aria-valuenow={to}
          aria-valuetext={to + " 年"}
          className={"dual-range__thumb dual-range__thumb--to" + (active === "to" ? " is-active" : "")}
          style={{ left: toPct + "%" }}
          onPointerDown={handleThumbDown("to")}
          onKeyDown={handleKey("to")}
          onFocus={() => setActive("to")}
          onBlur={() => setActive((a) => (a === "to" ? null : a))}
        />
      </div>
      <div className="dual-range__scale" aria-hidden="true">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

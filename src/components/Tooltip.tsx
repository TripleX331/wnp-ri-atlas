import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function FloatingTip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x + 16, top: y + 16 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x + 16;
    let top = y + 16;
    if (left + rect.width > vw - 10) left = x - rect.width - 16;
    if (top + rect.height > vh - 10) top = y - rect.height - 16;
    left = Math.max(10, left);
    top = Math.max(10, top);
    setPos((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
  }, [x, y, children]);

  return createPortal(
    <div ref={ref} className="floating-tip" role="tooltip" style={{ left: pos.left, top: pos.top }}>
      {children}
    </div>,
    document.body
  );
}

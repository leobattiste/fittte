"use client";
import clsx from "clsx";
import { useRef, useState } from "react";
import type { Icon } from "./icons";

export interface SwipeAct { label: string; icon: Icon; danger?: boolean; onAct: () => void }
const FAR = 84;
/** A line you can push sideways: right for `start`, left for `end`. Letting go past the mark does it. With a mouse, the same two buttons show on hover. */
export function SwipeRow({ start, end, children }: { start?: SwipeAct; end?: SwipeAct; children: React.ReactNode }) {
  const [x, setX] = useState(0), from = useRef<{ x: number; y: number; on: boolean } | null>(null), moved = useRef(false);
  const act = x > 0 ? start : end, ready = Math.abs(x) >= FAR;
  const stop = () => { const go = ready ? act : null; from.current = null; setX(0); go?.onAct(); };
  return (
    <div className="group relative overflow-hidden">
      {x !== 0 && act && <div aria-hidden className={clsx("absolute inset-0 flex items-center px-6 text-white transition-opacity", x > 0 ? "justify-start" : "justify-end", act.danger ? "bg-danger" : "bg-blue", ready ? "opacity-100" : "opacity-70")}><span className="flex flex-col items-center gap-0.5 text-caption"><act.icon className="h-6 w-6" />{act.label}</span></div>}
      <div style={{ transform: x ? `translateX(${x}px)` : undefined, transition: from.current?.on ? "none" : "transform .25s cubic-bezier(.32,.72,0,1)", touchAction: "pan-y" }} className="bg-card"
        onPointerDown={(e) => { if (e.pointerType === "mouse") return; from.current = { x: e.clientX, y: e.clientY, on: false }; moved.current = false; }}
        onPointerMove={(e) => {
          const f = from.current; if (!f) return; const dx = e.clientX - f.x;
          if (!f.on) { if (Math.abs(e.clientY - f.y) > 10) { from.current = null; return; } if (Math.abs(dx) < 10) return; f.on = true; moved.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
          const limit = (dx > 0 ? start : end) ? 140 : 0; setX(Math.max(-limit, Math.min(limit, dx)));
        }}
        onPointerUp={stop} onPointerCancel={() => { from.current = null; setX(0); }} onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }} onDragStart={(e) => e.preventDefault()}>{children}</div>
      <div className="absolute inset-y-0 right-3 hidden items-center gap-1.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:flex">
        {[start, end].map((a) => a && <button key={a.label} type="button" title={a.label} aria-label={a.label} onClick={a.onAct} className={clsx("pressable grid h-10 w-10 place-items-center rounded-full bg-fill", a.danger && "text-danger")}><a.icon className="h-5 w-5" /></button>)}
      </div>
    </div>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Counts up to `to` (ease-out). The first time `to` is known it starts from `from` (default: no animation);
 * after that it animates from the previous value. Jumps straight there when reduced motion is on.
 */
export function useCountUp(to: number | null, from?: number | null, ms = 600) {
  const [v, setV] = useState(to ?? 0);
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (to === null) return;
    const start = prev.current ?? from ?? to;
    prev.current = to;
    if (start === to || reduced()) { setV(to); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3);
      setV(Math.round(start + (to - start) * e));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, from, ms]);
  return v;
}

/** A checkmark that draws itself in. */
export function CheckDraw({ className = "h-4 w-4", strokeWidth = 2.2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 16 16" className={`check-draw ${className}`} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden>
      <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** One short confetti burst. Renders nothing when reduced motion is on. */
export function Confetti({ run }: { run: boolean }) {
  const [pieces, setPieces] = useState<{ x: number; dx: number; rot: number; c: string; d: number }[]>([]);
  useEffect(() => {
    if (!run || reduced()) return;
    const colors = ["#1F8A4C", "#161616", "#DCDCDC", "#7BC497"];
    setPieces(Array.from({ length: 36 }, () => ({ x: Math.random() * 100, dx: (Math.random() - .5) * 160, rot: (Math.random() - .5) * 720, c: colors[Math.floor(Math.random() * colors.length)], d: Math.random() * 0.25 })));
    const t = setTimeout(() => setPieces([]), 1800);
    return () => clearTimeout(t);
  }, [run]);
  if (!pieces.length) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span key={i} className="absolute top-0 h-2.5 w-1.5 rounded-[2px]"
          style={{ left: `${p.x}%`, background: p.c, animation: `confetti-fall 1.4s ${p.d}s cubic-bezier(.2,.6,.4,1) forwards`, ["--dx" as string]: `${p.dx}px`, ["--rot" as string]: `${p.rot}deg` }} />
      ))}
    </div>
  );
}

/** Image that fades in when loaded. */
export function FadeImg(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => { if (ref.current?.complete) setLoaded(true); }, [props.src]);
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img ref={ref} {...props} data-loaded={loaded} onLoad={(e) => { setLoaded(true); props.onLoad?.(e); }} className={`img-fade ${props.className ?? ""}`} />;
}

/** Pull down at the top of the page to refresh. Touch only. */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown> | void; children: React.ReactNode }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const THRESH = 70;
  return (
    <div
      onTouchStart={(e) => { start.current = window.scrollY <= 0 && !busy ? e.touches[0].clientY : null; }}
      onTouchMove={(e) => { if (start.current === null) return; const d = e.touches[0].clientY - start.current; setPull(d > 0 ? Math.min(110, d * 0.5) : 0); }}
      onTouchEnd={async () => {
        const go = pull >= THRESH; start.current = null;
        if (go) { setBusy(true); setPull(48); try { await onRefresh(); } finally { setBusy(false); setPull(0); } }
        else setPull(0);
      }}>
      <div className="flex justify-center overflow-hidden text-footnote text-charcoal-60" style={{ height: pull, transition: start.current === null ? "height .3s cubic-bezier(.32,.72,0,1)" : "none" }} aria-live="polite">
        <span className="self-end pb-2">{busy ? "Refreshing…" : pull >= THRESH ? "Release to refresh" : pull > 8 ? "Pull to refresh" : ""}</span>
      </div>
      {children}
    </div>
  );
}

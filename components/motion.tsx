"use client";
import { useRef, useState } from "react";

/**
 * Counts up to `to` (ease-out). The first time `to` is known it starts from `from` (default: no animation);
 * after that it animates from the previous value. Jumps straight there when reduced motion is on.
 */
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

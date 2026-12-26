"use client";
import { useRef, useState } from "react";
import { t } from "@/lib/i18n";

/** Pull down at the top of a page to load it again. */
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
      <div className="flex justify-center overflow-hidden text-footnote text-muted" style={{ height: pull, transition: start.current === null ? "height .3s cubic-bezier(.32,.72,0,1)" : "none" }} aria-live="polite">
        <span className="self-end pb-2">{busy ? t("Refreshing…") : pull >= THRESH ? t("Release to refresh") : pull > 8 ? t("Pull to refresh") : ""}</span>
      </div>
      {children}
    </div>
  );
}

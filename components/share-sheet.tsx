"use client";
import { useMemo, useState } from "react";
import { t } from "@/lib/i18n";
import { qrPath, qrSquares } from "@/lib/qr";
import { useApp } from "@/lib/store";
import { Copy, Share } from "./icons";
import { Button, Sheet } from "./ui";

/** A page's QR code and link, to show, copy or send. The code is always dark on white, so every camera reads it. */
export function ShareSheet({ open, onClose, name, url }: { open: boolean; onClose: () => void; name: string; url: string }) {
  const { showToast } = useApp();
  const code = useMemo(() => { const s = qrSquares(url); return { d: qrPath(s), n: s.length }; }, [url]);
  const [canShare] = useState(() => typeof navigator !== "undefined" && Boolean(navigator.share));
  const copy = () => navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(url));
  return (
    <Sheet open={open} onClose={onClose} title={t("Share {name}", { name })} detent="auto">
      <div className="px-4">
        <div className="mx-auto w-full max-w-[280px] rounded-card bg-white p-5"><svg viewBox={`0 0 ${code.n} ${code.n}`} role="img" aria-label={t("QR code for {name}", { name })} shapeRendering="crispEdges" className="block w-full text-[#191919]"><path d={code.d} fill="currentColor" /></svg></div>
        <p className="mt-4 text-center text-subhead text-muted">{t("Scan it with a phone camera to open this page.")}</p>
        <button type="button" onClick={() => void copy()} aria-label={t("Copy link")} className="glass-ctl pressable mt-4 flex h-[50px] w-full items-center gap-3 rounded-full px-4 text-body"><span className="min-w-0 flex-1 truncate text-left">{url.replace(/^https:\/\/(www\.)?/, "")}</span><Copy className="h-5 w-5 shrink-0" /></button>
        {canShare && <Button className="mt-2.5 w-full" onClick={() => void navigator.share({ title: name, url }).catch(() => {})}><Share className="h-5 w-5" />{t("Share link")}</Button>}
      </div>
    </Sheet>
  );
}

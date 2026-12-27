"use client";
import { useEffect, useRef, useState } from "react";
import { BACKDROPS, cutOut, place, type Backdrop, type CutOut } from "@/lib/cut-out";
import { t } from "@/lib/i18n";
import { Button, Segmented, Sheet, Skeleton } from "./ui";

/** A portfolio photo with a plain or blurred background. The original stays; this is kept as another photo. */
export function CutOutSheet({ url, onClose, onKeep }: { url: string; onClose: () => void; onKeep: (f: File) => Promise<void> }) {
  const [made, setMade] = useState<CutOut | null>(null), [on, setOn] = useState<Backdrop>("white"), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null), done = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => { let live = true; cutOut(url).then((c) => { if (live) { if (c) setMade(c); else setError(t("We couldn't find a person in this photo.")); } }).catch(() => { if (live) setError(t("We couldn't change this photo. Try another one.")); }); return () => { live = false; }; }, [url]);
  useEffect(() => { if (!made || !box.current) return; const el = place(made, on); el.className = "mx-auto block max-h-[46dvh] max-w-full rounded-card"; el.setAttribute("role", "img"); el.setAttribute("aria-label", t("Your photo with the new background")); done.current = el; box.current.replaceChildren(el); }, [made, on]);
  const keep = async () => {
    setBusy(true);
    try { const blob = await new Promise<Blob | null>((ok) => done.current!.toBlob(ok, "image/jpeg", 0.92)); if (blob) await onKeep(new File([blob], "photo.jpg", { type: "image/jpeg" })); } finally { setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title={t("Background")} detent="auto">
      <div className="space-y-4 px-4">
        {error ? <p role="alert" className="px-4 text-body">{error}</p> : <div ref={box} className={made ? "" : "hidden"} />}
        {!made && !error && <><Skeleton className="h-[320px] w-full" /><p className="px-4 text-subhead text-muted" role="status">{t("Finding you in the photo…")}</p></>}
        {!error && <Segmented label={t("Background")} value={on} onChange={setOn} options={BACKDROPS.map(([value, label]) => ({ value, label: t(label) }))} />}
        {error ? <Button variant="tinted" className="w-full" onClick={onClose}>{t("Close")}</Button> : <Button className="w-full" disabled={!made || busy} onClick={() => void keep()}>{busy ? t("Saving…") : t("Save as a new photo")}</Button>}
      </div>
    </Sheet>
  );
}

"use client";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { DesignCanvas, usePhoto } from "@/components/design-canvas";
import { Download, Share } from "@/components/icons";
import { Swatches } from "@/components/swatches";
import { Button, Empty, LoadError, Segmented, Skeleton } from "@/components/ui";
import { t } from "@/lib/i18n";
import { WriteForMe } from "@/components/write-for-me";
import { draftPromo, factsOf } from "@/lib/assist";
import { specialtyName } from "@/lib/barbers";
import { useApp } from "@/lib/store";
import { fileOf, LOOKS, pdfOf, picture, tenUp, toolOf, vcard, wordOf, type Design, type Look } from "@/lib/studio";
import { useStudio } from "@/lib/use-studio";

/** One design: how it looks, what it says, and the files to keep. */
export default function Make() {
  const tool = toolOf(String(useParams().kind)), { showToast, me } = useApp(), { site, shop, b, failed, load, change } = useStudio();
  const [at, setAt] = useState(0), [busy, setBusy] = useState(false);
  const kit = site?.kit ?? {}, n = Math.min(Number(kit.photo ?? 0) || 0, Math.max(0, (shop?.photos.length ?? 1) - 1)), look = (kit.look ?? "light") as Look;
  const photo = usePhoto(tool?.photo ? shop?.photos[n] ?? null : null);
  const design = useMemo<Design | null>(() => (tool && site && shop ? { tool, shop, kit: site.kit, look, accent: site.accent, photo } : null), [tool, site, photo, look]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!tool) return <Empty page title={t("This page isn't available")} text={t("Open Studio and pick a design.")} />;
  if (failed) return <LoadError text={t("We couldn't load Studio. Check your connection and try again.")} onRetry={() => void load()} />;
  if (site === null) return <Empty page title={t("Studio is for barbers")} text={t("Start your barber page and everything here fills itself in.")} />;
  if (!design || !shop) return <div className="px-4"><Skeleton className="h-[320px]" /><Skeleton className="mt-4 h-[220px]" /></div>;
  const side = tool.sides[at] ?? tool.sides[0], set = (key: string, v: string) => change({ kit: { ...kit, [key]: v } });
  const name = `${tool.title} ${side.label}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  /** Phones get the share sheet, where the picture can be saved or sent; computers get a download. */
  const give = async (blob: Blob, file: string, send = false) => {
    const f = new File([blob], file, { type: blob.type });
    if (send && navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }).catch(() => {}); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };
  const make = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch { showToast(t("We couldn't make the file. Try again.")); } finally { setBusy(false); } };
  const png = (send: boolean) => make(async () => give(await fileOf(picture(side, design), "image/png"), `${name}.png`, send));
  const pdf = () => make(async () => give(await pdfOf(tool.sides.map((s) => ({ el: picture(s, design), dpi: tool.dpi! }))), `${tool.kind}.pdf`));
  const sheet = () => make(async () => give(await pdfOf(tool.sides.map((s) => ({ el: tenUp(picture(s, design)), dpi: 300 }))), `${tool.kind}-10-per-page.pdf`));
  return (
    <div className="px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-8">
      <h1 className="sr-only">{t(tool.title)}</h1>
      <div className="lg:sticky lg:top-[92px]">
        <div className="card grid place-items-center p-5"><DesignCanvas side={side} design={design} label={t(tool.title)} tall={side.w > side.h ? undefined : "min(56dvh, 560px)"} className={`block h-auto shadow-[0_4px_24px_rgba(0,0,0,.2)] ${side.w > side.h ? "w-full max-w-[560px] rounded-[10px]" : "rounded-[6px]"}`} /></div>
        {tool.sides.length > 1 && <div className="mt-3"><Segmented label={t("Side")} value={side.key} onChange={(k) => setAt(tool.sides.findIndex((s) => s.key === k))} options={tool.sides.map((s) => ({ value: s.key, label: t(s.label) }))} /></div>}
      </div>
      <div className="space-y-5 pt-5 lg:pt-0">
        <div><p className="px-4 pb-2 text-subhead text-muted">{t("Look")}</p><Segmented label={t("Look")} value={look} onChange={(v) => set("look", v)} options={LOOKS.map(([value, label]) => ({ value, label: t(label) }))} /></div>
        <div><p className="px-4 pb-2 text-subhead text-muted">{t("Color")}</p><Swatches value={site!.accent} onPick={(accent) => change({ accent })} /></div>
        {tool.photo && shop.photos.length > 1 && <div><p className="px-4 pb-2 text-subhead text-muted">{t("Photo")}</p><div className="thumbs -mx-4">{shop.photos.slice(0, 20).map((u, i) => <button key={u} type="button" aria-label={t("Photo {n}", { n: i + 1 })} aria-pressed={i === n} onClick={() => set("photo", String(i))} className={`h-[96px] w-[64px] overflow-hidden rounded-[14px] bg-fill ${i === n ? "ring-2 ring-inset ring-ink" : ""}`}><img src={u} alt="" loading="lazy" className={`h-full w-full object-cover ${i === n ? "scale-[.9] rounded-[10px]" : ""}`} /></button>)}</div></div>}
        {tool.fields.map((f) => <div key={f.key}><label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t(f.label)}</span>{f.area ? <textarea rows={3} maxLength={f.max} className="field-area" value={wordOf(f, kit, shop)} onChange={(e) => set(f.key, e.target.value)} /> : <input maxLength={f.max} className="field" value={wordOf(f, kit, shop)} onChange={(e) => set(f.key, e.target.value)} />}</label>{f.area && b && <WriteForMe title={t(f.label)} max={f.max} draft={(w, n) => draftPromo(factsOf(b, me, specialtyName), w, n)} onUse={(v) => set(f.key, v)} />}</div>)}
        <div className="grid gap-2.5">
          <Button disabled={busy} onClick={() => void png(true)}><Share className="h-5 w-5" />{busy ? t("One moment…") : t("Save or share picture")}</Button>
          {tool.kind === "contact" && <Button variant="tinted" disabled={busy} onClick={() => void make(() => give(new Blob([vcard(shop, { ...kit, tag: wordOf(tool.fields[0], kit, shop) })], { type: "text/vcard" }), "contact.vcf", true))}><Download className="h-5 w-5" />{t("Contact file")}</Button>}
          {tool.dpi && <Button variant="tinted" disabled={busy} onClick={() => void pdf()}><Download className="h-5 w-5" />{t("PDF for a print shop")}</Button>}
          {tool.sheet && <Button variant="tinted" disabled={busy} onClick={() => void sheet()}><Download className="h-5 w-5" />{t("PDF to print at home, 10 a page")}</Button>}
        </div>
        <p className="px-4 text-footnote text-muted">{t("Filled in from your page. Change your page and the designs follow.")}</p>
      </div>
    </div>
  );
}

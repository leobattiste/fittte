"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Star } from "@/components/icons";
import { saveMark, whereText, type Barber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { count, t } from "@/lib/i18n";
import { profileHref } from "@/lib/links";
import { useApp } from "@/lib/store";
import { Thumbs } from "./gallery";

/** Stars and how many reviews; nothing until there's a first one. */
export function Rating({ b, className }: { b: Pick<Barber, "rating" | "reviews">; className?: string }) {
  if (!b.reviews) return null;
  return <span className={clsx("inline-flex items-center gap-1", className)}><Star filled className="h-4 w-4" aria-label={t("Rating")} />{Number(b.rating).toFixed(1)} <span className="text-muted">({b.reviews})</span></span>;
}

/** Five stars to pick from or to show. */
export function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <div className="flex" role={onChange ? "radiogroup" : "img"} aria-label={onChange ? t("Rating") : t("{n} out of 5 stars", { n: value })}>
      {[1, 2, 3, 4, 5].map((n) => onChange
        ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={count(n, "{n} star", "{n} stars")} onClick={() => onChange(n)} className="grid h-12 w-12 place-items-center"><Star filled={n <= value} className={clsx("h-8 w-8", n <= value ? "text-ink" : "text-faint")} /></button>
        : <Star key={n} filled={n <= value} className={clsx("h-4 w-4", n <= value ? "text-ink" : "text-faint")} />)}
    </div>
  );
}

/** Save or unsave a barber. Shows the change right away and puts it back if it fails. */
export function useSaved(barber: string, saved: boolean): [boolean, () => Promise<void>] {
  const { requireAccount, showToast } = useApp();
  const [on, setOn] = useState(saved);
  return [on, async () => {
    if (!requireAccount()) return;
    setOn(!on);
    try { await saveMark(barber, !on); showToast(on ? t("Removed from saved") : t("Saved")); } catch (x) { setOn(on); showToast((x as Error).message); }
  }];
}

/** One barber in a list: name, starting price and place, then their photos in small squares. A line on top, no card. */
export function BarberRow({ b }: { b: Barber }) {
  const photos = b.gallery?.length ? b.gallery : b.coverUrl ? [b.coverUrl] : [];
  return (
    <article className="min-w-0 border-t border-line py-4">
      <Link href={profileHref(b)} className="block px-4 transition-opacity active:opacity-60">
        <div className="flex items-baseline justify-between gap-3"><h3 className="truncate text-title3">{b.name}</h3>{b.fromCents != null && <span className="shrink-0 text-body tabular-nums">{t("From {price}", { price: dollars(b.fromCents) })}</span>}</div>
        <p className="mt-0.5 truncate text-subhead text-muted">{whereText(b)}{b.miles != null ? ` · ${t("{n} mi", { n: b.miles })}` : ""}</p>
      </Link>
      {photos.length > 0 && <Thumbs photos={photos} alt={t("A cut by {name}", { name: b.name })} href={profileHref(b)} className="mt-3" />}
    </article>
  );
}

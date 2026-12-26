"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Bookmark, Star } from "@/components/hi";
import { saveMark, whereText, type Barber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { count, t, whenText } from "@/lib/i18n";
import { profileHref } from "@/lib/links";
import { useApp } from "@/lib/store";
import { Gallery } from "./gallery";
import { Avatar } from "./ui";

export function Rating({ b, className }: { b: Pick<Barber, "rating" | "reviews">; className?: string }) {
  if (!b.reviews) return <span className={clsx("text-muted", className)}>{t("New")}</span>;
  return <span className={clsx("inline-flex items-center gap-1", className)}><Star className="star-on h-4 w-4" aria-label={t("Rating")} />{Number(b.rating).toFixed(1)} <span className="text-muted">({b.reviews})</span></span>;
}

/** Five stars to pick from or to show. */
export function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <div className="flex" role={onChange ? "radiogroup" : "img"} aria-label={onChange ? t("Rating") : t("{n} out of 5 stars", { n: value })}>
      {[1, 2, 3, 4, 5].map((n) => onChange
        ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={count(n, "{n} star", "{n} stars")} onClick={() => onChange(n)} className="grid h-12 w-12 place-items-center"><Star className={clsx("h-8 w-8", n <= value ? "star-on text-ink" : "text-faint")} /></button>
        : <Star key={n} className={clsx("h-4 w-4", n <= value ? "star-on text-ink" : "text-faint")} />)}
    </div>
  );
}

/** Save or unsave a barber. Shows the change right away and puts it back if it fails. */
export function SaveButton({ barber, saved, className }: { barber: string; saved: boolean; className?: string }) {
  const { requireAccount, showToast } = useApp();
  const [on, setOn] = useState(saved);
  return (
    <button type="button" aria-pressed={on} aria-label={on ? t("Remove from saved") : t("Save")} className={clsx("pressable grid h-11 w-11 place-items-center rounded-full", className)}
      onClick={async (e) => { e.preventDefault(); if (!requireAccount()) return; setOn(!on); try { await saveMark(barber, !on); } catch (x) { setOn(on); showToast((x as Error).message); } }}>
      <Bookmark className={clsx("h-6 w-6", on && "save-on animate-pop")} />
    </button>
  );
}

/** The barber's photos to swipe through, then who, how good, where, when and how much. */
export function BarberCard({ b, className }: { b: Barber; className?: string }) {
  const photos = b.gallery?.length ? b.gallery : b.coverUrl ? [b.coverUrl] : [];
  return (
    <article className={clsx("card relative overflow-hidden", className)}>
      <Gallery photos={photos} alt={t("A cut by {name}", { name: b.name })} href={profileHref(b)} className="aspect-[5/4] w-full" />
      <Link href={profileHref(b)} className="block p-4 transition-colors active:bg-ink/5">
        <div className="flex items-center gap-3">
          <Avatar person={b} size={48} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-title3">{b.name}</h3>
            <p className="mt-0.5 truncate text-subhead text-muted"><Rating b={b} className="align-bottom text-ink" /> · {whereText(b)}{b.miles != null ? ` · ${t("{n} mi", { n: b.miles })}` : ""}</p>
          </div>
        </div>
        <div className="mt-3 flex items-baseline justify-between gap-3 text-body">
          <span className={clsx("min-w-0 truncate", !b.next && "text-muted")}>{b.next ? whenText(b.next, b.timezone, undefined, true) : t("Fully booked")}</span>
          {b.fromCents != null && <span className="shrink-0 tabular-nums">{t("From {price}", { price: dollars(b.fromCents) })}</span>}
        </div>
      </Link>
      <SaveButton barber={b.id} saved={b.saved} className="glass-clear absolute right-3 top-3" />
    </article>
  );
}

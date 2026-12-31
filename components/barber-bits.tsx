"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Star } from "@/components/icons";
import { addressText, openText, saveMark, type Barber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { count, t } from "@/lib/i18n";
import { profileHref } from "@/lib/links";
import { useApp } from "@/lib/store";
import { Thumbs } from "./gallery";
import { MemberMenu } from "./report-sheet";
import { far } from "@/lib/units";
import { Avatar } from "./ui";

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

/** One barber in a list: photo, name and address, with ··· in the corner; three cuts side by side; then if they're open, how good and how much. */
export function BarberRow({ b }: { b: Barber }) {
  const photos = b.gallery?.length ? b.gallery : b.coverUrl ? [b.coverUrl] : [], hours = openText(b);
  const { me, blocked } = useApp(), [saved, toggleSaved] = useSaved(b.id, b.saved);
  if (blocked.includes(b.id)) return null;
  const mine = b.id === me?.id;
  return (
    <article className="card relative min-w-0 overflow-hidden py-4">
      {/* The dots themselves end 16px from the top and right, like everything else in the card; only the space to tap is bigger. */}
      {!mine && <MemberMenu person={b} saved={saved} onSave={() => void toggleSaved()} className="absolute right-0 top-0 z-10 h-11 w-11 transition-opacity active:opacity-60" dots="absolute right-3 top-1.5 h-6 w-6" />}
      <Link href={profileHref(b)} className="flex items-center gap-3 px-4 transition-opacity active:opacity-60">
        <Avatar person={b} size={48} />
        <span className="min-w-0 flex-1"><h3 className={clsx("truncate text-[18px] font-semibold leading-[23px] tracking-[-0.02em]", !mine && "pr-7")}>{b.name}</h3>
          <span className="mt-0.5 block truncate text-subhead text-muted">{addressText(b)}{b.miles != null ? ` · ${far(b.miles)}` : ""}</span></span>
      </Link>
      <Thumbs photos={photos} alt={t("A cut by {name}", { name: b.name })} href={profileHref(b)} className="mt-3" />
      <Link href={profileHref(b)} tabIndex={-1} className="mt-3 flex items-center gap-4 px-4 text-subhead">
        <span className={clsx("min-w-0 flex-1 truncate", !hours?.open && "text-muted")}>{hours?.text}</span>
        <Rating b={b} className="shrink-0" />
        {b.fromCents != null && <span className="shrink-0 tabular-nums">{t("From {price}", { price: dollars(b.fromCents) })}</span>}
      </Link>
    </article>
  );
}

/** The same barber without the cuts, small enough to sit on the map. */
export function BarberMini({ b }: { b: Barber }) {
  const hours = openText(b);
  return (
    <Link href={profileHref(b)} className="card flex min-w-0 items-center gap-3 p-3 transition-opacity active:opacity-60">
      <Avatar person={b} size={56} />
      <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><span className="truncate text-headline">{b.name}</span>{b.fromCents != null && <span className="shrink-0 text-subhead tabular-nums">{t("From {price}", { price: dollars(b.fromCents) })}</span>}</span>
        <span className="block truncate text-subhead text-muted">{addressText(b)}{b.miles != null ? ` · ${far(b.miles)}` : ""}</span>
        <span className="flex items-center justify-between gap-3 text-subhead"><span className={clsx("min-w-0 truncate", !hours?.open && "text-muted")}>{hours?.text}</span><Rating b={b} className="shrink-0" /></span></span>
    </Link>
  );
}

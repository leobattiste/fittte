"use client";
import clsx from "clsx";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { CaretLeft, CaretRight } from "@/components/icons";
import { t } from "@/lib/i18n";
import { PHOTO_HEIGHT, PHOTO_PREVIEW_LIMIT, photoFan } from "@/lib/photo-fan";

/** How many photos the top of a barber's page shows. */
const SHORT = 6;
/** A barber's photos to swipe through, with a look at the next one. On a desktop, arrows too. Tapping one calls `onOpen`. With `onAll`, it shows the first six and the last of them, blurred, opens all of them. */
export function Gallery({ photos: every, alt, onOpen, onAll, photoClass, start = 0 }: { photos: string[]; alt: string; onAll?: () => void; onOpen?: (i: number) => void; /** The shape of each photo. */ photoClass: string; /** The photo to open on. */ start?: number }) {
  const more = Boolean(onAll) && every.length >= SHORT, photos = more ? every.slice(0, SHORT) : every;
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(start);
  // One photo and the space after it.
  const step = () => { const [a, b] = Array.from(strip.current?.children ?? []) as HTMLElement[]; return b ? b.offsetLeft - a.offsetLeft : 0; };
  useLayoutEffect(() => { if (start && strip.current) strip.current.scrollLeft = start * step(); }, [start]);
  const go = (i: number) => strip.current?.scrollTo({ left: i * step(), behavior: "smooth" });
  const arrow = "glass pressable absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full lg:grid";
  const shape = clsx("image-frame block overflow-hidden rounded-card bg-fill", photoClass);
  return (
    <div className="relative">
      <div ref={strip} className="gallery" role="group" aria-label={t("Photos")} onScroll={(e) => { const w = step(), el = e.currentTarget; if (w) setAt(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 ? photos.length - 1 : Math.round(el.scrollLeft / w)); }}>
        {photos.map((url, i) => {
          const img = <img src={url} alt={`${alt}, ${t("{n} of {all}", { n: i + 1, all: photos.length })}`} loading={Math.abs(i - start) > 1 ? "lazy" : undefined} draggable={false} className="h-full w-full object-cover" />;
          if (more && i === SHORT - 1) return <button key={url + i} type="button" onClick={onAll} className={clsx(shape, "relative")}><img src={url} alt="" loading="lazy" draggable={false} className="h-full w-full scale-125 object-cover blur-[14px]" /><span className="absolute inset-0 grid place-items-center bg-black/30 px-4 text-headline text-white">{t("View all photos")}</span></button>;
          return onOpen ? <button key={url + i} type="button" onClick={() => onOpen(i)} className={shape}>{img}</button> : <div key={url + i} className={shape}>{img}</div>;
        })}
      </div>
      {at > 0 && <button type="button" aria-label={t("Previous photo")} onClick={() => go(at - 1)} className={clsx(arrow, "left-7")}><CaretLeft className="h-6 w-6" /></button>}
      {at < photos.length - 1 && <button type="button" aria-label={t("Next photo")} onClick={() => go(at + 1)} className={clsx(arrow, "right-7")}><CaretRight className="h-6 w-6" /></button>}
    </div>
  );
}

/** A fan of up to four previews, aligned with the card's inner padding. */
export function Thumbs({ photos, alt, href, className }: { photos: string[]; alt: string; href: string; className?: string }) {
  const preview = photos.slice(0, PHOTO_PREVIEW_LIMIT);
  const fan = photoFan(preview.length);
  return (
    <div className={clsx("relative mx-4", className)} style={{ aspectRatio: 1 / fan.height }} role="group" aria-label={t("Photos")}>
      {preview.map((url, i) => {
        const tile = fan.photos[i];
        return (
          <Link key={url + i} href={href} tabIndex={-1} className="image-frame absolute block overflow-hidden rounded-[16px] bg-fill active:opacity-90"
            style={{ left: `${tile.left * 100}%`, top: `${tile.top / fan.height * 100}%`, width: `${tile.width * 100}%`, height: `${PHOTO_HEIGHT / fan.height * 100}%`, transform: `rotate(${tile.rotation}deg)` }}>
            <img src={url} alt={`${alt}, ${t("{n} of {all}", { n: i + 1, all: preview.length })}`} loading="lazy" draggable={false} className="h-full w-full object-cover" />
          </Link>
        );
      })}
    </div>
  );
}

/** Every photo in its own shape: one under the other on phones, three across on a desktop. */
export function PhotoWall({ photos, alt, onOpen }: { photos: { url: string; caption: string }[]; alt: string; onOpen: (i: number) => void }) {
  return <div className="photo-wall" role="group" aria-label={t("Photos")}>{photos.map((p, i) => <button key={p.url + i} type="button" onClick={() => onOpen(i)}><img src={p.url} alt={`${p.caption || alt}, ${t("{n} of {all}", { n: i + 1, all: photos.length })}`} loading={i > 2 ? "lazy" : undefined} draggable={false} /></button>)}</div>;
}

"use client";
import clsx from "clsx";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/hi";
import { t } from "@/lib/i18n";

/** Photos to swipe through, one at a time, with dots. On a desktop, arrows too. Tapping one opens `href` or calls `onOpen`. */
export function Gallery({ photos, alt, href, onOpen, className, counter, start = 0 }: { photos: string[]; alt: string; href?: string; onOpen?: (i: number) => void; className?: string; /** "2 of 8" instead of dots. */ counter?: boolean; /** The photo to open on. */ start?: number }) {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(start);
  useLayoutEffect(() => { if (start && strip.current) strip.current.scrollLeft = start * strip.current.clientWidth; }, [start]);
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: "smooth" });
  const arrow = "glass pressable absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full lg:grid";
  if (!photos.length) return <div className={clsx("bg-fill", className)} />;
  return (
    <div className={clsx("relative overflow-hidden bg-fill", className)}>
      <div ref={strip} className="gallery h-full" role="group" aria-label={t("Photos")} onScroll={(e) => { const w = e.currentTarget.clientWidth; if (w) setAt(Math.round(e.currentTarget.scrollLeft / w)); }}>
        {photos.map((url, i) => {
          // Only the photo in view and its neighbors load.
          const img = Math.abs(i - at) < 2 ? <img src={url} alt={`${alt}, ${t("{n} of {all}", { n: i + 1, all: photos.length })}`} loading={i ? "lazy" : undefined} draggable={false} className="h-full w-full object-cover" /> : null;
          return href ? <Link key={url + i} href={href} tabIndex={-1} className="block h-full">{img}</Link>
            : onOpen ? <button key={url + i} type="button" onClick={() => onOpen(i)} className="block h-full">{img}</button> : <div key={url + i} className="h-full">{img}</div>;
        })}
      </div>
      {photos.length > 1 && <>
        {counter ? <span aria-hidden className="glass-clear pointer-events-none absolute bottom-3 right-3 rounded-full px-3 py-1 text-footnote tabular-nums">{t("{n} of {all}", { n: at + 1, all: photos.length })}</span>
          : <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5">{photos.map((u, i) => <span key={u + i} className={clsx("h-1.5 rounded-full bg-white shadow-[0_0_3px_rgba(0,0,0,.4)] transition-all", i === at ? "w-4" : "w-1.5 opacity-60")} />)}</span>}
        {at > 0 && <button type="button" aria-label={t("Previous photo")} onClick={() => go(at - 1)} className={clsx(arrow, "left-3")}><ChevronLeft className="h-6 w-6" /></button>}
        {at < photos.length - 1 && <button type="button" aria-label={t("Next photo")} onClick={() => go(at + 1)} className={clsx(arrow, "right-3")}><ChevronRight className="h-6 w-6" /></button>}
      </>}
    </div>
  );
}

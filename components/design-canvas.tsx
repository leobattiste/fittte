"use client";
import { useEffect, useRef, useState } from "react";
import { draw, type Design, type Side } from "@/lib/studio";

/** Photos already loaded, so changing a word doesn't fetch them again. */
const loaded = new Map<string, Promise<HTMLImageElement>>();
export const photoOf = (url: string) => {
  let p = loaded.get(url);
  if (!p) { p = new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => { loaded.delete(url); no(new Error("photo")); }; i.src = `${url}${url.includes("?") ? "&" : "?"}studio=1`; }); loaded.set(url, p); }
  return p;
};
/** The photo a design uses, once it's here. */
export function usePhoto(url: string | null) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => { let on = true; if (!url) setImg(null); else photoOf(url).then((i) => { if (on) setImg(i); }).catch(() => { if (on) setImg(null); }); return () => { on = false; }; }, [url]);
  return img;
}
/** A design on the screen: the same drawing as the file, at the size it's shown. */
export function DesignCanvas({ side, design, label, className, tall }: { side: Side; design: Design; label: string; className?: string; /** The tallest it may be, as CSS. Its width follows, so it never stretches. */ tall?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const k = Math.min(1, (el.clientWidth * Math.min(3, window.devicePixelRatio || 1)) / side.w); if (!k) return;
    el.width = Math.round(side.w * k); el.height = Math.round(side.h * k);
    const c = el.getContext("2d")!; c.setTransform(k, 0, 0, k, 0, 0); draw(c, side, design);
  }, [side, design]);
  return <canvas ref={ref} role="img" aria-label={label} className={className} style={{ aspectRatio: `${side.w} / ${side.h}`, ...(tall ? { width: `min(100%, calc(${tall} * ${side.w / side.h}))` } : {}) }} />;
}

"use client";
import "leaflet/dist/leaflet.css";
import clsx from "clsx";
import L from "leaflet";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowsIn, ArrowsOut, Crosshair } from "@/components/icons";
import type { Barber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { t } from "@/lib/i18n";

type Spot = { lat: number; lng: number };
/** Barbers on OpenStreetMap. Each pin shows the starting price; `children` is the chosen barber's small card, over the bottom of the map. It can fill the screen, and find where you are. */
export default function BarberMap({ list, chosen, onChoose, me, onLocate, busy, children }: { list: Barber[]; chosen: string | null; onChoose: (id: string | null) => void; me: Spot | null; onLocate: () => Promise<Spot | null>; busy: boolean; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), pins = useRef<L.LayerGroup | null>(null), here = useRef<L.LayerGroup | null>(null), choose = useRef(onChoose);
  choose.current = onChoose;
  const [full, setFull] = useState(false);
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, scrollWheelZoom: false }).setView([28.54, -81.38], 10);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(m);
    m.attributionControl.setPrefix(false);
    m.on("click", () => choose.current(null));
    map.current = m; pins.current = L.layerGroup().addTo(m); here.current = L.layerGroup().addTo(m);
    return () => { m.remove(); map.current = null; };
  }, []);
  const spots = list.filter((b) => b.lat != null && b.lng != null), key = spots.map((b) => b.id).join();
  useEffect(() => {
    if (map.current && spots.length) map.current.fitBounds(L.latLngBounds(spots.map((b) => [b.lat!, b.lng!])), { padding: [48, 48], maxZoom: 13 });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    pins.current?.clearLayers();
    for (const b of spots) {
      const el = document.createElement("span"); el.className = `map-pin${b.id === chosen ? " map-pin-on" : ""}`; el.textContent = b.fromCents != null ? dollars(b.fromCents) : b.name.split(" ")[0];
      L.marker([b.lat!, b.lng!], { icon: L.divIcon({ html: el, className: "", iconSize: [0, 0] }), alt: b.name, title: b.name, keyboard: true }).on("click", () => choose.current(b.id)).addTo(pins.current!);
    }
  }, [key, chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    here.current?.clearLayers();
    if (me) L.marker([me.lat, me.lng], { icon: L.divIcon({ className: "map-me", iconSize: [18, 18] }), alt: t("You are here"), interactive: false }).addTo(here.current!);
  }, [me]);
  useEffect(() => {
    map.current?.invalidateSize();
    if (full) map.current?.scrollWheelZoom.enable(); else map.current?.scrollWheelZoom.disable();
    if (!full) return;
    const out = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.body.style.overflow = "hidden"; window.addEventListener("keydown", out);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", out); };
  }, [full]);
  const button = "glass pressable grid h-11 w-11 place-items-center rounded-full";
  return (
    <div className={full ? "fixed inset-0 z-[60] bg-paper" : "relative isolate h-[min(560px,64dvh)] min-h-[380px] lg:h-[620px]"}>
      <div ref={box} className={clsx("map-box h-full w-full", full && "!rounded-none")} role="region" aria-label={t("Map of barbers")} />
      <div className={clsx("absolute right-3 z-10 grid gap-2", full ? "top-[calc(var(--safe-top)+12px)]" : "top-3")}>
        <button type="button" aria-label={full ? t("Close full screen") : t("Full screen")} aria-pressed={full} onClick={() => setFull(!full)} className={button}>{full ? <ArrowsIn className="h-6 w-6" /> : <ArrowsOut className="h-6 w-6" />}</button>
        <button type="button" aria-label={t("Use my location")} disabled={busy} onClick={() => void onLocate().then((p) => { if (p) map.current?.setView([p.lat, p.lng], 12); })} className={clsx(button, busy && "animate-pulse")}><Crosshair filled={Boolean(me)} className="h-6 w-6" /></button>
      </div>
      {children && <div className={clsx("absolute inset-x-3 z-10 mx-auto max-w-[460px]", full ? "bottom-[calc(var(--safe-bottom)+28px)]" : "bottom-7")}>{children}</div>}
    </div>
  );
}

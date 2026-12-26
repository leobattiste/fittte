"use client";
import "leaflet/dist/leaflet.css";
import clsx from "clsx";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { BarberMini } from "@/components/barber-bits";
import { CaretLeft, Crosshair, Sliders } from "@/components/icons";
import type { Barber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { t } from "@/lib/i18n";

type Spot = { lat: number; lng: number };
/**
 * Barbers on OpenStreetMap, over the whole screen. Back, filters and "where am I" float on top, and every barber has a
 * small card at the bottom: swiping to a card shows its pin, tapping a pin brings its card.
 */
export default function BarberMap({ list, me, onLocate, busy, onBack, onFilters, filters }: { list: Barber[]; me: Spot | null; onLocate: () => Promise<Spot | null>; busy: boolean; onBack: () => void; onFilters: () => void; /** How many filters are on. */ filters: number }) {
  const box = useRef<HTMLDivElement>(null), cards = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), here = useRef<L.LayerGroup | null>(null);
  const pins = useRef(new Map<string, { marker: L.Marker; el: HTMLElement; at: L.LatLngTuple }>()), chosen = useRef<string | null>(null), back = useRef(onBack);
  back.current = onBack;
  // Kept outside React: a new pin is only a change of color, and swiping has to stay smooth.
  const choose = (id: string) => {
    if (chosen.current) { pins.current.get(chosen.current)?.el.classList.remove("map-pin-on"); pins.current.get(chosen.current)?.marker.setZIndexOffset(0); }
    chosen.current = id;
    const p = pins.current.get(id); if (!p) return;
    p.el.classList.add("map-pin-on"); p.marker.setZIndexOffset(1000);
  };
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false }).setView([28.54, -81.38], 10);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(m);
    m.attributionControl.setPrefix(false);
    map.current = m; here.current = L.layerGroup().addTo(m);
    const out = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) back.current(); };
    const before = document.body.style.overflow; document.body.style.overflow = "hidden"; window.addEventListener("keydown", out);
    return () => { m.remove(); map.current = null; document.body.style.overflow = before; window.removeEventListener("keydown", out); };
  }, []);
  const spots = list.filter((b) => b.lat != null && b.lng != null), key = spots.map((b) => b.id).join();
  useEffect(() => {
    const m = map.current, all = pins.current; if (!m) return;
    all.forEach((p) => p.marker.remove()); all.clear(); chosen.current = null;
    cards.current?.scrollTo({ left: 0 });
    for (const b of spots) {
      const el = document.createElement("span"); el.className = "map-pin"; el.textContent = b.fromCents != null ? dollars(b.fromCents) : b.name.split(" ")[0];
      const marker = L.marker([b.lat!, b.lng!], { icon: L.divIcon({ html: el, className: "", iconSize: [0, 0] }), alt: b.name, title: b.name, keyboard: true }).addTo(m);
      marker.on("click", () => { choose(b.id); document.getElementById(`map-${b.id}`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" }); });
      all.set(b.id, { marker, el, at: [b.lat!, b.lng!] });
    }
    if (!spots.length) return;
    m.fitBounds(L.latLngBounds(spots.map((b) => [b.lat!, b.lng!])), { paddingTopLeft: [48, 96], paddingBottomRight: [48, 190], maxZoom: 13 });
    choose(spots[0].id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    here.current?.clearLayers();
    if (me) L.marker([me.lat, me.lng], { icon: L.divIcon({ className: "map-me", iconSize: [18, 18] }), alt: t("You are here"), interactive: false }).addTo(here.current!);
  }, [me]);
  // The card resting at the left edge is the chosen one.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settle = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = cards.current; if (!el) return;
      const kids = Array.from(el.children) as HTMLElement[], end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      // At the end several cards can be in view on a wide screen; keep one that was tapped there.
      if (end && kids.some((k) => k.id === `map-${chosen.current}` && k.offsetLeft - el.scrollLeft < el.clientWidth)) return;
      const near = end ? kids[kids.length - 1] : kids.reduce((a, b) => (Math.abs(b.offsetLeft - el.scrollLeft - 16) < Math.abs(a.offsetLeft - el.scrollLeft - 16) ? b : a));
      const id = near?.id.slice(4); if (!id || id === chosen.current) return;
      choose(id); const at = pins.current.get(id)?.at; if (at && !map.current?.getBounds().pad(-0.2).contains(at)) map.current?.panTo(at);
    }, 120);
  };
  const button = "glass pressable pointer-events-auto grid h-[50px] w-[50px] place-items-center rounded-full";
  return (
    <div className="fixed inset-0 z-50 bg-paper" role="dialog" aria-modal="true" aria-label={t("Map of barbers")}>
      <div ref={box} className="map-box h-full w-full" />
      <div className="pointer-events-none absolute inset-x-4 top-[calc(var(--safe-top)+12px)] z-10 flex items-start justify-between">
        <button type="button" aria-label={t("Back")} onClick={onBack} className={button}><CaretLeft className="h-6 w-6" /></button>
        <div className="grid gap-2">
          <button type="button" aria-label={filters ? t("Filters, {n} on", { n: filters }) : t("Filters")} onClick={onFilters} className={clsx(button, "relative")}><Sliders className="h-6 w-6" />{filters > 0 && <span aria-hidden className="absolute right-0 top-0 h-3 w-3 rounded-full bg-blue" />}</button>
          <button type="button" aria-label={t("Use my location")} disabled={busy} onClick={() => void onLocate().then((p) => { if (p) map.current?.setView([p.lat, p.lng], 12); })} className={clsx(button, busy && "animate-pulse")}><Crosshair filled={Boolean(me)} className="h-6 w-6" /></button>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-[calc(var(--safe-bottom)+16px)] z-10">
        {spots.length ? <div ref={cards} className="map-cards" onScroll={settle}>{spots.map((b) => <div key={b.id} id={`map-${b.id}`}><BarberMini b={b} /></div>)}</div>
          : <p className="glass mx-4 rounded-[24px] px-4 py-3 text-body" role="status">{t("No barbers match")}. {t("Try another city or change your filters.")}</p>}
      </div>
    </div>
  );
}

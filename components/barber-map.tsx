"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import type { Barber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { t } from "@/lib/i18n";

/** Shops on OpenStreetMap. Each pin shows the starting price; choosing one shows that barber's card below the map. */
export default function BarberMap({ list, chosen, onChoose }: { list: Barber[]; chosen: string | null; onChoose: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), pins = useRef<L.LayerGroup | null>(null), choose = useRef(onChoose);
  choose.current = onChoose;
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false, scrollWheelZoom: false }).setView([28.54, -81.38], 10);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(m);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    map.current = m; pins.current = L.layerGroup().addTo(m);
    return () => { m.remove(); map.current = null; };
  }, []);
  const spots = list.filter((b) => b.lat != null && b.lng != null), key = spots.map((b) => b.id).join();
  useEffect(() => {
    if (map.current && spots.length) map.current.fitBounds(L.latLngBounds(spots.map((b) => [b.lat!, b.lng!])), { padding: [48, 48], maxZoom: 13 });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    pins.current?.clearLayers();
    for (const b of spots) {
      const el = document.createElement("span"); el.className = `map-pin${b.id === chosen ? " map-pin-on" : ""}`; el.textContent = b.fromCents != null ? dollars(b.fromCents) : "HB";
      L.marker([b.lat!, b.lng!], { icon: L.divIcon({ html: el, className: "", iconSize: [0, 0] }), alt: b.name, title: b.name, keyboard: true }).on("click", () => choose.current(b.id)).addTo(pins.current!);
    }
  }, [key, chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={box} className="map-box h-[420px] w-full lg:h-[560px]" role="region" aria-label={t("Map of barbers")} />;
}

"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { MapPin } from "@/components/icons";
import { t } from "@/lib/i18n";
import { type Place } from "@/lib/geo";

async function lookup(params: string): Promise<Place[]> {
  const r = await fetch(`/api/geo?${params}`);
  const d = (await r.json().catch(() => ({}))) as { places?: Place[]; error?: string };
  if (!r.ok) throw new Error(t(d.error ?? "Location lookup isn't available right now."));
  return d.places ?? [];
}

/** Asks the browser for the current position, then turns it into a city. */
export function useMyLocation() {
  const [busy, setBusy] = useState(false);
  const locate = (): Promise<Place> => new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) { reject(new Error(t("Your browser can't share your location. Type a city instead."))); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const { latitude: lat, longitude: lng } = pos.coords;
        const [p] = await lookup(`lat=${lat}&lng=${lng}`).catch(() => [] as Place[]);
        resolve(p ? { ...p, label: [p.city, p.state].filter(Boolean).join(", ") || p.label, lat, lng } : { label: t("your location"), city: null, state: null, lat, lng });
      } finally { setBusy(false); }
    }, (err) => {
      setBusy(false);
      reject(new Error(err.code === err.PERMISSION_DENIED ? t("Location is off for this site. Allow it in your browser settings, or type a city.") : t("Couldn't get your location. Type a city instead.")));
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });
  return { locate, busy };
}

/** Text field with place suggestions and a "Use my location" button. */
export function LocationInput({ value, onPick, onClear, placeholder = t("City"), label = t("City"), onError, address }: {
  /** Street addresses as well as cities. */ address?: boolean; value: string; onPick: (p: Place) => void; onClear?: () => void; placeholder?: string; label?: string; onError?: (msg: string) => void;
}) {
  const [text, setText] = useState(value);
  const [items, setItems] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const { locate, busy } = useMyLocation();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { setText(value); }, [value]);

  const search = (q: string) => {
    clearTimeout(timer.current);
    if (q.trim().length < 3) { setItems([]); return; }
    timer.current = setTimeout(async () => {
      try { setItems(await lookup(`q=${encodeURIComponent(q)}${address ? "&kind=address" : ""}`)); setOpen(true); setActive(-1); }
      catch (e) { onError?.((e as Error).message); }
    }, 350);
  };
  const pick = (p: Place) => { setText(p.label); setItems([]); setOpen(false); onPick(p); };

  return (
    <div className="relative">
      <div className="flex gap-2">
        <input value={text} aria-label={label} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={open && items.length > 0} aria-controls="place-list"
          onChange={(e) => { setText(e.target.value); search(e.target.value); if (!e.target.value) onClear?.(); }}
          onFocus={() => items.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!open || !items.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length); }
            else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
            else if (e.key === "Escape") setOpen(false);
          }}
          className="field flex-1" />
        {!address && <button type="button" disabled={busy} aria-label={t("Use my location")} title={t("Use my location")}
          onClick={() => locate().then(pick).catch((e) => onError?.((e as Error).message))}
          className="pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full bg-chip disabled:opacity-60">
          <MapPin className={clsx("h-5 w-5", busy && "animate-pulse")} />
        </button>}
      </div>
      {open && items.length > 0 && (
        <ul id="place-list" role="listbox" className="glass absolute inset-x-0 top-[56px] z-50 overflow-hidden rounded-[26px] p-1.5">
          {items.map((p, i) => (
            <li key={`${p.lat},${p.lng},${i}`} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}
                className={clsx("block w-full rounded-[20px] px-3.5 py-3 text-left text-body", i === active && "bg-chip")}>{p.label}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

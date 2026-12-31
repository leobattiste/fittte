"use client";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarberRow } from "@/components/barber-bits";
import { MapIcon, Search, Sliders, X } from "@/components/icons";
import { mayLocate, useMyLocation } from "@/components/location";
import { Button, Dropdown, Empty, Group, LoadError, Row, Sheet, Skeleton, Switch } from "@/components/ui";
import { browseBarbers, CATEGORIES, categoryName, filterCount, findBarbers, LANGUAGES, NO_FILTERS, servicesIn, type Barber, type Category, type Filters } from "@/lib/barbers";
import { readSearch, understoodText } from "@/lib/assist";
import { count, t } from "@/lib/i18n";
import { useApp } from "@/lib/store";

const BarberMap = dynamic(() => import("@/components/barber-map"), { ssr: false, loading: () => <div className="fixed inset-0 z-50 bg-paper" /> });
const PRICES = [2000, 3000, 4000, 6000];

export default function Page() { return <Suspense><Barbers /></Suspense>; }

/** Search, one button for every filter, a way to sort, the list, and the map over it. */
function Barbers() {
  const { ready, showToast } = useApp();
  const params = useSearchParams(), router = useRouter();
  const [f, setF] = useState<Filters>({ ...NO_FILTERS, q: params.get("q") ?? "", category: (CATEGORIES.some(([k]) => k === params.get("c")) ? params.get("c") : "") as Category | "" });
  const [near, setNear] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [list, setList] = useState<Barber[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState(false);
  // The map is over the list, with its own address, so the browser's Back closes it and the list is where it was.
  const map = params.get("view") === "map", opened = useRef(false);
  const openMap = () => { opened.current = true; window.history.pushState(null, "", "/barbers?view=map"); };
  const closeMap = () => { if (opened.current) { opened.current = false; window.history.back(); } else window.history.replaceState(null, "", "/barbers"); };
  const { locate, busy } = useMyLocation();
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));

  const turns = useRef(0);
  const load = useCallback(async () => {
    const turn = ++turns.current; // the list without distances can arrive after the one with them
    setFailed(false);
    try { const got = await browseBarbers(near); if (turn === turns.current) setList(got); } catch { if (turn === turns.current) setFailed(true); }
  }, [near]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);
  /** Finds where they are; `sort` also puts the closest first. */
  const find = useCallback(async (sort: boolean) => {
    try { const p = await locate(); setNear(p); if (sort) setF((x) => ({ ...x, sort: "near" })); return p; }
    catch (e) { showToast((e as Error).message); return null; }
  }, [locate, showToast]);
  const nearMe = useCallback(() => void find(true), [find]);
  const anywhere = () => setF((x) => ({ ...x, sort: "recommended" }));
  // Distances for everyone who allows it. Quiet when it doesn't work out: they didn't ask for it.
  useEffect(() => { if (params.get("near") !== "1") void mayLocate().then((ok) => (ok ? locate(true).then(setNear) : undefined)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (params.get("near") === "1") { router.replace("/barbers"); nearMe(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => (list ? findBarbers(list, f) : null), [list, f]);
  // What the search was read as, shown under the box. "near me" asks for the location once.
  const read = useMemo(() => readSearch(f.q), [f.q]), said = understoodText(read, categoryName), asked = useRef(false);
  useEffect(() => { if (!read.near || near || asked.current) return; const wait = setTimeout(() => { asked.current = true; void find(false); }, 900); return () => clearTimeout(wait); }, [read.near, near, find]);
  const close = Boolean(near) && f.sort === "near", n = filterCount(f) + Number(close);
  const clear = () => setF({ ...NO_FILTERS, q: f.q });
  const sorts: [Filters["sort"], string][] = [["recommended", t("Recommended")], ["near", t("Distance")], ["price", t("Price")], ["rating", t("Rated")]];

  return (
    <>
      <div className="px-4">
        <h1 className="sr-only">{t("Barbers")}</h1>
        <div className="flex gap-2">
          <label className="field-box flex h-[50px] min-w-0 flex-1 items-center gap-2.5 rounded-full glass-ctl px-4">
            <Search className="h-6 w-6 shrink-0 text-muted" />
            <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={t("Try “fade under $30”")} aria-label={t("Search by name, city, service, price or day")} className="min-w-0 flex-1 bg-transparent text-body outline-none [&::-webkit-search-cancel-button]:hidden" />
            {f.q && <button type="button" aria-label={t("Clear")} onClick={() => set({ q: "" })} className="-mr-2 grid h-11 w-9 place-items-center"><X className="h-5 w-5 text-muted" /></button>}
          </label>
          <button type="button" onClick={() => setSheet(true)} aria-label={n ? t("Filters, {n} on", { n }) : t("Filters")} className={`pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full ${n ? "bg-ink text-paper" : "glass-ctl"}`}><Sliders className="h-6 w-6" /></button>
        </div>
        <div className="flex items-center justify-between gap-3 pb-4 pt-4">
          <Dropdown label={t("Sort by")} value={f.sort} disabled={busy} shown={busy ? t("Finding you…") : undefined} options={sorts} onPick={(sort) => { if (sort === "near" && !near) nearMe(); else set({ sort }); }} />
          <button type="button" onClick={openMap} className="glass-ctl pressable inline-flex h-[46px] shrink-0 items-center gap-2 rounded-full px-4 text-body"><MapIcon className="h-5 w-5" />{t("Map")}</button>
        </div>
        {said.length > 0 && <p className="-mt-1 px-4 pb-3 text-subhead text-muted">{said.join(" · ")}</p>}
        <p className="sr-only" role="status">{shown ? count(shown.length, "{n} barber", "{n} barbers") : ""}</p>
      </div>

      {failed ? <LoadError text={t("We couldn't load barbers. Check your connection and try again.")} onRetry={() => void load()} />
        : !shown ? <div className="grid gap-3 px-4 md:grid-cols-2 md:gap-5 xl:grid-cols-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[290px] rounded-card" />)}</div>
        : !shown.length ? <Empty title={t("No barbers match")} text={t("Try another city or change your filters.")} action={(n > 0 || Boolean(f.q.trim())) && <Button variant="tinted" onClick={() => setF(NO_FILTERS)}>{t("Clear filters")}</Button>} />
        : <div className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2 md:gap-5 xl:grid-cols-3">{shown.map((b) => <BarberRow key={b.id} b={b} />)}</div>}

      {map && shown && <BarberMap list={shown} me={near} onLocate={() => find(false)} busy={busy} onBack={closeMap} onFilters={() => setSheet(true)} filters={n} />}

      <Sheet open={sheet} onClose={() => setSheet(false)} title={t("Filters")} detent="auto">
        <Group className="!pt-1">
          <Row label={t("Near me")} sub={busy ? t("Finding you…") : close ? near?.label : undefined} right={<Switch label={t("Near me")} checked={close} onChange={(on) => { if (!on) anywhere(); else if (near) set({ sort: "near" }); else nearMe(); }} />} />
          <Row label={t("Open today")} right={<Switch label={t("Open today")} checked={f.today} onChange={(today) => set({ today })} />} />
        </Group>
        <Choices title={t("Service")} value={f.category} onPick={(c) => set({ category: (c === f.category ? "" : c) as Category | "", offer: "" })} options={CATEGORIES.map(([k]) => [k, categoryName(k)])} />
        {f.category && <Choices title={categoryName(f.category)} value={f.offer} onPick={(offer) => set({ offer: offer === f.offer ? "" : offer })} options={servicesIn(f.category).map((s) => [s, t(s)])} />}
        <Choices title={t("Starting price")} value={String(f.maxCents ?? "")} onPick={(v) => set({ maxCents: Number(v) === f.maxCents ? null : Number(v) })} options={PRICES.map((p) => [String(p), t("Up to {price}", { price: `$${p / 100}` })])} />
        <Choices title={t("Speaks")} value={f.language} onPick={(v) => set({ language: v === f.language ? "" : v })} options={LANGUAGES.map((l) => [l, t(l)])} />
        <div className="footer-fade sticky -bottom-5 flex gap-2 px-4 pb-4 pt-7"><Button variant="tinted" className="flex-1" onClick={clear}>{t("Clear")}</Button><Button className="flex-1" onClick={() => setSheet(false)}>{shown ? count(shown.length, "Show {n} barber", "Show {n} barbers") : t("Done")}</Button></div>
      </Sheet>
    </>
  );
}

function Choices({ title, value, options, onPick }: { title: string; value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return <section className="px-4 pt-7"><h3 className="px-4 pb-2 text-subhead text-muted">{title}</h3><div className="flex flex-wrap gap-2">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)} className={v === value ? "pick-on" : "pick"}>{l}</button>)}</div></section>;
}

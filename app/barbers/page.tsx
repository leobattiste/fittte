"use client";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BarberCard } from "@/components/barber-bits";
import { MapPin, Search, SlidersHorizontal, X } from "@/components/hi";
import { useMyLocation } from "@/components/location";
import { Button, Empty, LoadError, Segmented, Sheet, Skeleton, Switch, Row, Group } from "@/components/ui";
import { browseBarbers, CATEGORIES, categoryName, filterCount, findBarbers, LANGUAGES, NO_FILTERS, type Barber, type Category, type Filters } from "@/lib/barbers";
import { count, t } from "@/lib/i18n";
import { barberCta, barberHref } from "@/lib/links";
import { useApp } from "@/lib/store";
import { linkButton } from "@/components/ui";
import Link from "next/link";

const BarberMap = dynamic(() => import("@/components/barber-map"), { ssr: false, loading: () => <Skeleton className="h-[420px] lg:h-[560px]" /> });
const PRICES = [2000, 3000, 4000, 6000];

export default function Page() { return <Suspense><Barbers /></Suspense>; }

function Barbers() {
  const { ready, showToast, me } = useApp();
  const params = useSearchParams(), router = useRouter();
  const [f, setF] = useState<Filters>({ ...NO_FILTERS, q: params.get("q") ?? "", category: (CATEGORIES.some(([k]) => k === params.get("c")) ? params.get("c") : "") as Category | "" });
  const [near, setNear] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [list, setList] = useState<Barber[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const [chosen, setChosen] = useState<string | null>(null);
  const { locate, busy } = useMyLocation();
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));

  const load = useCallback(async () => {
    setFailed(false);
    try { setList(await browseBarbers(near)); } catch { setFailed(true); }
  }, [near]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);
  const nearMe = useCallback(() => {
    locate().then((p) => { setNear(p); setF((x) => ({ ...x, sort: "near" })); }).catch((e) => showToast((e as Error).message));
  }, [locate, showToast]);
  useEffect(() => { if (params.get("near") === "1") { router.replace("/barbers"); nearMe(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => (list ? findBarbers(list, f) : null), [list, f]);
  const n = filterCount(f), pinned = shown?.find((b) => b.id === chosen);

  return (
    <>
      <div className="px-4">
        <h1 className="text-largetitle font-bold">{t("Barbers")}</h1>
        <div className="mt-3 flex gap-2">
          <label className="field-box flex h-[50px] min-w-0 flex-1 items-center gap-2.5 rounded-full bg-chip px-4">
            <Search className="h-6 w-6 shrink-0 text-muted" />
            <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={t("City, name or shop")} aria-label={t("City, name or shop")} className="min-w-0 flex-1 bg-transparent text-body outline-none [&::-webkit-search-cancel-button]:hidden" />
            {f.q && <button type="button" aria-label={t("Clear")} onClick={() => set({ q: "" })} className="-mr-2 grid h-11 w-9 place-items-center"><X className="h-5 w-5 text-muted" /></button>}
          </label>
          <button type="button" onClick={() => (near ? (setNear(null), set({ sort: "soon" })) : nearMe())} disabled={busy} aria-pressed={Boolean(near)} aria-label={t("Near me")} className={`pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full ${near ? "bg-ink text-paper" : "bg-chip"}`}><MapPin className={`h-6 w-6 ${busy ? "animate-pulse" : ""}`} /></button>
          <button type="button" onClick={() => setSheet(true)} aria-label={n ? t("Filters, {n} on", { n }) : t("Filters")} className={`pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full ${n ? "bg-ink text-paper" : "bg-chip"}`}><SlidersHorizontal className="h-6 w-6" /></button>
        </div>
        <div className="mt-3">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            <button type="button" aria-pressed={f.today} onClick={() => set({ today: !f.today })} className={f.today ? "pick-on shrink-0" : "pick shrink-0"}>{t("Open today")}</button>
            {CATEGORIES.slice(0, 7).map(([k]) => <button key={k} type="button" aria-pressed={f.category === k} onClick={() => set({ category: f.category === k ? "" : k })} className={f.category === k ? "pick-on shrink-0" : "pick shrink-0"}>{categoryName(k)}</button>)}
          </div>
        </div>
      </div>

      {shown && shown.length > 0 && <div className="flex items-center justify-between gap-3 px-4 pt-4"><p className="min-w-0 truncate pl-4 text-subhead text-muted" role="status">{count(shown.length, "{n} barber", "{n} barbers")}{near ? ` · ${t("near {place}", { place: near.label })}` : ""}</p>
        <div className="w-[150px] shrink-0"><Segmented label={t("View")} value={view} onChange={setView} options={[{ value: "list", label: t("List") }, { value: "map", label: t("Map") }]} /></div></div>}
      {failed ? <LoadError text={t("We couldn't load barbers. Check your connection and try again.")} onRetry={() => void load()} />
        : !shown ? <div className="grid gap-4 px-4 pt-5 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[340px]" />)}</div>
        : !shown.length ? (list!.length
          ? <Empty title={t("No barbers match")} text={t("Try another city or fewer filters.")} action={<Button variant="tinted" onClick={() => setF(NO_FILTERS)}>{t("Clear filters")}</Button>} />
          : <Empty title={t("The first barbers are joining now")} text={t("We're starting in Orlando. Are you a licensed barber? Your page can be one of the first.")} action={<Link href={barberHref(me)} className={linkButton.filled}>{barberCta(me)}</Link>} />)
        : view === "map" ? <div className="px-4 pt-5 lg:grid lg:grid-cols-[1fr_380px] lg:gap-5"><BarberMap list={shown} chosen={chosen} onChoose={setChosen} /><div className="pt-4 lg:pt-0">{pinned ? <BarberCard key={pinned.id} b={pinned} /> : <p className="text-subhead text-muted">{t("Choose a price on the map to see the barber.")}</p>}</div></div>
        : <>          <div className="grid gap-4 px-4 pt-3 md:grid-cols-2 xl:grid-cols-3">{shown.map((b) => <BarberCard key={b.id} b={b} />)}</div></>}

      <Sheet open={sheet} onClose={() => setSheet(false)} title={t("Filters")} detent="auto">
        <Group className="!pt-1"><Row label={t("Open today")} right={<Switch label={t("Open today")} checked={f.today} onChange={(today) => set({ today })} />} /></Group>
        <Choices title={t("Sort by")} value={f.sort} onPick={(sort) => { if (sort === "near" && !near) nearMe(); set({ sort: sort as Filters["sort"] }); }} options={[["soon", t("Soonest")], ["near", t("Nearest")], ["price", t("Lowest price")], ["rating", t("Best rated")]]} />
        <Choices title={t("Service")} value={f.category} onPick={(c) => set({ category: (c === f.category ? "" : c) as Category | "" })} options={CATEGORIES.map(([k]) => [k, categoryName(k)])} />
        <Choices title={t("Starting price")} value={String(f.maxCents ?? "")} onPick={(v) => set({ maxCents: Number(v) === f.maxCents ? null : Number(v) })} options={PRICES.map((p) => [String(p), t("Up to {price}", { price: `$${p / 100}` })])} />
        <Choices title={t("Speaks")} value={f.language} onPick={(v) => set({ language: v === f.language ? "" : v })} options={LANGUAGES.map((l) => [l, t(l)])} />
        <div className="flex gap-2 px-4 pt-7"><Button variant="tinted" className="flex-1" onClick={() => setF({ ...NO_FILTERS, q: f.q })}>{t("Clear")}</Button><Button className="flex-1" onClick={() => setSheet(false)}>{shown ? count(shown.length, "Show {n} barber", "Show {n} barbers") : t("Done")}</Button></div>
      </Sheet>
    </>
  );
}

function Choices({ title, value, options, onPick }: { title: string; value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return <section className="px-4 pt-7"><h3 className="px-4 pb-2 text-subhead text-muted">{title}</h3><div className="flex flex-wrap gap-2">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)} className={v === value ? "pick-on" : "pick"}>{l}</button>)}</div></section>;
}

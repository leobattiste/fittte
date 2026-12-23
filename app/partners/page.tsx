"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { Avatar, Button, LoadError, Sheet } from "@/components/ui";
import { Search, SlidersHorizontal, ArrowUpDown, ChevronDown, Check, X } from "@/components/hi";
import { LocationInput } from "@/components/location";
import type { Place } from "@/lib/geo";
import { ACTIVITY_CATEGORIES, ENVIRONMENTS, EXPERIENCE, GENDERS, GOALS, INTENSITY, TIMES, categoryOf, type Environment, type Experience, type Gender, type Goal, type Intensity, type TimeOfDay } from "@/lib/companions-catalog";
import { DAYS, DAY_LABEL, browseCompanions, categoriesOf, dollarsPerHour, fromRate, type Companion, type Day } from "@/lib/companions";
import { profileHref } from "@/lib/links";

const SORTS = [["relevance", "Relevance"], ["rating", "Highest rated"], ["nearest", "Nearest"], ["price", "Lowest price"], ["new", "Recently joined"]] as const;
type Sort = (typeof SORTS)[number][0];
interface Filters {
  place: Place | null; miles: number; category: string; subs: string[]; weekly: boolean; when: "" | "today" | "tomorrow" | Day;
  time: TimeOfDay | ""; experience: Experience | ""; goal: Goal | ""; intensity: Intensity | ""; environment: Environment | ""; gender: Gender | "";
  minRate: number; maxRate: number; language: string; rating: number;
}
const NONE: Filters = { place: null, miles: 25, category: "", subs: [], weekly: false, when: "", time: "", experience: "", goal: "", intensity: "", environment: "", gender: "", minRate: 0, maxRate: 0, language: "", rating: 0 };
const RATE_STEPS = [10, 15, 20, 25, 30, 40, 50, 75, 100];
const pairs = <T extends string>(l: { value: T; label: string }[]) => l.map((x) => [x.value, x.label] as [string, string]);
/** Whether any available day overlaps the time-of-day window. */
const freeAt = (c: Companion, t: TimeOfDay) => {
  const w = TIMES.find((x) => x.value === t)!;
  return c.availability.days.some((d) => { const h = c.availability.hours[d]; if (!h) return true; const from = Number(h.from.slice(0, 2)), to = Number(h.to.slice(0, 2)) + (h.to.slice(3) === "00" ? 0 : 1); return from < w.to && to > w.from; });
};
const dayOf = (offset: number) => DAYS[(new Date(Date.now() + offset * 864e5).getDay() + 6) % 7];
const norm = (x: string) => x.toLowerCase().trim();

/** How well a partner matches the search words: name first, then activities, then bio. */
function scoreOf(c: Companion, words: string[]): number {
  if (!words.length) return 0;
  const fields: [string, number][] = [
    [`${c.person.name} ${c.person.username}`, 6], [c.activities.join(" "), 5],
    [c.activities.map((a) => ACTIVITY_CATEGORIES.find((x) => x.activities.includes(a))?.name ?? "").join(" "), 4],
    [c.person.bio, 2],
  ];
  let score = 0;
  for (const w of words) for (const [text, weight] of fields) {
    const t = norm(text);
    if (new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(t)) score += weight * 2; else if (t.includes(w)) score += weight;
  }
  return score;
}

export default function Page() { return <Suspense><Partners /></Suspense>; }

function Partners() {
  const { me, showToast } = useApp();
  const params = useSearchParams();
  const [all, setAll] = useState<Companion[] | null>(null);
  const [q, setQ] = useState("");
  const start = { ...NONE, category: params.get("c") ?? "" };
  const [f, setF] = useState<Filters>(start);
  const [draft, setDraft] = useState<Filters>(start);
  const [sortChoice, setSort] = useState<Sort>("relevance");
  const searching = q.trim().length > 0;
  // Relevance only means something while searching; otherwise it falls back to Highest rated.
  const sort: Sort = !searching && sortChoice === "relevance" ? "rating" : sortChoice;
  const sorts = SORTS.filter(([v]) => searching || v !== "relevance");
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const near = f.place ? { lat: f.place.lat, lng: f.place.lng } : null;
  const nearKey = near ? `${near.lat},${near.lng}` : "";
  useEffect(() => {
    let live = true;
    setAll(null); setFailed(false);
    browseCompanions(near).then((l) => { if (live) setAll(l); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [nearKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  const category = params.get("c") ?? "";
  useEffect(() => { setF((x) => (x.category === category || !category ? x : { ...x, category, subs: [] })); }, [category]);

  // Languages only list what live companions speak.
  const languages = useMemo(() => [...new Set((all ?? []).flatMap((c) => c.person.languages.map((l) => l.trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [all]);

  const results = useMemo(() => {
    if (!all) return null;
    const words = norm(q).split(/\s+/).filter(Boolean);
    const want = f.when === "today" ? dayOf(0) : f.when === "tomorrow" ? dayOf(1) : f.when || null;
    const cat = categoryOf(f.category);
    const list = all.filter((c) => {
      if (f.subs.length ? !f.subs.some((x) => c.activities.includes(x)) : cat && !c.activities.some((a) => cat.activities.includes(a))) return false;
      if (c.rates.in_person == null) return false;
      if (f.weekly && !c.recurring) return false;
      if (f.time && !freeAt(c, f.time)) return false;
      if (f.experience && c.experience !== f.experience) return false;
      if (f.goal && !c.goals.includes(f.goal)) return false;
      if (f.intensity && c.intensity !== f.intensity) return false;
      if (f.environment && !c.environments.includes(f.environment)) return false;
      if (f.gender && c.gender !== f.gender) return false;
      if (f.minRate && fromRate(c.rates) < f.minRate * 100) return false;
      if (f.maxRate && fromRate(c.rates) > f.maxRate * 100) return false;
      // Sessions are in person, so a partner must travel far enough to meet you.
      if (f.place && !(c.distanceMiles != null && c.distanceMiles <= f.miles + c.radiusMiles)) return false;
      if (want && c.availability.days.length && !c.availability.days.includes(want)) return false;
      if (f.language && !c.person.languages.some((l) => norm(l) === norm(f.language))) return false;
      if (f.rating && (c.rating ?? 0) < f.rating) return false;
      if (words.length && scoreOf(c, words) === 0) return false;
      return true;
    }).map((c) => ({ c, score: scoreOf(c, words) }));
    const dist = (c: Companion) => c.distanceMiles ?? (me.city && norm(c.city ?? "") === norm(me.city) ? 0 : 1000);
    const by: Record<Sort, (a: { c: Companion; score: number }, b: { c: Companion; score: number }) => number> = {
      relevance: (a, b) => b.score - a.score || (b.c.rating ?? 0) - (a.c.rating ?? 0),
      rating: (a, b) => (b.c.rating ?? 0) - (a.c.rating ?? 0) || b.c.reviews - a.c.reviews,
      nearest: (a, b) => dist(a.c) - dist(b.c),
      price: (a, b) => fromRate(a.c.rates) - fromRate(b.c.rates),
      new: (a, b) => b.c.joined.localeCompare(a.c.joined),
    };
    return list.sort(by[sort]).map((x) => x.c);
  }, [all, q, f, sort, me.city]);

  const active = (Object.keys(NONE) as (keyof Filters)[]).filter((k) => k !== "miles" && k !== "subs" && f[k] !== NONE[k]).length;
  const catLabel = f.subs.length === 1 ? f.subs[0] : f.subs.length > 1 ? `${categoryOf(f.category)?.name ?? ""} · ${f.subs.length}` : f.category ? categoryOf(f.category)?.name ?? "" : "";
  const iconBtn = "pressable relative grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full border border-line";

  return (
    <div className="min-w-0 overflow-x-clip pb-10">
      <div className="px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">Partners</h1></div>
      <p className="px-4 text-body text-charcoal-60">Find a fitness partner for lifting, running, yoga, sports and more.</p>

      <div className="mt-4 flex gap-2 px-4">
        <label className="flex h-[46px] min-w-0 flex-1 items-center gap-2 rounded-full border border-line px-4">
          <Search className="h-5 w-5 shrink-0 text-charcoal-60" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search partners or workouts" aria-label="Search partners"
            className="min-w-0 flex-1 bg-transparent text-body placeholder:text-charcoal/40 focus:outline-none" />
        </label>
        <button type="button" onClick={() => { setDraft(f); setOpen(true); }} aria-label={`Filters${active ? `, ${active} on` : ""}`} className={iconBtn}>
          <SlidersHorizontal className="h-5 w-5" />
          {active > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-forest px-1 text-[12px] text-cream">{active}</span>}
        </button>
        {/* Sort: the icon is the button; the browser's own dropdown opens on tap. */}
        <label className={iconBtn}>
          <ArrowUpDown className="pointer-events-none h-5 w-5" />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by" className="absolute inset-0 cursor-pointer appearance-none opacity-0">
            {sorts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      {catLabel && (
        <div className="mt-3 px-4">
          <button type="button" onClick={() => setF((x) => ({ ...x, category: "", subs: [] }))} className="pressable inline-flex h-[40px] max-w-full items-center gap-1.5 rounded-full border border-line pl-4 pr-3 text-body" aria-label={`Clear ${catLabel}`}>
            <span className="truncate">{catLabel}</span><X className="h-4 w-4 shrink-0 text-charcoal-60" />
          </button>
        </div>
      )}

      {failed ? <LoadError text="We couldn't load partners. Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} /> : results === null ? (
        <div className="mt-6 grid gap-2.5 px-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-[114px] animate-pulse rounded-[20px] bg-cream-200" />)}</div>
      ) : results.length === 0 ? (
        <div className="mt-8 px-4">
          <h2 className="text-title3 font-semibold">{all?.length ? "No matches" : "No partners yet"}</h2>
          <p className="mt-1 max-w-[520px] text-body text-charcoal-60">{all?.length ? "Try a different search or fewer filters." : "Partners are setting up their profiles. Check back soon."}</p>
          {all?.length ? <Button variant="tinted" className="mt-4 w-fit" onClick={() => { setQ(""); setF(NONE); }}>Clear search and filters</Button> : null}
        </div>
      ) : (
        <>
          {searching ? <p className="mt-5 px-4 text-subhead text-charcoal-60">{results.length} {results.length === 1 ? "partner" : "partners"}{f.place ? ` within ${f.miles} mi of ${f.place.label.split(",").slice(0, 2).join(",")}` : ""} · {SORTS.find(([v]) => v === sort)![1]}</p> : <div className="mt-5" />}
          <div className="mt-2 grid gap-2.5 px-4 md:grid-cols-2 xl:grid-cols-3">{results.map((c) => <PartnerCard key={c.userId} c={c} />)}</div>
        </>
      )}


      <Sheet open={open} onClose={() => setOpen(false)} title="Filters" detent="large">
        <div className="space-y-5 px-4 pb-[calc(20px+var(--safe-bottom))] pt-1">
          <CategoryPicker category={draft.category} subs={draft.subs} onChange={(category, subs) => setDraft({ ...draft, category, subs })} />
          <fieldset className="min-w-0">
            <legend className="mb-2 text-headline">Location</legend>
            <LocationInput value={draft.place?.label ?? ""} placeholder="City, address or gym" onPick={(p) => setDraft({ ...draft, place: p })} onClear={() => setDraft({ ...draft, place: null })} onError={showToast} />
            {draft.place && <div className="mt-2"><Dropdown label="Distance" value={String(draft.miles)} onChange={(v) => setDraft({ ...draft, miles: Number(v) })} options={[1, 3, 5, 10, 25, 50, 100].map((m) => [String(m), `Within ${m} mi`])} /></div>}
          </fieldset>
          <Dropdown label="Experience" value={draft.experience} onChange={(v) => setDraft({ ...draft, experience: v as Filters["experience"] })} any="Any" options={pairs(EXPERIENCE)} />
          <Dropdown label="Fitness goal" value={draft.goal} onChange={(v) => setDraft({ ...draft, goal: v as Filters["goal"] })} any="Any" options={pairs(GOALS)} />
          <Dropdown label="Intensity" value={draft.intensity} onChange={(v) => setDraft({ ...draft, intensity: v as Filters["intensity"] })} any="Any" options={pairs(INTENSITY)} />
          <Dropdown label="Environment" value={draft.environment} onChange={(v) => setDraft({ ...draft, environment: v as Filters["environment"] })} any="Any" options={pairs(ENVIRONMENTS)} />
          <Dropdown label="Gender" value={draft.gender} onChange={(v) => setDraft({ ...draft, gender: v as Filters["gender"] })} any="No preference" options={pairs(GENDERS)} />
          <fieldset className="min-w-0">
            <legend className="mb-2 text-headline">Hourly rate</legend>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1"><Dropdown label="Min rate" hideLabel value={draft.minRate ? String(draft.minRate) : ""} onChange={(v) => setDraft({ ...draft, minRate: Number(v) || 0 })} any="No min" options={RATE_STEPS.map((n) => [String(n), `$${n}/hr`])} /></div>
              <div className="min-w-0 flex-1"><Dropdown label="Max rate" hideLabel value={draft.maxRate ? String(draft.maxRate) : ""} onChange={(v) => setDraft({ ...draft, maxRate: Number(v) || 0 })} any="No max" options={RATE_STEPS.map((n) => [String(n), `$${n}/hr`])} /></div>
            </div>
          </fieldset>
          <Dropdown label="Booking" value={draft.weekly ? "weekly" : ""} onChange={(v) => setDraft({ ...draft, weekly: v === "weekly" })} any="One-time or weekly" options={[["weekly", "Takes weekly bookings"]]} />
          <Dropdown label="Availability" value={draft.when} onChange={(v) => setDraft({ ...draft, when: v as Filters["when"] })} any="Any day"
            options={[["today", "Today"], ["tomorrow", "Tomorrow"], ...DAYS.map((d) => [d, DAY_LABEL[d]] as [string, string])]} />
          <Dropdown label="Time of day" value={draft.time} onChange={(v) => setDraft({ ...draft, time: v as Filters["time"] })} any="Any time" options={TIMES.map((t) => [t.value, t.label] as [string, string])} />
          {languages.length > 0 && <Dropdown label="Language" value={draft.language} onChange={(v) => setDraft({ ...draft, language: v })} any="Any" options={languages.map((l) => [l, l])} />}
          <Dropdown label="Rating" value={draft.rating ? String(draft.rating) : ""} onChange={(v) => setDraft({ ...draft, rating: Number(v) || 0 })} any="Any"
            options={[["3.5", "3.5+ stars"], ["4", "4.0+ stars"], ["4.5", "4.5+ stars"]]} />
          <div className="flex gap-2 pt-1">
            <Button variant="tinted" className="flex-1" onClick={() => setDraft(NONE)}>Clear</Button>
            <Button className="flex-1" onClick={() => { setF(draft); setOpen(false); }}>Show results</Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/** Top of the filter sheet: big category tiles, then that category's activities as a checklist (pick any number). */
function CategoryPicker({ category, subs, onChange }: { category: string; subs: string[]; onChange: (category: string, subs: string[]) => void }) {
  const cat = categoryOf(category);
  const toggle = (a: string) => onChange(category, subs.includes(a) ? subs.filter((x) => x !== a) : [...subs, a]);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-headline">Category</legend>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {ACTIVITY_CATEGORIES.map((c) => {
          const on = c.slug === category;
          return (
            <button key={c.slug} type="button" aria-pressed={on} onClick={() => onChange(on ? "" : c.slug, [])}
              className={clsx("pressable flex h-[76px] w-[132px] shrink-0 flex-col justify-end rounded-[20px] border p-3 text-left", on ? "border-forest bg-forest text-cream" : "border-line")}>
              <span className="text-body font-semibold leading-tight">{c.name}</span>
            </button>
          );
        })}
      </div>
      {cat && (
        <div className="mt-3 overflow-hidden rounded-[20px] border border-line">
          <button type="button" onClick={() => onChange(category, [])} className="flex min-h-[46px] w-full items-center justify-between gap-3 border-b border-line px-4 text-left text-body">
            All {cat.name}{subs.length === 0 && <Check className="h-5 w-5 shrink-0" />}
          </button>
          {cat.activities.map((a, i) => (
            <button key={a} type="button" role="checkbox" aria-checked={subs.includes(a)} onClick={() => toggle(a)}
              className={clsx("flex min-h-[46px] w-full items-center justify-between gap-3 px-4 text-left text-body", i < cat.activities.length - 1 && "border-b border-line")}>
              {a}{subs.includes(a) && <Check className="h-5 w-5 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** A native browser dropdown with a label above it. */
function Dropdown({ label, value, onChange, options, any, hideLabel }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; any?: string; hideLabel?: boolean }) {
  return (
    <label className="block min-w-0">
      <span className={hideLabel ? "sr-only" : "mb-2 block text-headline"}>{label}</span>
      <span className="relative block">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="h-[46px] w-full appearance-none rounded-full border border-line bg-transparent pl-4 pr-11 text-body focus:outline-none">
          {any !== undefined && <option value="">{any}</option>}
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-charcoal-60" />
      </span>
    </label>
  );
}

function PartnerCard({ c }: { c: Companion }) {
  const p = c.person;
  const where = c.rates.in_person != null && c.city ? [c.city, c.state].filter(Boolean).join(", ") : "";
  return (
    <Link href={profileHref(p)} className="pressable flex min-w-0 items-center gap-3.5 rounded-[20px] border border-line p-3">
      <Avatar person={{ id: p.id, name: p.name, avatarUrl: p.avatarUrl }} size={88} />
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-headline font-semibold">{p.name}</h3>
        <p className="line-clamp-2 text-body text-charcoal">{categoriesOf(c.activities).join(", ")}</p>
        <p className="truncate text-[12px] leading-4 text-charcoal-60">{dollarsPerHour(fromRate(c.rates))}{where ? ` · ${where}` : ""}{c.idVerified ? " · ID verified" : ""}</p>
      </div>
    </Link>
  );
}

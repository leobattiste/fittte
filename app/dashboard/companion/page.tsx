"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { useApp } from "@/lib/store";
import { Button, Group, LoadError, NavBar, Switch } from "@/components/ui";
import { ChevronRight } from "@/components/hi";
import { LocationInput } from "@/components/location";
import { fuzz } from "@/lib/geo";
import { ACTIVITY_CATEGORIES, MAX_CATEGORIES, ENVIRONMENTS, EXPERIENCE, FLAGGED_ACTIVITIES, GENDERS, GOALS, INTENSITY, METHODS, RULES, SAFETY_WARNING, type Method } from "@/lib/companions-catalog";
import { DAYS, DAY_NAME, HOUR_OPTIONS, getCompanion, saveCompanion, type CompanionInput, type Day, type DayHours } from "@/lib/companions";
import { MIN_HOURS, NOTICE_HOURS, SERVICES } from "@/lib/partner-draft";

const DEFAULT_HOURS: DayHours = { from: "10:00", to: "18:00" };
const EMPTY: CompanionInput = {
  status: "draft", rates: { in_person: null, video: null, audio: null }, recurring: true,
  availability: { days: [], hours: {}, note: "" }, city: null, state: null, lat: null, lng: null, radiusMiles: 10, activities: [],
  experience: null, goals: [], intensity: null, environments: [], gender: null, services: [], minHours: 1, noticeHours: 1,
};

/**
 * Your partner profile: the activities you offer, how you meet and your hourly rate for each,
 * whether you take weekly bookings, your days and times, and where you meet in person.
 */
export default function CompanionEditor() {
  const { me, showToast, ready } = useApp();
  const router = useRouter();
  const [f, setF] = useState<CompanionInput>({ ...EMPTY, city: me.city, state: me.state });
  const [rate, setRate] = useState<Record<Method, string>>({ in_person: "", video: "", audio: "" });
  const [open, setOpen] = useState<string>("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const up = (p: Partial<CompanionInput>) => setF((x) => ({ ...x, ...p }));
  const back = "/dashboard?tab=companion";

  useEffect(() => {
    if (!me.id) return;
    setFailed(false);
    getCompanion(me.id).then((c) => {
      if (c) {
        setF({ status: c.status, rates: c.rates, recurring: c.recurring, availability: c.availability, city: c.city, state: c.state, lat: c.lat, lng: c.lng, radiusMiles: c.radiusMiles, activities: c.activities,
          experience: c.experience, goals: c.goals, intensity: c.intensity, environments: c.environments, gender: c.gender,
          services: c.services, minHours: c.minHours, noticeHours: c.noticeHours });
        setRate({ in_person: c.rates.in_person ? String(c.rates.in_person / 100) : "", video: c.rates.video ? String(c.rates.video / 100) : "", audio: c.rates.audio ? String(c.rates.audio / 100) : "" });
      }
      setLoaded(true);
      // Never show an empty form over a saved profile: saving it would erase everything.
    }).catch(() => setFailed(true));
  }, [me.id, attempt]);
  const outsider = ready && !me.partner;
  useEffect(() => { if (outsider) router.replace("/dashboard"); }, [outsider, router]);

  if (outsider) return null;
  if (failed) return <LoadError text="We couldn't load your partner profile. Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />;
  if (!loaded || !ready) return <div className="space-y-2.5 px-4">{[0, 1, 2].map((i) => <div key={i} className="h-[46px] animate-pulse rounded-full bg-cream-200" />)}</div>;

  // Sessions are in person only, so that rate is always on.
  const offered = (m: Method) => m === "in_person" || f.rates[m] != null;
  const cents = (v: string) => Math.round(Number(v.replace(/[^0-9.]/g, "")) * 100);
  const setRateText = (m: Method, v: string) => { const t = v.replace(/[^0-9.]/g, "").slice(0, 7); setRate((r) => ({ ...r, [m]: t })); up({ rates: { in_person: m === "in_person" ? cents(t) || null : f.rates.in_person, video: null, audio: null } }); };
  // Up to 3 categories per partner, any number of activities inside them.
  const catsOf = (list: string[]) => new Set(list.map((a) => ACTIVITY_CATEGORIES.find((c) => c.activities.includes(a))?.slug));
  const toggle = (a: string) => {
    if (f.activities.includes(a)) { up({ activities: f.activities.filter((x) => x !== a) }); return; }
    if (catsOf([...f.activities, a]).size > MAX_CATEGORIES) { showToast(`Pick activities from up to ${MAX_CATEGORIES} categories`); return; }
    up({ activities: [...f.activities, a] });
  };
  const hours = f.availability.hours;
  const days = DAYS.filter((d) => f.availability.days.includes(d));
  const setDay = (d: Day, on: boolean) => {
    const prev = days.filter((x) => DAYS.indexOf(x) < DAYS.indexOf(d)).pop();
    up({ availability: { ...f.availability, days: on ? [...days, d] : days.filter((x) => x !== d), hours: on ? { ...hours, [d]: hours[d] ?? (prev ? hours[prev] : undefined) ?? DEFAULT_HOURS } : hours } });
  };
  const setHours = (d: Day, h: Partial<DayHours>) => up({ availability: { ...f.availability, hours: { ...hours, [d]: { ...(hours[d] ?? DEFAULT_HOURS), ...h } } } });
  const flagged = f.activities.filter((a) => FLAGGED_ACTIVITIES.has(a));

  const problems = [
    f.activities.length === 0 && "Pick at least one activity",
    !((f.rates.in_person ?? 0) >= 500 && (f.rates.in_person ?? 0) <= 100000) && "Set your hourly rate between $5 and $1,000",
    days.length === 0 && "Pick the days you're available",
    days.some((d) => hours[d] && hours[d]!.from >= hours[d]!.to) && "Check your times (end after start)",
    f.lat == null && "Pick the area you meet in",
    !f.experience && "Pick your experience level",
    !f.intensity && "Pick your usual intensity",
    f.environments.length === 0 && "Pick where you like to work out",
    f.services.length === 0 && "Pick at least one service",
  ].filter(Boolean) as string[];

  const save = async (status: "active" | "draft" | "paused") => {
    if (status === "active" && problems.length) { showToast(problems[0]); return; }
    setBusy(true);
    try {
      await saveCompanion({ id: me.id, name: me.name, username: me.username ?? "", avatarUrl: me.avatarUrl, bio: me.bio, languages: me.languages ?? [] },
        { ...f, status, availability: { ...f.availability, days, hours: Object.fromEntries(days.map((d) => [d, hours[d] ?? DEFAULT_HOURS])) } });
      showToast(status === "active" ? "You're live" : status === "paused" ? "Paused" : "Saved");
      router.push(back);
    } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };

  const chip = (on: boolean) => clsx("pressable inline-flex h-[40px] items-center rounded-full border px-4 text-body", on ? "border-forest bg-forest text-cream" : "border-line");
  const card = "row-card divide-y divide-line overflow-hidden rounded-[20px] border border-line";
  const row = "flex min-h-[62px] items-center justify-between gap-3 px-4 py-2";

  return (
    <div className="mx-auto w-full min-w-0 max-w-[640px] pb-10">
      <NavBar back={back} title="Partner profile" />
      <p className="px-4 text-subhead text-charcoal-60">
        {f.status === "active" ? "You're live. Changes show up as soon as you save." : f.status === "paused" ? "Paused. Clients can't book you right now." : "Draft. Finish the steps below to go live."}
      </p>

      <Group header={`Activities${f.activities.length ? ` · ${f.activities.length}` : ""}`} footer={`Pick up to ${MAX_CATEGORIES} categories, and any activities inside them you're comfortable doing with someone. You exercise together; you don't coach.`}>
        <ul className={card}>
          {ACTIVITY_CATEGORIES.map((c) => {
            const n = c.activities.filter((a) => f.activities.includes(a)).length;
            const isOpen = open === c.slug;
            const locked = n === 0 && catsOf(f.activities).size >= MAX_CATEGORIES;
            return (
              <li key={c.slug}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : c.slug)} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left">
                  <span className={clsx("min-w-0 flex-1 text-body", locked && "text-charcoal-60")}>{c.name}</span>
                  {n > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-forest px-2 text-footnote font-semibold tabular-nums text-cream">{n}</span>}
                  <ChevronRight className={clsx("h-5 w-5 shrink-0 text-charcoal-30 transition-transform", isOpen && "rotate-90")} strokeWidth={2.4} />
                </button>
                {isOpen && <div className="flex flex-wrap gap-2 px-4 pb-4">{c.activities.map((a) => (
                  <button key={a} type="button" aria-pressed={f.activities.includes(a)} onClick={() => toggle(a)} className={chip(f.activities.includes(a))}>{a}{FLAGGED_ACTIVITIES.has(a) ? " ⚠︎" : ""}</button>
                ))}</div>}
              </li>
            );
          })}
        </ul>
        {flagged.length > 0 && (
          <div className="row-card rounded-[20px] border border-[#F79009] bg-[#FFFAEB] p-4">
            <p className="text-headline">Safety note for {flagged.join(", ")}</p>
            <p className="mt-1 text-body">{SAFETY_WARNING}</p>
          </div>
        )}
      </Group>

      <Group header="About you" footer="These describe you, not an activity. Clients use them to filter partners.">
        <div className={card}>
          <Picker label="Experience" options={EXPERIENCE} value={f.experience ? [f.experience] : []} onChange={(v) => up({ experience: v[0] ?? null })} chip={chip} />
          <Picker label="Usual intensity" options={INTENSITY} value={f.intensity ? [f.intensity] : []} onChange={(v) => up({ intensity: v[0] ?? null })} chip={chip} />
          <Picker label="Where you like to work out" multi options={ENVIRONMENTS} value={f.environments} onChange={(v) => up({ environments: v })} chip={chip} />
          <Picker label="Goals you can help with" note="Optional" multi options={GOALS} value={f.goals} onChange={(v) => up({ goals: v })} chip={chip} />
          <Picker label="Gender" note="Optional. Lets clients filter by gender." options={GENDERS} value={f.gender ? [f.gender] : []} onChange={(v) => up({ gender: v[0] ?? null })} chip={chip} />
        </div>
      </Group>

      <Group header="Services" footer="What clients can book you for.">
        <div className={card}>
          <Picker label="Services" multi options={SERVICES} value={f.services as (typeof SERVICES)[number]["value"][]} onChange={(v) => up({ services: v })} chip={chip} />
        </div>
      </Group>

      <Group header="Rate" footer="Sessions are in person. No booking fees; Stripe's processing fee comes out of each payment.">
        <div className={card}>
          {METHODS.map((m) => (
            <div key={m.value} className={row}>
              <span className="min-w-0 flex-1 text-body">Hourly rate</span>
              {offered(m.value) && (
                <label className="flex h-[46px] w-[116px] shrink-0 items-center gap-1 rounded-full border border-line px-4">
                  <span className="text-body text-charcoal-60">$</span>
                  <input inputMode="decimal" aria-label={`${m.label} rate per hour`} value={rate[m.value]} onChange={(e) => setRateText(m.value, e.target.value)} placeholder="20"
                    className="w-0 min-w-0 flex-1 bg-transparent text-right text-body tabular-nums focus:outline-none" />
                  <span className="text-footnote text-charcoal-60">/hr</span>
                </label>
              )}
            </div>
          ))}
          <div className="px-4 py-3">
            <p className="text-body">Minimum booking</p>
            <div className="mt-2 flex flex-wrap gap-2">{MIN_HOURS.map((h) => <button key={h} type="button" aria-pressed={f.minHours === h} onClick={() => up({ minHours: h })} className={chip(f.minHours === h)}>{h} {h === 1 ? "hour" : "hours"}</button>)}</div>
          </div>
          <div className="px-4 py-3">
            <p className="text-body">Notice you need</p>
            <div className="mt-2 flex flex-wrap gap-2">{NOTICE_HOURS.map((n) => <button key={n.value} type="button" aria-pressed={f.noticeHours === n.value} onClick={() => up({ noticeHours: n.value })} className={chip(f.noticeHours === n.value)}>{n.label}</button>)}</div>
          </div>
          <div className={row}>
            <span className="min-w-0 flex-1">
              <span className="block text-body">Weekly bookings</span>
              <span className="block text-footnote text-charcoal-60">Same day and time, paid per session</span>
            </span>
            <Switch label="Take weekly bookings" checked={f.recurring} onChange={(v) => up({ recurring: v })} />
          </div>
        </div>
      </Group>

      <Group header="Availability" footer="Turn on the days you're free and set your hours.">
        <div className={card}>
          {DAYS.map((d) => {
            const on = f.availability.days.includes(d);
            const h = hours[d] ?? DEFAULT_HOURS;
            return (
              <div key={d} className="px-4 py-2">
                <div className="flex min-h-[46px] items-center justify-between gap-3">
                  <span className={clsx("text-body", !on && "text-charcoal-60")}>{DAY_NAME[d]}</span>
                  <Switch label={`Available on ${DAY_NAME[d]}`} checked={on} onChange={(v) => setDay(d, v)} />
                </div>
                {on && (
                  <div className="flex items-center gap-2 pb-2 pt-1">
                    <TimeSelect label={`${DAY_NAME[d]} from`} value={h.from} onChange={(v) => setHours(d, { from: v })} />
                    <span className="text-subhead text-charcoal-60">to</span>
                    <TimeSelect label={`${DAY_NAME[d]} until`} value={h.to} onChange={(v) => setHours(d, { to: v })} />
                  </div>
                )}
              </div>
            );
          })}
          <label className="flex min-h-[62px] items-center gap-3 px-4">
            <span className="shrink-0 text-body">Note</span>
            <input value={f.availability.note ?? ""} onChange={(e) => up({ availability: { ...f.availability, note: e.target.value.slice(0, 120) } })} placeholder="Optional, like “Mornings before work”"
              className="min-w-0 flex-1 bg-transparent text-right text-body placeholder:text-charcoal/40 focus:outline-none" />
          </label>
        </div>
      </Group>

      {(
        <Group header="Where you meet" footer="Clients see your city and how far you'll go, never your exact location.">
          <div className="row-card">
            <LocationInput label="City and state" placeholder="City or neighborhood" value={[f.city, f.state].filter(Boolean).join(", ")}
              onPick={(p) => up({ city: p.city ?? p.label.split(",")[0], state: p.state, lat: fuzz(p.lat), lng: fuzz(p.lng) })} onClear={() => up({ city: null, state: null, lat: null, lng: null })} onError={showToast} />
          </div>
          <label className="row-card flex h-[46px] items-center gap-3 rounded-full border border-line px-4">
            <span className="shrink-0 text-body">Travel up to</span>
            <select value={String(f.radiusMiles)} onChange={(e) => up({ radiusMiles: Number(e.target.value) || 10 })}
              className="min-w-0 flex-1 appearance-none bg-transparent text-right text-body focus:outline-none" style={{ textAlignLast: "right" }}>
              {[5, 10, 15, 25, 50].map((n) => <option key={n} value={n}>{n} miles</option>)}
            </select>
            <ChevronRight className="h-5 w-5 shrink-0 rotate-90 text-charcoal-30" strokeWidth={2.4} />
          </label>
        </Group>
      )}

      <Group header="Ground rules">
        <ul className="row-card divide-y divide-line rounded-[20px] border border-line px-4">
          {RULES.map((r) => <li key={r} className="py-3 text-subhead text-charcoal-60">{r}</li>)}
        </ul>
      </Group>

      <div className="mt-8 px-4">
        {problems.length > 0 && f.status !== "active" && (
          <div className="mb-4 rounded-[20px] border border-line p-4">
            <p className="text-headline">Before you go live</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-subhead text-charcoal-60">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )}
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button disabled={busy} onClick={() => save("active")} className="w-full sm:flex-1">{f.status === "active" ? "Save" : "Go live"}</Button>
          <Button variant="tinted" disabled={busy} onClick={() => save(f.status === "draft" ? "draft" : "paused")} className="w-full sm:flex-1">{f.status === "active" ? "Save and pause" : f.status === "paused" ? "Save, stay paused" : "Save draft"}</Button>
        </div>
      </div>
    </div>
  );
}

function TimeSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
      className="h-[46px] min-w-0 flex-1 appearance-none rounded-full border border-line bg-transparent px-4 text-center text-body focus:outline-none" style={{ textAlignLast: "center" }}>
      {HOUR_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function Picker<T extends string>({ label, note, options, value, onChange, multi, chip }: { label: string; note?: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; multi?: boolean; chip: (on: boolean) => string }) {
  const tap = (v: T) => onChange(value.includes(v) ? value.filter((x) => x !== v) : multi ? [...value, v] : [v]);
  return (
    <div className="px-4 py-3">
      <p className="text-body">{label}{note && <span className="text-footnote text-charcoal-60"> · {note}</span>}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => <button key={o.value} type="button" aria-pressed={value.includes(o.value)} onClick={() => tap(o.value)} className={chip(value.includes(o.value))}>{o.label}</button>)}
      </div>
    </div>
  );
}

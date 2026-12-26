"use client";
import { useEffect, useRef, useState } from "react";
import { addPhoto, CATEGORIES, categoryName, DEFAULT_HOURS, HALF_HOURS, LANGUAGES, removePhoto, removeService, removeTimeOff, saveService, STARTERS, type Category, type Hours, type Service } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { STATE_CODES, type Place } from "@/lib/geo";
import { addDays, clockText, count, dateIn, DAY_KEYS, dayName, fullDay, lengthText, parts, t, timeOf, type Day } from "@/lib/i18n";
import { RESERVED_USERNAMES } from "@/lib/profile-fields";
import { useApp } from "@/lib/store";
import type { Editor } from "@/lib/use-my-barber";
import { TimeOffSheet } from "./barber-tools";
import { Camera, Plus, X } from "./hi";
import { LocationInput } from "./location";
import { Avatar, Button, Group, Row, Segmented, Sheet, Switch } from "./ui";

/* The pieces of a barber's page. The application and Dashboard › Setup show the same ones. Each saves when you leave it. */

/** A labelled box that saves when you're done typing. */
export function Save({ label, value, onSave, placeholder, type = "text", area, max = 120, hint, disabled, inputMode, clean = (v) => v }: { label: string; value: string; onSave: (v: string) => void | Promise<unknown>; placeholder?: string; type?: string; area?: boolean; max?: number; hint?: string; disabled?: boolean; inputMode?: "numeric" | "tel"; clean?: (v: string) => string }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  const done = () => { if (v !== value) void onSave(v); };
  const p = { value: v, disabled, placeholder, maxLength: max, onBlur: done, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(clean(e.target.value)) };
  return <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{label}</span>{area ? <textarea rows={4} className="field-area" {...p} /> : <input type={type} inputMode={inputMode} className="field disabled:text-muted" onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} {...p} />}{hint && <span className="block px-4 pt-1.5 text-footnote text-muted">{hint}</span>}</label>;
}
const box = "space-y-4 px-4 pt-5 lg:max-w-[680px]";

export function AboutEditor({ e, legal }: { e: Editor; /** The application also asks for the legal name, birth date and phone. */ legal?: boolean }) {
  const { me, updateProfile, uploadPhoto, showToast } = useApp(), { b, save } = e;
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const set = async (p: Parameters<typeof updateProfile>[0]) => { if (await updateProfile(p)) await e.reload(); };
  const locked = !["draft", "submitted", "changes"].includes(b.status);
  const [speaks, setSpeaks] = useState(me.languages); // shows right away, so two quick taps count as two
  useEffect(() => { setSpeaks(me.languages); }, [me.languages.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={box}>
      <div className="flex items-center gap-4">
        <Avatar person={me} size={88} />
        <Button small variant="tinted" disabled={busy} onClick={() => file.current?.click()}><Camera className="h-5 w-5" />{me.avatarUrl ? t("Change photo") : t("Add a photo of you")}</Button>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) { setBusy(true); const url = await uploadPhoto(f); if (url) await set({ avatarUrl: url }); setBusy(false); } }} />
      </div>
      <Save label={t("Name clients see")} value={me.name} max={60} placeholder="Wolf Cuts" onSave={(name) => (name.trim() ? set({ name }) : showToast(t("Add your name")))} />
      <Save label={t("Username")} value={me.username ?? ""} max={20} clean={(v) => v.toLowerCase().replace(/[^a-z0-9_]/g, "")} hint={t("Your booking link: haitianbarbers.com/@{name}", { name: me.username || t("username") })} onSave={(username) => (/^[a-z0-9_]{3,20}$/.test(username) && !RESERVED_USERNAMES.has(username) ? set({ username }) : showToast(t("Usernames are 3 to 20 letters, numbers or _")))} />
      <Save label={t("About you")} area max={600} value={me.bio} placeholder={t("What you're known for, how long you've been cutting, what people should know")} onSave={(bio) => set({ bio })} />
      <Picks label={t("Languages you speak")} options={LANGUAGES.map((l) => [l, t(l)])} value={speaks} onChange={(languages) => { setSpeaks(languages); void set({ languages }); }} />
      <Save label={t("Years cutting, optional")} type="text" inputMode="numeric" max={2} clean={(v) => v.replace(/\D/g, "")} value={b.years == null ? "" : String(b.years)} onSave={(v) => save({ years: v === "" ? "" : Math.min(Number(v), 70) })} />
      <Save label={t("Instagram, optional")} value={me.links.instagram ?? ""} max={200} placeholder="instagram.com/you" onSave={(instagram) => set({ links: { ...me.links, instagram: instagram.trim().startsWith("@") ? `instagram.com/${instagram.trim().slice(1)}` : instagram } })} />
      {legal && <>
        <p className="px-4 pt-3 text-headline">{t("Only we see this")}</p>
        <Save label={t("Full legal name, as on your license")} value={b.fullName ?? ""} max={80} disabled={locked} onSave={(fullName) => save({ fullName })} />
        <Save label={t("Birth date")} type="date" value={b.birthdate ?? ""} disabled={locked} onSave={(birthdate) => save({ birthdate })} />
        <Save label={t("Phone")} type="tel" inputMode="tel" max={24} value={b.phone ?? ""} placeholder="(407) 555-0123" onSave={(phone) => save({ phone })} /></>}
    </div>
  );
}

function Picks({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) {
  return <div role="group" aria-label={label}><p className="px-4 pb-2 text-subhead text-muted">{label}</p><div className="flex flex-wrap gap-2">{options.map(([v, l]) => { const on = value.includes(v); return <button key={v} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])} className={on ? "pick-on" : "pick"}>{l}</button>; })}</div></div>;
}

export function ShopEditor({ e }: { e: Editor }) {
  const { showToast } = useApp(), { b, save } = e;
  const locked = !["draft", "submitted", "changes"].includes(b.status);
  /** The city gives a rough spot on the map; the street address, when it can be found, the exact one. */
  const place = async (street: string, p?: Place) => {
    const city = p?.city ?? b.city, state = p?.state ?? b.state;
    let at = p ? { lat: p.lat, lng: p.lng } : null;
    if (street && city) {
      const r = await fetch(`/api/geo?kind=address&q=${encodeURIComponent([street, city, state].filter(Boolean).join(", "))}`).then((x) => x.json()).catch(() => null) as { places?: Place[] } | null;
      const hit = r?.places?.find((x) => x.street && x.city?.toLowerCase() === city.toLowerCase()); if (hit) at = { lat: hit.lat, lng: hit.lng };
    }
    await save({ address: street, ...(p ? { city: p.city, state: p.state } : {}), ...(p?.state && !b.licenseState && !locked ? { licenseState: p.state } : {}), ...(at ?? {}) });
  };
  return (
    <div className={box}>
      <div role="group" aria-label={t("How you work")}><p className="px-4 pb-2 text-subhead text-muted">{t("How you work")}</p><div className="flex flex-wrap gap-2">{([["own", t("My own shop")], ["chair", t("I rent a chair")], ["employee", t("I work for a shop")]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={b.works === v} onClick={() => void save({ works: v })} className={b.works === v ? "pick-on" : "pick"}>{l}</button>)}</div></div>
      <Save label={t("Shop name")} value={b.shopName ?? ""} max={80} onSave={(shopName) => save({ shopName })} />
      <Save label={t("Street address")} value={b.address ?? ""} max={160} placeholder="1200 W Colonial Dr, Suite 4" onSave={(v) => place(v)} />
      <div><p className="px-4 pb-2 text-subhead text-muted">{t("City")}</p><LocationInput label={t("City")} placeholder="Orlando" value={[b.city, b.state].filter(Boolean).join(", ")} onPick={(p) => { if (!p.city) return showToast(t("Pick a city from the list")); void place(b.address ?? "", p); }} onError={showToast} /></div>
      <p className="px-4 text-footnote text-muted">{t("Clients come to you at a licensed shop. House calls aren't available yet.")}</p>
      <p className="px-4 pt-3 text-headline">{t("Barber license")}</p>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1"><Save label={t("License number")} value={b.licenseNumber ?? ""} max={30} disabled={locked} clean={(v) => v.toUpperCase()} onSave={(licenseNumber) => save({ licenseNumber })} /></div>
        <label className="w-[130px]"><span className="block px-4 pb-2 text-subhead text-muted">{t("State")}</span><select value={b.licenseState ?? ""} disabled={locked} onChange={(x) => void save({ licenseState: x.target.value })} className="field"><option value="">–</option>{Object.values(STATE_CODES).sort().map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <p className="px-4 text-footnote text-muted">{locked ? t("To change your name, birth date or license, contact us so we can check it again.") : t("We check it with the state before your page goes live. Clients never see the number.")}</p>
    </div>
  );
}

export function ServicesEditor({ e }: { e: Editor }) {
  const [edit, setEdit] = useState<Partial<Service> | null>(null), { b, run } = e;
  const left = STARTERS.filter((s) => !b.services.some((x) => x.name.toLowerCase() === t(s.name).toLowerCase()));
  return (
    <>
      <Group footer={b.services.length ? undefined : t("Add what you offer, with your price and how long it takes.")}>
        {b.services.map((s) => <Row key={s.id} label={<span className={s.active ? "" : "text-muted"}>{s.name}</span>} sub={[lengthText(s.minutes), categoryName(s.category), s.depositCents ? t("{amount} deposit", { amount: dollars(s.depositCents) }) : null, s.active ? null : t("Hidden")].filter(Boolean).join(" · ")} detail={<span className="tabular-nums">{dollars(s.priceCents)}</span>} onClick={() => setEdit(s)} chevron />)}
        <Row icon={<Plus className="h-6 w-6" />} label={t("Add a service")} onClick={() => setEdit({ category: "haircuts", minutes: 45, active: true })} />
      </Group>
      {left.length > 0 && b.services.length < 4 && <div className="px-4 pt-5"><p className="px-4 pb-2 text-subhead text-muted">{t("Quick add. Change the price after.")}</p><div className="flex flex-wrap gap-2">{left.map((s) => <button key={s.name} type="button" disabled={e.busy} onClick={() => void run(() => saveService({ ...s, name: t(s.name), description: "", depositCents: 0, active: true }))} className="pick">+ {t(s.name)} · {dollars(s.priceCents)}</button>)}</div></div>}
      {edit && <ServiceSheet s={edit} e={e} onClose={() => setEdit(null)} />}
    </>
  );
}
const LENGTHS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360];
function ServiceSheet({ s, e, onClose }: { s: Partial<Service>; e: Editor; onClose: () => void }) {
  const { showToast } = useApp();
  const [name, setName] = useState(s.name ?? ""), [desc, setDesc] = useState(s.description ?? ""), [category, setCategory] = useState<Category>(s.category ?? "haircuts"), [price, setPrice] = useState(s.priceCents ? String(s.priceCents / 100) : ""), [minutes, setMinutes] = useState(s.minutes ?? 45), [active, setActive] = useState(s.active !== false);
  const cents = Math.round(Number(price) * 100), first = !s.depositCents ? "none" : s.depositCents >= (s.priceCents ?? 0) ? "full" : "ten", [dep, setDep] = useState<"none" | "ten" | "full">(first);
  const save = async () => {
    if (!name.trim()) return showToast(t("Give the service a name"));
    if (!(cents >= 500 && cents <= 100000)) return showToast(t("Prices are $5 to $1,000"));
    if (await e.run(() => saveService({ id: s.id, name, description: desc, category, priceCents: cents, minutes, active, depositCents: dep === "none" ? 0 : dep === "full" ? cents : Math.min(1000, cents) }), t("Saved"))) onClose();
  };
  return (
    <Sheet open onClose={onClose} title={s.id ? t("Edit service") : t("Add a service")}>
      <div className="space-y-4 px-4">
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Name")}</span><input value={name} onChange={(x) => setName(x.target.value.slice(0, 60))} className="field" /></label>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{t("Price")}</span><span className="field-box flex h-[50px] items-center gap-1 rounded-full bg-chip px-4 text-body">$<input value={price} inputMode="decimal" onChange={(x) => setPrice(x.target.value.replace(/[^\d.]/g, "").slice(0, 7))} className="min-w-0 flex-1 bg-transparent outline-none" /></span></label>
          <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{t("Length")}</span><select value={minutes} onChange={(x) => setMinutes(Number(x.target.value))} className="field">{(LENGTHS.includes(minutes) ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => a - b)).map((m) => <option key={m} value={m}>{lengthText(m)}</option>)}</select></label>
        </div>
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Type")}</span><select value={category} onChange={(x) => setCategory(x.target.value as Category)} className="field">{CATEGORIES.map(([k]) => <option key={k} value={k}>{categoryName(k)}</option>)}</select></label>
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Description, optional")}</span><textarea rows={2} value={desc} onChange={(x) => setDesc(x.target.value.slice(0, 300))} className="field-area" /></label>
        <div><p className="px-4 pb-2 text-subhead text-muted">{t("Deposit to book")}</p>
          {e.b.payouts ? <Segmented label={t("Deposit to book")} value={dep} onChange={setDep} options={[{ value: "none", label: t("None") }, { value: "ten", label: "$10" }, { value: "full", label: t("Full price") }]} /> : <p className="px-4 text-subhead">{t("Set up payouts in Dashboard to take deposits. Until then, clients pay you at the shop.")}</p>}</div>
        <div className="panel"><Row label={t("Show on your page")} right={<Switch label={t("Show on your page")} checked={active} onChange={setActive} />} /></div>
        <Button className="w-full" disabled={e.busy} onClick={() => void save()}>{e.busy ? t("Saving…") : t("Save")}</Button>
        {s.id && <button type="button" disabled={e.busy} onClick={async () => { if (await e.run(() => removeService(s.id!), t("Removed"))) onClose(); }} className="min-h-[44px] w-full text-body text-danger">{t("Remove service")}</button>}
      </div>
    </Sheet>
  );
}

const WEEK = [...DAY_KEYS.slice(1), DAY_KEYS[0]];
export function HoursEditor({ e }: { e: Editor }) {
  const { b, save } = e;
  const set = (hours: Hours) => void save({ hours });
  const pick = (label: string, v: string, on: (x: string) => void, from = "00:00") => <select aria-label={label} value={v} onChange={(x) => on(x.target.value)} className="h-11 min-w-0 flex-1 appearance-none rounded-full bg-chip px-2 text-center text-subhead outline-none">{HALF_HOURS.filter((h) => h >= from).map((h) => <option key={h} value={h}>{h === "24:00" ? t("Midnight") : clockText(h)}</option>)}</select>;
  const empty = !Object.keys(b.hours).length;
  return (
    <>
      <Group footer={t("Your clock: {zone}.", { zone: b.timezone.replace(/_/g, " ") })}>
        {WEEK.map((d) => { const h = b.hours[d]; const change = (p: object) => set({ ...b.hours, [d]: { ...h, ...p } } as Hours); return (
          <div key={d} className="px-4 py-3">
            <div className="flex min-h-[44px] items-center justify-between gap-3"><span className="text-body">{dayName(d)}</span><Switch label={dayName(d)} checked={Boolean(h)} onChange={(on) => { const next = { ...b.hours }; if (on) next[d] = Object.values(b.hours)[0] ?? { from: "09:00", to: "18:00", breaks: [] }; else delete next[d as Day]; set(next); }} /></div>
            {h && <div className="mt-2 space-y-2">
              <div className="flex items-center gap-2">{pick(t("Opens"), h.from, (from) => change({ from, breaks: [] }))}<span className="text-muted">–</span>{pick(t("Closes"), h.to, (to) => change({ to, breaks: h.breaks.filter((x) => x.to <= to) }), "00:30")}<span className="w-11" /></div>
              {h.breaks.map((x, i) => <div key={i}><p className="px-2 pb-1 text-footnote text-muted">{t("Break")}</p><div className="flex items-center gap-2">{pick(t("Break starts"), x.from, (from) => change({ breaks: h.breaks.map((y, j) => (j === i ? { from, to: y.to > from ? y.to : HALF_HOURS[HALF_HOURS.indexOf(from) + 1] ?? "24:00" } : y)) }), h.from)}<span className="text-muted">–</span>{pick(t("Break ends"), x.to, (to) => change({ breaks: h.breaks.map((y, j) => (j === i ? { ...y, to } : y)) }), h.from)}<button type="button" aria-label={t("Remove break")} onClick={() => change({ breaks: h.breaks.filter((_, j) => j !== i) })} className="grid h-11 w-11 place-items-center text-muted"><X className="h-5 w-5" /></button></div></div>)}
              {h.breaks.length < 3 && <button type="button" onClick={() => { const from = "13:00" > h.from && "13:30" < h.to && !h.breaks.length ? "13:00" : h.from; change({ breaks: [...h.breaks, { from, to: HALF_HOURS[HALF_HOURS.indexOf(from) + 1] }] }); }} className="min-h-[44px] text-subhead text-muted">+ {t("Add a break")}</button>}
            </div>}
          </div>); })}
      </Group>
      {empty && <div className="px-4 pt-4"><Button variant="tinted" disabled={e.busy} onClick={() => set(DEFAULT_HOURS)}>{t("Use Tuesday to Saturday, 9 to 6")}</Button></div>}
    </>
  );
}

export function PhotosEditor({ e, min }: { e: Editor; min?: boolean }) {
  const { uploadPhoto } = useApp(), { b, run, save } = e;
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(0), [open, setOpen] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    const list = [...(files ?? [])].slice(0, 12); setBusy(list.length);
    for (const f of list) { const url = await uploadPhoto(f); if (url) await run(() => addPhoto(url)); setBusy((n) => n - 1); }
    setBusy(0);
  };
  const chosen = b.photos.find((p) => p.id === open), cover = b.coverUrl ?? b.photos[0]?.url;
  return (
    <div className="px-4 pt-5">
      <p className="px-4 pb-3 text-subhead text-muted">{min && b.photos.length < 3 ? count(3 - b.photos.length, "Add {n} more photo. Only your own work.", "Add {n} more photos. Only your own work.") : t("Only your own work. Ask before you post someone's face.")}</p>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        <button type="button" disabled={busy > 0} onClick={() => file.current?.click()} className="pressable grid aspect-[4/5] place-items-center rounded-[16px] bg-chip text-center text-subhead"><span className="flex flex-col items-center gap-1"><Plus className="h-6 w-6" />{busy ? t("{n} left", { n: busy }) : t("Add photos")}</span></button>
        {b.photos.map((p) => <button key={p.id} type="button" onClick={() => setOpen(p.id)} aria-label={p.url === cover ? t("Cover photo") : t("Photo")} className="pressable relative aspect-[4/5] overflow-hidden rounded-[16px] bg-fill">
          <img src={p.url} alt="" className="h-full w-full object-cover" />{p.url === cover && <span className="glass-clear absolute bottom-2 left-2 rounded-full px-2.5 py-1 text-footnote">{t("Cover")}</span>}</button>)}
      </div>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(x) => { void add(x.target.files); x.target.value = ""; }} />
      <Sheet open={Boolean(chosen)} onClose={() => setOpen(null)} title={t("Photo")} detent="auto">{chosen && <div className="px-4">
        <img src={chosen.url} alt="" className="mx-auto max-h-[46dvh] rounded-card" />
        <div className="mt-4 flex gap-2"><Button variant="tinted" className="flex-1" disabled={chosen.url === cover || e.busy} onClick={async () => { await save({ coverUrl: chosen.url }); setOpen(null); }}>{chosen.url === cover ? t("This is your cover") : t("Use as cover")}</Button><Button variant="tinted" className="flex-1 !text-danger" disabled={e.busy} onClick={async () => { await run(async () => { await removePhoto(chosen.id); if (b.coverUrl === chosen.url) await save({ coverUrl: "" }); }, t("Removed")); setOpen(null); }}>{t("Remove")}</Button></div></div>}</Sheet>
    </div>
  );
}

export function TimeOffEditor({ e }: { e: Editor }) {
  const [add, setAdd] = useState(false), { b, run } = e;
  const text = (from: string, to: string) => {
    const p = parts(from, b.timezone), q = parts(to, b.timezone);
    if (p.h || p.min || q.h || q.min) return p.date === q.date ? `${fullDay(p.date)}, ${timeOf(from, b.timezone)} – ${timeOf(to, b.timezone)}` : `${fullDay(p.date)}, ${timeOf(from, b.timezone)} – ${fullDay(q.date)}, ${timeOf(to, b.timezone)}`;
    const last = addDays(dateIn(to, b.timezone), -1); return last === p.date ? fullDay(p.date) : `${fullDay(p.date)} – ${fullDay(last)}`;
  };
  return <><Group footer={t("Nobody can book these times.")}>{b.timeOff.map((o) => <Row key={o.id} label={text(o.startsAt, o.endsAt)} sub={o.note || undefined} right={<button type="button" aria-label={t("Remove")} disabled={e.busy} onClick={() => void run(() => removeTimeOff(o.id), t("Removed"))} className="-mr-2 grid h-11 w-11 place-items-center text-muted"><X className="h-5 w-5" /></button>} />)}<Row icon={<Plus className="h-6 w-6" />} label={t("Block time")} onClick={() => setAdd(true)} /></Group>{add && <TimeOffSheet b={b} onClose={() => setAdd(false)} onDone={() => void e.reload()} />}</>;
}

export function RulesEditor({ e }: { e: Editor }) {
  const { b, save } = e;
  const choose = (label: string, v: number, options: [number, string][], on: (n: number) => void) => <Row label={label} right={<select aria-label={label} value={v} onChange={(x) => on(Number(x.target.value))} className="max-w-[55%] appearance-none bg-transparent text-right text-body text-muted outline-none" style={{ textAlignLast: "right" }}>{(options.some(([n]) => n === v) ? options : [[v, String(v)] as [number, string], ...options]).map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>} />;
  const hours = (n: number) => count(n, "{n} hour before", "{n} hours before");
  return <>
    <Group footer={b.instant ? t("Clients get the time right away.") : t("You accept or decline each request. The time is held while you decide.")}><Row label={t("Book instantly")} right={<Switch label={t("Book instantly")} checked={b.instant} onChange={(instant) => void save({ instant })} />} /></Group>
    <Group footer={t("The gap gives you time to clean up between clients.")}>
      {choose(t("Shortest notice"), b.noticeMin, [[0, t("None")], [30, lengthText(30)], [60, lengthText(60)], [120, lengthText(120)], [240, lengthText(240)], [720, lengthText(720)], [1440, t("1 day")], [2880, t("2 days")]], (noticeMin) => void save({ noticeMin }))}
      {choose(t("How far ahead"), b.advanceDays, [[7, t("1 week")], [14, t("2 weeks")], [30, t("1 month")], [60, t("2 months")], [90, t("3 months")]], (advanceDays) => void save({ advanceDays }))}
      {choose(t("Gap between clients"), b.bufferMin, [[0, t("None")], [5, lengthText(5)], [10, lengthText(10)], [15, lengthText(15)], [30, lengthText(30)]], (bufferMin) => void save({ bufferMin }))}
    </Group>
    <Group footer={t("Until then, clients cancel or move for free. Later, you keep the deposit.")}>{choose(t("Free cancelling until"), b.cancelHours, [2, 6, 12, 24, 48].map((n) => [n, hours(n)]), (cancelHours) => void save({ cancelHours }))}</Group>
  </>;
}

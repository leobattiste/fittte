"use client";
import { useEffect, useId, useRef, useState } from "react";
import { addPhoto, CATEGORIES, categoryName, DEFAULT_HOURS, HALF_HOURS, LANGUAGES, offerName, offerOf, orderPhotos, PAY_METHODS, PLACES, placeName, POPULAR_SERVICES, regularServicesIn, removePhoto, removeService, removeTimeOff, savePhoto, saveService, servicesIn, SPECIALTIES, specialtyName, STARTERS, type BarberLinks, type Category, type Hours, type PlaceType, type Service } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import type { Place } from "@/lib/geo";
import { addDays, clockText, count, dateIn, DAY_KEYS, dayName, fullDay, lengthText, parts, t, timeOf, type Day } from "@/lib/i18n";
import { RESERVED_USERNAMES } from "@/lib/profile-fields";
import { draftBio, draftService, factsOf } from "@/lib/assist";
import { useApp } from "@/lib/store";
import type { Editor } from "@/lib/use-my-barber";
import { TimeOffSheet } from "./barber-tools";
import { Camera, CaretLeft, CaretRight, CutOut, Plus, X } from "./icons";
import { LocationInput } from "./location";
import { CutOutSheet } from "./cut-out";
import { WriteForMe } from "./write-for-me";
import { far } from "@/lib/units";
import { Dropdown, Avatar, Button, Group, Row, Segmented, Sheet, Switch } from "./ui";

/* The pieces of a barber's page. The application and Dashboard › Setup show the same ones. Each saves when you leave it. */

/** A labelled box that saves when you're done typing. */
export function Save({ label, value, onSave, placeholder, type = "text", area, max = 120, hint, disabled, inputMode, clean = (v) => v }: { label: string; value: string; onSave: (v: string) => void | Promise<unknown>; placeholder?: string; type?: string; area?: boolean; max?: number; hint?: string; disabled?: boolean; inputMode?: "numeric" | "tel"; clean?: (v: string) => string }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  const done = () => { if (v !== value) void onSave(v); }, id = useId();
  const p = { value: v, "aria-describedby": hint ? id : undefined, disabled, placeholder, maxLength: max, onBlur: done, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(clean(e.target.value)) };
  return <div><label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{label}</span>{area ? <textarea rows={4} className="field-area" {...p} /> : <input type={type} inputMode={inputMode} className="field disabled:text-muted" onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} {...p} />}</label>{hint && <p id={id} className="px-4 pt-1.5 text-footnote text-muted">{hint}</p>}</div>;
}
const box = "space-y-4 px-4 pt-5 lg:max-w-[680px]";

/** Only we see most of this. The account's email is shown so they know where bookings go. */
export function PersonalEditor({ e }: { e: Editor }) {
  const { me, updateProfile, showToast } = useApp(), { b, save } = e;
  const [speaks, setSpeaks] = useState(me.languages); // shows right away, so two quick taps count as two
  useEffect(() => { setSpeaks(me.languages); }, [me.languages.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={box}>
      <Save label={t("Full name")} value={b.fullName ?? ""} max={80} placeholder="Jean Baptiste" onSave={(fullName) => save({ fullName })} />
      <Save label={t("Date of birth")} type="date" value={b.birthdate ?? ""} onSave={(birthdate) => save({ birthdate })} />
      <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Email address")}</span><input className="field text-muted" value={me.email} disabled readOnly /><span className="block px-4 pt-1.5 text-footnote text-muted">{t("Your account's email. Booking alerts go here.")}</span></label>
      <Save label={t("Phone number")} type="tel" inputMode="tel" max={24} value={b.phone ?? ""} placeholder="(407) 555-0123" onSave={(phone) => save({ phone })} />
      <div><p className="px-4 pb-2 text-subhead text-muted">{t("City you live in")}</p><LocationInput label={t("City you live in")} placeholder="Orlando" value={[b.homeCity, b.homeState].filter(Boolean).join(", ")} onError={showToast}
        onPick={(p) => { if (!p.city) return showToast(t("Pick a city from the list")); void save({ homeCity: p.city, homeState: p.state, ...(b.city ? {} : { city: p.city, state: p.state, lat: p.lat, lng: p.lng }) }); }} /></div>
      <Picks label={t("Languages you speak")} options={LANGUAGES.map((l) => [l, t(l)])} value={speaks} onChange={(languages) => { setSpeaks(languages); void (async () => { if (await updateProfile({ languages })) await e.reload(); })(); }} />
    </div>
  );
}

const SOCIAL: [keyof BarberLinks, string, string][] = [["instagram", "Instagram", "instagram.com/"], ["tiktok", "TikTok", "tiktok.com/@"], ["facebook", "Facebook", "facebook.com/"], ["website", "Website", ""]];
export function ProfileEditor({ e }: { e: Editor }) {
  const { me, updateProfile, uploadPhoto, showToast } = useApp(), { b, save } = e;
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const set = async (p: Parameters<typeof updateProfile>[0]) => { if (await updateProfile(p)) await e.reload(); };
  const [known, setKnown] = useState(b.specialties); useEffect(() => { setKnown(b.specialties); }, [b.specialties.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={box}>
      <div className="flex items-center gap-4">
        <Avatar person={me} size={88} />
        <Button small variant="tinted" disabled={busy} onClick={() => file.current?.click()}><Camera className="h-5 w-5" />{me.avatarUrl ? t("Change photo") : t("Add a photo of you")}</Button>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) { setBusy(true); const url = await uploadPhoto(f); if (url) await set({ avatarUrl: url }); setBusy(false); } }} />
      </div>
      <Save label={t("Professional name")} value={me.name} max={60} placeholder="Wolf Cuts" hint={t("The name clients see.")} onSave={(name) => (name.trim() ? set({ name }) : showToast(t("Add your name")))} />
      <Save label={t("Username")} value={me.username ?? ""} max={20} clean={(v) => v.toLowerCase().replace(/[^a-z0-9_]/g, "")} hint={t("Your booking link: haircutte.com/@{name}", { name: me.username || t("username") })} onSave={(username) => (/^[a-z0-9_]{3,20}$/.test(username) && !RESERVED_USERNAMES.has(username) ? set({ username }) : showToast(t("Usernames are 3 to 20 letters, numbers or _")))} />
      <div><Save label={t("Biography")} area max={600} value={me.bio} placeholder={t("What you're known for, how long you've been cutting, what people should know")} onSave={(bio) => set({ bio })} />
        <WriteForMe title={t("Biography")} max={600} draft={(w, n) => draftBio(factsOf(b, me, specialtyName), w, n)} onUse={(bio) => void set({ bio })} /></div>
      <Save label={t("Years of experience")} inputMode="numeric" max={2} clean={(v) => v.replace(/\D/g, "")} value={b.years == null ? "" : String(b.years)} onSave={(v) => save({ years: v === "" ? "" : Math.min(Number(v), 70) })} />
      <Picks label={t("Specialties, up to 6")} options={SPECIALTIES.map(([k]) => [k, specialtyName(k)])} value={known} onChange={(specialties) => { if (specialties.length > 6) return showToast(t("Pick up to {n}", { n: 6 })); setKnown(specialties); void save({ specialties }); }} />
      <p className="px-4 pt-3 text-headline">{t("Social links, optional")}</p>
      {SOCIAL.map(([k, name, host]) => <Save key={k} label={t(name)} value={me.links[k] ?? ""} max={200} placeholder={host ? `${host}you` : "yoursite.com"} onSave={(v) => { const x = v.trim(); return set({ links: { ...me.links, [k]: host && x && !x.includes(".com") ? host + x.replace(/^@/, "") : x } }); }} />)}
    </div>
  );
}

function Picks({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) {
  return <div role="group" aria-label={label}><p className="px-4 pb-2 text-subhead text-muted">{label}</p><div className="flex flex-wrap gap-2">{options.map(([v, l]) => { const on = value.includes(v); return <button key={v} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])} className={on ? "pick-on" : "pick"}>{l}</button>; })}</div></div>;
}

const MILES = [5, 10, 15, 20, 30, 50];
export function PlaceEditor({ e }: { e: Editor }) {
  const { showToast } = useApp(), { b, save } = e;
  /** The city gives a rough spot on the map; the street address, when it can be found, the exact one. */
  const locate = async (street: string, p?: Place) => {
    const city = p?.city ?? b.city, state = p?.state ?? b.state;
    let at = p ? { lat: p.lat, lng: p.lng } : null;
    if (street && city) {
      const r = await fetch(`/api/geo?kind=address&q=${encodeURIComponent([street, city, state].filter(Boolean).join(", "))}`).then((x) => x.json()).catch(() => null) as { places?: Place[] } | null;
      const hit = r?.places?.find((x) => x.street && x.city?.toLowerCase() === city.toLowerCase()); if (hit) at = { lat: hit.lat, lng: hit.lng };
    }
    await save({ address: street, ...(p ? { city: p.city, state: p.state } : {}), ...(at ?? {}) });
  };
  const about: Record<PlaceType, string> = { shop: t("Clients come to your shop. Everyone can see the address."), studio: t("Clients come to you. They see your city, and the address once their appointment is confirmed."), mobile: t("You go to the client. They see your city and how far you travel.") };
  const mobile = b.place === "mobile";
  return (
    <div className={box}>
      <div><Segmented label={t("Location type")} value={b.place ?? ("" as PlaceType)} onChange={(place) => void save({ place, ...(place === "mobile" && !b.travelMiles ? { travelMiles: 10 } : {}) })} options={PLACES.map(([k]) => ({ value: k, label: placeName(k) }))} />
        <p className="px-4 pt-2 text-footnote text-muted">{b.place ? about[b.place] : t("Choose one. You can change it any time.")}</p></div>
      {b.place && <>
        <Save label={b.place === "shop" ? t("Business name") : t("Business name, optional")} value={b.shopName ?? ""} max={80} onSave={(shopName) => save({ shopName })} />
        {!mobile && <Save label={t("Street address")} value={b.address ?? ""} max={160} placeholder="1200 W Colonial Dr, Suite 4" onSave={(v) => locate(v)} />}
        <div><p className="px-4 pb-2 text-subhead text-muted">{mobile ? t("City you start from") : t("City")}</p><LocationInput label={t("City")} placeholder="Orlando" value={[b.city, b.state].filter(Boolean).join(", ")} onPick={(p) => { if (!p.city) return showToast(t("Pick a city from the list")); void locate(mobile ? "" : b.address ?? "", p); }} onError={showToast} /></div>
        {!mobile && <Save label={t("Additional directions, optional")} area max={300} value={b.directions} placeholder={t("Parking, which door, what floor")} hint={b.place === "studio" ? t("Shown with the address, once an appointment is confirmed.") : undefined} onSave={(directions) => save({ directions })} />}
        {mobile && <div role="group" aria-label={t("How far you travel")}><p className="px-4 pb-2 text-subhead text-muted">{t("How far you travel")}</p><div className="flex flex-wrap gap-2">{MILES.map((n) => <button key={n} type="button" aria-pressed={b.travelMiles === n} onClick={() => void save({ travelMiles: n })} className={b.travelMiles === n ? "pick-on" : "pick"}>{far(n)}</button>)}</div>
          <p className="px-4 pt-3 text-footnote text-muted">{b.state === "FL" ? t("Florida lets licensed barbers shampoo, cut and style hair outside a shop. Other services may have to be done in a registered shop.") : t("Check your state's rules for cutting hair outside a shop.")}</p></div>}
      </>}
    </div>
  );
}

export function ServicesEditor({ e }: { e: Editor }) {
  const [edit, setEdit] = useState<Partial<Service> | null>(null), { b, run } = e;
  const left = STARTERS.filter((s) => !b.services.some((x) => offerOf(x.name) === s.name));
  return (
    <>
      <Group footer={b.services.length ? undefined : t("Add what you offer, with your price and how long it takes.")}>
        {b.services.map((s) => <Row key={s.id} icon={s.photoUrl ? <img src={s.photoUrl} alt="" className="h-9 w-9 rounded-[10px] object-cover" /> : undefined} label={<span className={s.active ? "" : "text-muted"}>{offerName(s.name)}</span>} sub={[lengthText(s.minutes), categoryName(s.category), s.depositCents ? t("{amount} deposit", { amount: dollars(s.depositCents) }) : null, s.active ? null : t("Hidden")].filter(Boolean).join(" · ")} detail={<span className="tabular-nums">{dollars(s.priceCents)}</span>} onClick={() => setEdit(s)} chevron />)}
        <Row icon={<Plus className="h-6 w-6" />} label={t("Add a service")} onClick={() => setEdit({ category: "haircuts", minutes: 45, active: true })} />
      </Group>
      {left.length > 0 && b.services.length < 4 && <div className="px-4 pt-5"><p className="px-4 pb-2 text-subhead text-muted">{t("Quick add. Change the price after.")}</p><div className="flex flex-wrap gap-2">{left.map((s) => <button key={s.name} type="button" disabled={e.busy} onClick={() => void run(() => saveService({ ...s, name: t(s.name), description: "", active: true }))} className="pick">+ {t(s.name)} · {dollars(s.priceCents)}</button>)}</div></div>}
      {edit && <ServiceSheet s={edit} e={e} onClose={() => setEdit(null)} />}
    </>
  );
}
const LENGTHS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360];
function ServiceSheet({ s, e, onClose }: { s: Partial<Service>; e: Editor; onClose: () => void }) {
  const { showToast } = useApp();
  const [name, setName] = useState(s.name ?? ""), [desc, setDesc] = useState(s.description ?? ""), [category, setCategory] = useState<Category>(s.category ?? "haircuts"), [price, setPrice] = useState(s.priceCents ? String(s.priceCents / 100) : ""), [minutes, setMinutes] = useState(s.minutes ?? 45), [active, setActive] = useState(s.active !== false);
  const cents = Math.round(Number(price) * 100), first = !s.id ? e.b.deposit : !s.depositCents ? "none" : s.depositCents >= (s.priceCents ?? 0) ? "full" : "ten", [dep, setDep] = useState<"none" | "ten" | "full">(first);
  const { uploadPhoto } = useApp(), file = useRef<HTMLInputElement>(null), [photo, setPhoto] = useState(s.photoUrl ?? null), [sending, setSending] = useState(false);
  const save = async () => {
    if (!name.trim()) return showToast(t("Give the service a name"));
    if (!(cents >= 500 && cents <= 100000)) return showToast(t("Prices are $5 to $1,000"));
    if (await e.run(() => saveService({ id: s.id, name, description: desc, category, priceCents: cents, minutes, active, photoUrl: photo ?? "", depositCents: dep === "none" ? 0 : dep === "full" ? cents : Math.min(1000, cents) }), t("Saved"))) onClose();
  };
  return (
    <Sheet open onClose={onClose} title={s.id ? t("Edit service") : t("Add a service")}>
      <div className="space-y-4 px-4">
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Category")}</span><select value={category} onChange={(x) => { if (servicesIn(category).includes(offerOf(name))) setName(""); setCategory(x.target.value as Category); }} className="field">{CATEGORIES.map(([k]) => <option key={k} value={k}>{categoryName(k)}</option>)}</select></label>
        <div className="flex flex-wrap gap-2">{regularServicesIn(category).map((n) => <button key={n} type="button" aria-pressed={offerOf(name) === n} onClick={() => setName(t(n))} className={offerOf(name) === n ? "pick-on" : "pick"}>{t(n)}</button>)}</div>
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Other popular services")}</span>
          <select className="field" value={POPULAR_SERVICES.some(([n, k]) => k === category && n === offerOf(name)) ? offerOf(name) : ""} onChange={(e) => {
            const preset = POPULAR_SERVICES.find(([n]) => n === e.target.value);
            if (preset) { setName(t(preset[0])); setCategory(preset[1]); }
          }}>
            <option value="" disabled>{t("Choose")}</option>
            {POPULAR_SERVICES.map(([n]) => <option key={n} value={n}>{t(n)}</option>)}
          </select>
        </label>
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Name, or type your own")}</span><input value={name} onChange={(x) => setName(x.target.value.slice(0, 60))} className="field" /></label>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{t("Price")}</span><span className="field-box flex h-[50px] items-center gap-1 rounded-full glass-ctl px-4 text-body">$<input value={price} inputMode="decimal" onChange={(x) => setPrice(x.target.value.replace(/[^\d.]/g, "").slice(0, 7))} className="min-w-0 flex-1 bg-transparent outline-none" /></span></label>
          <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{t("Length")}</span><select value={minutes} onChange={(x) => setMinutes(Number(x.target.value))} className="field">{(LENGTHS.includes(minutes) ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => a - b)).map((m) => <option key={m} value={m}>{lengthText(m)}</option>)}</select></label>
        </div>
        <div><label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Description, optional")}</span><textarea rows={3} value={desc} onChange={(x) => setDesc(x.target.value.slice(0, 300))} className="field-area" /></label>
          <WriteForMe title={t("Description")} max={300} draft={(w, n) => draftService(name, category, lengthText(minutes), w, n)} onUse={setDesc} /></div>
        <div><p className="px-4 pb-2 text-subhead text-muted">{t("Deposit to book")}</p>
          <Segmented label={t("Deposit to book")} value={dep} onChange={setDep} options={[{ value: "none", label: t("None") }, { value: "ten", label: "$10" }, { value: "full", label: t("Full price") }]} />
          {dep !== "none" && !e.b.payouts && <p className="px-4 pt-2 text-footnote text-muted">{t("Starts once your payouts are set up. Until then, clients pay you in person.")}</p>}</div>
        <div className="flex items-center gap-3">
          {photo && <img src={photo} alt="" className="h-[72px] w-[72px] rounded-[18px] object-cover" />}
          <Button small variant="tinted" disabled={sending} onClick={() => file.current?.click()}><Camera className="h-5 w-5" />{sending ? t("One moment…") : photo ? t("Change photo") : t("Add a photo, optional")}</Button>
          {photo && <button type="button" onClick={() => setPhoto(null)} className="min-h-[44px] px-2 text-subhead text-muted">{t("Remove")}</button>}
          <input ref={file} type="file" accept="image/*" hidden onChange={async (x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) { setSending(true); const url = await uploadPhoto(f); if (url) setPhoto(url); setSending(false); } }} />
        </div>
        <div className="panel"><Row label={t("Show on your page")} right={<Switch label={t("Show on your page")} checked={active} onChange={setActive} />} /></div>
        <Button className="w-full" disabled={e.busy || sending} onClick={() => void save()}>{e.busy ? t("Saving…") : t("Save")}</Button>
        {s.id && <button type="button" disabled={e.busy} onClick={async () => { if (await e.run(() => removeService(s.id!), t("Removed"))) onClose(); }} className="min-h-[44px] w-full text-body text-danger">{t("Remove service")}</button>}
      </div>
    </Sheet>
  );
}

const WEEK = [...DAY_KEYS.slice(1), DAY_KEYS[0]];
export function HoursEditor({ e }: { e: Editor }) {
  const { b, save } = e;
  const set = (hours: Hours) => void save({ hours });
  const pick = (label: string, v: string, on: (x: string) => void, from = "00:00") => <select aria-label={label} value={v} onChange={(x) => on(x.target.value)} className="h-11 min-w-0 flex-1 appearance-none rounded-full glass-ctl px-2 text-center text-subhead outline-none">{HALF_HOURS.filter((h) => h >= from).map((h) => <option key={h} value={h}>{h === "24:00" ? t("Midnight") : clockText(h)}</option>)}</select>;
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
  const { uploadPhoto } = useApp(), { b, run } = e;
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(0), [open, setOpen] = useState<string | null>(null), [cut, setCut] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    const list = [...(files ?? [])].slice(0, 12); setBusy(list.length);
    for (const f of list) { const url = await uploadPhoto(f); if (url) await run(() => addPhoto(url)); setBusy((n) => n - 1); }
    setBusy(0);
  };
  const at = b.photos.findIndex((p) => p.id === open), chosen = b.photos[at], featured = b.photos.filter((p) => p.featured).length;
  /** Featured photos stay together at the front, so a photo only trades places inside its own group. */
  const canSwap = (to: number) => Boolean(chosen && b.photos[to] && Boolean(b.photos[to].featured) === Boolean(chosen.featured));
  const swap = (to: number) => { const ids = b.photos.map((p) => p.id); [ids[at], ids[to]] = [ids[to], ids[at]]; void run(() => orderPhotos(ids)); };
  const round = "pressable grid h-11 w-11 shrink-0 place-items-center rounded-full glass-ctl disabled:text-faint";
  return (
    <div className="px-4 pt-5">
      <p className="px-4 pb-3 text-subhead text-muted">{min && b.photos.length < 3 ? count(3 - b.photos.length, "Add {n} more photo. Only your own work.", "Add {n} more photos. Only your own work.") : t("Only your own work. Ask before you post someone's face.")} {b.photos.length > 0 && t("Tap a photo to describe it, feature it or change the order.")}</p>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        <button type="button" disabled={busy > 0} onClick={() => file.current?.click()} className="pressable grid aspect-[4/5] place-items-center rounded-[16px] glass-ctl text-center text-subhead"><span className="flex flex-col items-center gap-1"><Plus className="h-6 w-6" />{busy ? t("{n} left", { n: busy }) : t("Add photos")}</span></button>
        {b.photos.map((p, i) => <button key={p.id} type="button" onClick={() => setOpen(p.id)} aria-label={[i === 0 ? t("Cover photo") : p.featured ? t("Featured photo") : t("Photo"), p.caption].filter(Boolean).join(", ")} className="pressable relative aspect-[4/5] overflow-hidden rounded-[16px] bg-fill">
          <img src={p.url} alt="" className="h-full w-full object-cover" />{(i === 0 || p.featured) && <span className="glass-clear absolute bottom-2 left-2 rounded-full px-2.5 py-1 text-footnote">{i === 0 ? t("Cover") : t("Featured")}</span>}</button>)}
      </div>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(x) => { void add(x.target.files); x.target.value = ""; }} />
      <Sheet open={Boolean(chosen)} onClose={() => setOpen(null)} title={t("Photo")} detent="auto">{chosen && <div className="px-4">
        <img src={chosen.url} alt="" className="mx-auto max-h-[38dvh] rounded-card" />
        <div className="mt-3 flex items-center justify-between gap-3"><button type="button" aria-label={t("Move earlier")} disabled={e.busy || !canSwap(at - 1)} onClick={() => swap(at - 1)} className={round}><CaretLeft className="h-5 w-5" /></button><span className="text-subhead text-muted">{t("Photo {n} of {all}", { n: at + 1, all: b.photos.length })}</span><button type="button" aria-label={t("Move later")} disabled={e.busy || !canSwap(at + 1)} onClick={() => swap(at + 1)} className={round}><CaretRight className="h-5 w-5" /></button></div>
        <div className="mt-4"><Save key={chosen.id} label={t("Description, optional")} max={120} value={chosen.caption} placeholder={t("Low taper with a design")} onSave={(caption) => run(() => savePhoto(chosen.id, { caption }))} /></div>
        <div className="panel mt-4"><Row label={t("Feature this photo")} sub={t("Shown first. Up to 6.")} right={<Switch label={t("Feature this photo")} checked={Boolean(chosen.featured)} onChange={(on) => { if (!on || featured < 6) void run(() => savePhoto(chosen.id, { featured: on })); else e.say(t("You can feature up to 6 photos")); }} />} /></div>
        <Button variant="tinted" className="mt-4 w-full" disabled={e.busy} onClick={() => { setCut(chosen.url); setOpen(null); }}><CutOut className="h-5 w-5" />{t("Change the background")}</Button>
        <button type="button" disabled={e.busy} onClick={async () => { await run(() => removePhoto(chosen.id), t("Removed")); setOpen(null); }} className="mt-2 min-h-[44px] w-full text-body text-danger">{t("Remove photo")}</button></div>}</Sheet>
      {cut && <CutOutSheet url={cut} onClose={() => setCut(null)} onKeep={async (f) => { const url = await uploadPhoto(f); if (url && await run(() => addPhoto(url), t("Added as a new photo"))) setCut(null); }} />}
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

/** A row with a list to choose from. */
function Choose<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  const list = options.some(([n]) => n === value) ? options : [[value, String(value)] as [T, string], ...options];
  return <Row label={label} right={<Dropdown label={label} className="-my-1 max-w-[62%]" value={String(value)} onPick={(x) => onPick((typeof value === "number" ? Number(x) : x) as T)} options={list.map(([n, l]) => [String(n), l])} />} />;
}
const hoursBefore = (n: number): [number, string] => [n, count(n, "{n} hour before", "{n} hours before")];
const RULE_HOURS = [2, 6, 12, 24, 48];

/** Days, hours and breaks, then how soon and how far ahead people can book. */
export function AvailabilityEditor({ e }: { e: Editor }) {
  const { b, save } = e;
  return <>
    <HoursEditor e={e} />
    <Group footer={t("The buffer gives you time to clean up, or to travel.")}>
      <Choose label={t("Buffer between appointments")} value={b.bufferMin} options={[[0, t("None")], ...[5, 10, 15, 30, 45, 60].map((n): [number, string] => [n, lengthText(n)])]} onPick={(bufferMin) => void save({ bufferMin })} />
      <Choose label={t("How far ahead")} value={b.advanceDays} options={[[7, t("1 week")], [14, t("2 weeks")], [30, t("1 month")], [60, t("2 months")], [90, t("3 months")]]} onPick={(advanceDays) => void save({ advanceDays })} />
    </Group>
    <Group footer={b.sameDay ? undefined : t("The earliest anyone can book is tomorrow.")}>
      <Row label={t("Same-day appointments")} right={<Switch label={t("Same-day appointments")} checked={b.sameDay} onChange={(sameDay) => void save({ sameDay })} />} />
      <Choose label={t("Shortest notice")} value={b.noticeMin} options={[[0, t("None")], ...[30, 60, 120, 240, 720].map((n): [number, string] => [n, lengthText(n)]), [1440, t("1 day")], [2880, t("2 days")]]} onPick={(noticeMin) => void save({ noticeMin })} />
    </Group>
  </>;
}

/** How a booking is confirmed and paid, and the rules clients agree to. The database holds both sides to them. */
/** `part` shows half of it: how booking works, or the rules. */
export function BookingEditor({ e, part }: { e: Editor; part?: "booking" | "policies" }) {
  const { b, save } = e;
  const [pays, setPays] = useState(b.payMethods); useEffect(() => { setPays(b.payMethods); }, [b.payMethods.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    {part !== "policies" && <><div className="px-4 pt-7 lg:max-w-[680px]"><p className="px-4 pb-2 text-subhead text-muted">{t("Confirmation")}</p>
      <Segmented label={t("Confirmation")} value={b.instant ? "now" : "ask"} onChange={(v) => void save({ instant: v === "now" })} options={[{ value: "now", label: t("Instant") }, { value: "ask", label: t("I approve each one") }]} />
      <p className="px-4 pt-2 text-footnote text-muted">{b.instant ? t("Clients get the time right away.") : t("You accept or decline each request. The time is held while you decide.")}</p></div>
    <div className="px-4 pt-6 lg:max-w-[680px]"><Picks label={t("How clients can pay you in person")} options={PAY_METHODS.map(([k, n]) => [k, t(n)])} value={pays} onChange={(payMethods) => { setPays(payMethods); void save({ payMethods }); }} /></div>
    <div className="px-4 pt-6 lg:max-w-[680px]"><p className="px-4 pb-2 text-subhead text-muted">{t("Deposit to book")}</p>
      <Segmented label={t("Deposit to book")} value={b.deposit} onChange={(deposit) => void save({ deposit })} options={[{ value: "none", label: t("None") }, { value: "ten", label: "$10" }, { value: "full", label: t("Full price") }]} />
      <p className="px-4 pt-2 text-footnote text-muted">{b.deposit === "none" ? t("Clients pay everything in person.") : b.payouts ? t("Paid online when they book, for every service. You can change it for one service in Services.") : t("Paid online when they book. Starts once your payouts are set up. Until then, clients pay you in person.")}</p></div></>}
    {part !== "booking" && <Group header={t("Your policies")} footer={t("Clients see these before they book, and we apply them for both of you.")}>
      <Choose label={t("Free cancelling until")} value={b.cancelHours} options={RULE_HOURS.map(hoursBefore)} onPick={(cancelHours) => void save({ cancelHours })} />
      <Choose label={t("Rescheduling until")} value={b.moveHours} options={RULE_HOURS.map(hoursBefore)} onPick={(moveHours) => void save({ moveHours })} />
      <Choose label={t("Late clients: you wait")} value={b.lateMin} options={[5, 10, 15, 20, 30].map((n): [number, string] => [n, lengthText(n)])} onPick={(lateMin) => void save({ lateMin })} />
      <Choose label={t("Missed visit")} value={b.noShow} options={[["keep", t("I keep the deposit")], ["refund", t("I give it back")]]} onPick={(noShow) => void save({ noShow })} />
    </Group>}
  </>;
}

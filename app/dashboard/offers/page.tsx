"use client";
import { useCallback, useEffect, useState } from "react";
import { centsOf } from "@/components/gift-cards";
import { Button, Empty, Group, LoadError, Row, Segmented, Sheet, Skeleton, Switch } from "@/components/ui";
import type { MyBarber } from "@/lib/barbers";
import { offerName } from "@/lib/barbers";
import { dollars, shortDate } from "@/lib/format";
import { count, dateIn, t } from "@/lib/i18n";
import { dealLine, myOffers, offText, removeOffer, saveOffer, sendOffer, type MyOffer, type MyOffers } from "@/lib/offers";
import { useApp } from "@/lib/store";
import { useMyBarber } from "@/lib/use-my-barber";

/** Offers a barber makes: what's off, on what, until when. The best one comes off by itself when someone books. */
export default function Offers() {
  const { showToast } = useApp(), { b, failed: noPage, load: loadPage } = useMyBarber();
  const [o, setO] = useState<MyOffers | null>(null), [failed, setFailed] = useState(false), [edit, setEdit] = useState<MyOffer | "new" | null>(null), [send, setSend] = useState<MyOffer | null>(null), [busy, setBusy] = useState(false);
  const load = useCallback(() => { setFailed(false); myOffers().then(setO).catch(() => setFailed(true)); }, []);
  const mine = Boolean(b); useEffect(() => { if (mine) load(); }, [mine, load]);
  if (failed || noPage) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => { load(); void loadPage(); }} />;
  if (b === null) return <Empty page title={t("This is for barbers")} text={t("Start your barber application first.")} />;
  if (!b || !o) return <div className="px-4"><Skeleton className="h-[90px]" /><Skeleton className="mt-4 h-[220px]" /></div>;
  const today = dateIn(new Date(), b.timezone), over = (x: MyOffer) => Boolean(x.endsOn && x.endsOn < today), run = async (f: () => Promise<MyOffers>, said?: string) => { setBusy(true); try { setO(await f()); if (said) showToast(said); return true; } catch (e) { showToast((e as Error).message); return false; } finally { setBusy(false); } };
  const wait = o.nextSend && Date.parse(o.nextSend) > Date.now() ? shortDate(o.nextSend) : null;
  return <>
    <h1 className="sr-only">{t("Offers")}</h1>
    <div className="px-4"><Button className="w-full" onClick={() => setEdit("new")}>{t("New offer")}</Button></div>
    {o.list.length ? o.list.map((x) => <Group key={x.id} footer={x.sentAt ? count(x.sentTo, "Sent to {n} client", "Sent to {n} clients") + `, ${shortDate(x.sentAt)}` : undefined}>
      <Row label={x.name} sub={`${offText(x, dollars)} · ${over(x) ? t("Ended") : dealLine(x, b.services, today)}`} onClick={() => setEdit(x)} chevron />
      {!over(x) && <Row label={t("On")} right={<Switch label={`${x.name}: ${t("On")}`} checked={x.active} disabled={busy} onChange={(active) => void run(() => saveOffer({ id: x.id, active }))} />} />}
      {!over(x) && x.active && !x.sentAt && !x.firstVisit && <Row label={t("Send to clients")} sub={!o.reach ? t("None of your clients asked for offers yet") : wait ? t("You can send one offer a week. Next: {day}.", { day: wait }) : count(o.reach, "{n} client asked for offers", "{n} clients asked for offers")} onClick={o.reach && !wait ? () => setSend(x) : undefined} chevron={Boolean(o.reach && !wait)} />}
    </Group>) : <Empty title={t("No offers yet")} text={t("Make one for slow days or new clients. It shows on your page and comes off the price when they book.")} />}
    <p className="px-8 pt-6 text-footnote text-muted">{t("Offers don't add up: a client gets the one that takes the most off. Only clients who turned on Promotional offers get one sent.")}</p>
    <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? t("New offer") : t("Offer")}>{edit && <OfferForm key={edit === "new" ? "new" : edit.id} b={b} x={edit === "new" ? null : edit} today={today} busy={busy} onSave={async (p) => { if (await run(() => saveOffer(p), t("Saved"))) setEdit(null); }} onRemove={async (id) => { if (await run(() => removeOffer(id), t("Offer removed"))) setEdit(null); }} />}</Sheet>
    <Sheet open={send !== null} onClose={() => setSend(null)} title={t("Send to clients")} detent="auto">{send && <div className="px-4"><p className="px-4 text-body">{count(o.reach, "{n} client gets a notification with this offer.", "{n} clients get a notification with this offer.")} {t("You can send one offer a week, and each offer once.")}</p><Button className="mt-4 w-full" disabled={busy} onClick={() => void run(() => sendOffer(send.id), t("Sent")).then(() => setSend(null))}>{busy ? t("Sending…") : t("Send")}</Button></div>}</Sheet>
  </>;
}

function OfferForm({ b, x, today, busy, onSave, onRemove }: { b: MyBarber; x: MyOffer | null; today: string; busy: boolean; onSave: (p: Parameters<typeof saveOffer>[0]) => void; onRemove: (id: string) => void }) {
  const [name, setName] = useState(x?.name ?? ""), [kind, setKind] = useState<MyOffer["kind"]>(x?.kind ?? "percent"), [value, setValue] = useState(x ? String(x.kind === "percent" ? x.value : x.value / 100) : "10");
  const [picked, setPicked] = useState<string[]>(x?.serviceIds ?? []), [from, setFrom] = useState(x?.startsOn ?? today), [to, setTo] = useState(x?.endsOn ?? ""), [isNew, setNew] = useState(x?.firstVisit ?? false);
  const n = kind === "percent" ? (/^\d+$/.test(value) ? Number(value) : null) : centsOf(value), ok = name.trim().length > 1 && n !== null && (kind === "percent" ? n >= 5 && n <= 90 : n >= 100 && n <= 50000) && (!to || to >= from);
  const label = (s: string) => <span className="block px-4 pb-2 text-subhead text-muted">{s}</span>;
  return <form className="space-y-5 px-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...(x ? { id: x.id } : {}), name: name.trim(), kind, value: n!, serviceIds: picked, startsOn: from, endsOn: to || null, firstVisit: isNew }); }}>
    <label className="block">{label(t("Name"))}<input value={name} maxLength={60} placeholder={t("Slow Tuesday")} onChange={(e) => setName(e.target.value)} className="field" /></label>
    <div><Segmented label={t("Kind of offer")} value={kind} onChange={(k) => { setKind(k); setValue(k === "percent" ? "10" : "5"); }} options={[{ value: "percent", label: t("Percent off") }, { value: "amount", label: t("Dollars off") }]} />
      <input inputMode="decimal" aria-label={kind === "percent" ? t("Percent off") : t("Dollars off")} value={value} onChange={(e) => setValue(e.target.value.replace(kind === "percent" ? /\D/g : /[^\d.]/g, "").slice(0, 6))} className="field mt-2.5 tabular-nums" /><p className="px-4 pt-1.5 text-footnote text-muted">{kind === "percent" ? t("From 5 to 90 percent.") : t("From $1 to $500, never more than the price.")}</p></div>
    <Group className="!px-0 !pt-0" header={t("For")}><Row label={t("New clients only")} sub={t("Their first visit with you")} right={<Switch label={t("New clients only")} checked={isNew} onChange={setNew} />} /></Group>
    <div role="group" aria-label={t("Services")}>{label(t("Services"))}<div className="flex flex-wrap gap-2"><button type="button" aria-pressed={!picked.length} onClick={() => setPicked([])} className={`pick ${picked.length ? "" : "pick-on"}`}>{t("All services")}</button>{b.services.filter((s) => s.active).map((s) => { const on = picked.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((i) => i !== s.id) : [...picked, s.id])} className={`pick ${on ? "pick-on" : ""}`}>{offerName(s.name)}</button>; })}</div></div>
    <div className="grid grid-cols-2 gap-2.5"><label className="block min-w-0">{label(t("First day"))}<input type="date" value={from} onChange={(e) => setFrom(e.target.value || today)} className="field min-w-0" /></label><label className="block min-w-0">{label(t("Last day, optional"))}<input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} className="field min-w-0" /></label></div>
    <p className="px-4 !mt-2 text-footnote text-muted">{t("The day of the appointment has to be inside these dates.")}</p>
    <Button type="submit" className="w-full" disabled={busy || !ok}>{busy ? t("Saving…") : t("Save")}</Button>
    {x && <Button variant="tinted" className="!mt-2.5 w-full" disabled={busy} onClick={() => onRemove(x.id)}>{t("Remove offer")}</Button>}
  </form>;
}

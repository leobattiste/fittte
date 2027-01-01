"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { centsOf } from "@/components/gift-cards";
import { planServices } from "@/components/subscriptions";
import { Button, Empty, Group, linkButton, LoadError, Row, Sheet, Skeleton, Switch } from "@/components/ui";
import { offerName, type MyBarber } from "@/lib/barbers";
import { dollars, shortDate } from "@/lib/format";
import { count, t } from "@/lib/i18n";
import { subAction } from "@/lib/pay";
import { myClientPlans, removeClientPlan, saveClientPlan, SUB_MAX, SUB_MIN, SUB_VISITS, subState, visitsText, type ClientPlan, type ClientSub, type MyClientPlans, type PlanPatch } from "@/lib/subs";
import { useApp } from "@/lib/store";
import { useMyBarber } from "@/lib/use-my-barber";

/** Subscriptions a barber sells to clients, and who pays for one. */
export default function ClientSubscriptions() {
  const { showToast } = useApp(), { b, failed: noPage, load: loadPage } = useMyBarber();
  const [o, setO] = useState<MyClientPlans | null>(null), [failed, setFailed] = useState(false), [edit, setEdit] = useState<ClientPlan | "new" | null>(null), [open, setOpen] = useState<string | null>(null), [ask, setAsk] = useState<"stop" | "end" | null>(null), [busy, setBusy] = useState(false);
  const load = useCallback(() => { setFailed(false); return myClientPlans().then(setO).catch(() => setFailed(true)); }, []);
  const mine = Boolean(b); useEffect(() => { if (mine) void load(); }, [mine, load]);
  if (failed || noPage) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => { void load(); void loadPage(); }} />;
  if (b === null) return <Empty page title={t("This is for barbers")} text={t("Start your barber application first.")} />;
  if (!b || !o) return <div className="px-4"><Skeleton className="h-[90px]" /><Skeleton className="mt-4 h-[220px]" /></div>;
  const save = async (f: () => Promise<MyClientPlans>, said?: string) => { setBusy(true); try { setO(await f()); if (said) showToast(said); return true; } catch (e) { showToast((e as Error).message); return false; } finally { setBusy(false); } };
  const act = async (f: () => Promise<unknown>, said: string) => { setBusy(true); try { await f(); showToast(said); setOpen(null); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); setAsk(null); await load(); } };
  const on = o.subs.filter((s) => s.status !== "ended"), past = o.subs.filter((s) => s.status === "ended"), s = o.subs.find((x) => x.id === open), monthly = on.filter((x) => x.status === "active" && !x.ending).reduce((n, x) => n + x.priceCents, 0);
  const row = (x: ClientSub) => <Row key={x.id} label={x.peer.name} sub={`${x.name} · ${subState(x, shortDate)}`} detail={<span className="tabular-nums">{dollars(x.priceCents)}</span>} onClick={() => { setAsk(null); setOpen(x.id); }} chevron />;
  return <>
    <h1 className="sr-only">{t("Client subscriptions")}</h1>
    {!o.payouts && <Group className="!pt-0" footer={t("Set up payouts first, so the money reaches your bank")}><Row label={t("Payouts")} sub={t("Set up")} href="/dashboard/payouts" /></Group>}
    {o.payouts && <div className="px-4"><Button className="w-full" onClick={() => setEdit("new")}>{t("New subscription")}</Button></div>}
    {o.plans.length ? o.plans.map((p) => <Group key={p.id} footer={p.people ? count(p.people, "{n} client has it", "{n} clients have it") : undefined}>
      <Row label={p.name} sub={`${t("{price} a month", { price: dollars(p.priceCents) })} · ${visitsText(p.visits)} · ${planServices(p, b) || t("No services left. Pick new ones.")}`} onClick={() => setEdit(p)} chevron />
      <Row label={t("On your page")} right={<Switch label={`${p.name}: ${t("On your page")}`} checked={p.active} disabled={busy} onChange={(active) => void save(() => saveClientPlan({ id: p.id, active }))} />} /></Group>)
      : <Empty title={t("No subscriptions yet")} text={t("Regulars pay one price a month for a number of visits. It shows on your page, and they book as usual.")} />}
    {on.length > 0 && <Group header={t("Subscribers")} footer={monthly ? t("{amount} a month, before Stripe's fees.", { amount: dollars(monthly) }) : undefined}>{on.map(row)}</Group>}
    {past.length > 0 && <Group header={t("Ended")}>{past.map(row)}</Group>}
    <p className="px-8 pt-6 text-footnote text-muted">{t("The money goes to your balance each month, less Stripe's fees, 3.6% + 30¢. We take nothing.")}</p>
    <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? t("New subscription") : t("Subscription")}>{edit && <PlanForm key={edit === "new" ? "new" : edit.id} b={b} x={edit === "new" ? null : edit} busy={busy} onSave={async (p) => { if (await save(() => saveClientPlan(p), t("Saved"))) setEdit(null); }} onRemove={async (id) => { if (await save(() => removeClientPlan(id), t("Subscription removed"))) setEdit(null); }} />}</Sheet>
    <Sheet open={Boolean(s)} onClose={() => { setOpen(null); setAsk(null); }} title={s?.peer.name ?? ""} detent="auto">{s && <>
      <Group className="!pt-0"><Row label={s.name} detail={<span className="tabular-nums">{t("{price} a month", { price: dollars(s.priceCents) })}</span>} />
        {s.status !== "ended" && <Row label={t("Visits left this month")} detail={<span className="tabular-nums">{t("{n} of {total}", { n: Math.min(s.visitsLeft, s.visits), total: s.visits })}</span>} />}
        <Row label={t("Since")} detail={shortDate(s.startedAt)} /><Row label={t("Status")} sub={subState(s, shortDate)} /></Group>
      {ask ? <div className="px-4 pt-5"><p className="px-4 text-body">{ask === "stop" ? t("{name} keeps it until {day}, and isn't charged again. They can subscribe again later if you still offer it.", { name: s.peer.name, day: shortDate(s.paidUntil) })
          : s.status === "active" ? t("It stops right away, and this month's {amount} goes back to {name}'s card. Stripe keeps its fee.", { amount: dollars(s.priceCents), name: s.peer.name }) : t("It stops right away, and {name} isn't charged again.", { name: s.peer.name })}</p>
          <Button variant="danger" className="mt-4 w-full" disabled={busy} onClick={() => void act(() => subAction(ask, { id: s.id }), ask === "stop" ? t("It won't renew") : t("Subscription ended"))}>{busy ? t("One moment…") : ask === "stop" ? t("Stop renewing") : s.status === "active" ? t("End and refund {amount}", { amount: dollars(s.priceCents) }) : t("End now")}</Button>
          <Button variant="tinted" className="mt-2.5 w-full" onClick={() => setAsk(null)}>{t("Go back")}</Button></div>
        : <><div className="px-4 pt-5">{s.peer.id && <Link href={`/messages/new?to=${s.peer.id}`} className={`${linkButton.tinted} w-full`}>{t("Message")}</Link>}</div>
          {s.status !== "ended" && <Group>{!s.ending && <Row label={t("Stop renewing")} onClick={() => setAsk("stop")} />}<Row destructive label={s.status === "active" ? t("End now and refund this month") : t("End now")} onClick={() => setAsk("end")} /></Group>}</>}
    </>}</Sheet>
  </>;
}

function PlanForm({ b, x, busy, onSave, onRemove }: { b: MyBarber; x: ClientPlan | null; busy: boolean; onSave: (p: PlanPatch) => void; onRemove: (id: string) => void }) {
  const live = b.services.filter((s) => s.active), [name, setName] = useState(x?.name ?? ""), [price, setPrice] = useState(x ? String(x.priceCents / 100) : ""), [visits, setVisits] = useState(x?.visits ?? 2), [picked, setPicked] = useState<string[]>(x ? x.serviceIds.filter((id) => live.some((s) => s.id === id)) : []);
  const cents = centsOf(price), ok = name.trim().length > 1 && cents !== null && cents >= SUB_MIN && cents <= SUB_MAX && picked.length > 0, usual = live.filter((s) => picked.includes(s.id)).reduce((n, s) => n + s.priceCents, 0) * visits;
  const label = (s: string) => <span className="block px-4 pb-2 text-subhead text-muted">{s}</span>;
  return <form className="space-y-5 px-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...(x ? { id: x.id } : {}), name: name.trim(), priceCents: cents!, visits, serviceIds: picked }); }}>
    <label className="block">{label(t("Name"))}<input value={name} maxLength={60} placeholder={t("Two cuts a month")} onChange={(e) => setName(e.target.value)} className="field" /></label>
    <div role="group" aria-label={t("Services")}>{label(t("Services"))}<div className="flex flex-wrap gap-2">{live.map((s) => { const on = picked.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((i) => i !== s.id) : [...picked, s.id])} className={`pick ${on ? "pick-on" : ""}`}>{offerName(s.name)}</button>; })}</div><p className="px-4 pt-2 text-footnote text-muted">{t("One visit can include all of these.")}</p></div>
    <div role="group" aria-label={t("Visits a month")}>{label(t("Visits a month"))}<div className="flex flex-wrap gap-2">{SUB_VISITS.map((n) => <button key={n} type="button" aria-pressed={visits === n} onClick={() => setVisits(n)} className={`pick tabular-nums ${visits === n ? "pick-on" : ""}`}>{n}</button>)}</div></div>
    <label className="block">{label(t("Price a month"))}<input inputMode="decimal" value={price} placeholder="$60" onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, "").slice(0, 7))} className="field tabular-nums" /><span className="block px-4 pt-1.5 text-footnote text-muted">{usual > 0 ? t("At your usual prices, up to {amount}.", { amount: dollars(usual) }) : t("From {min} to {max}.", { min: dollars(SUB_MIN), max: dollars(SUB_MAX) })}</span></label>
    {x && <p className="px-4 text-footnote text-muted">{t("Changes are for new subscribers. Clients who have it keep the price, visits and services they signed up for.")}</p>}
    <Button type="submit" className="w-full" disabled={busy || !ok}>{busy ? t("Saving…") : t("Save")}</Button>
    {x && <Button variant="tinted" className="!mt-2.5 w-full" disabled={busy} onClick={() => onRemove(x.id)}>{t("Remove subscription")}</Button>}
  </form>;
}

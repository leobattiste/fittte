"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { offerName, type BarberDetail } from "@/lib/barbers";
import { dollars, shortDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { bookHref } from "@/lib/links";
import { subAction, type SubStart } from "@/lib/pay";
import { mySubs, subLeft, subRuns, subState, subTerms, visitsText, type ClientPlan, type ClientSub } from "@/lib/subs";
import { useApp } from "@/lib/store";
import { CheckoutForm, InAppCheckout, type CheckoutSession } from "./in-app-checkout";
import { Button, Empty, Group, linkButton, LoadError, Row, Sheet, Skeleton } from "./ui";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const perMonth = (cents: number) => <span className="tabular-nums">{t("{price} a month", { price: dollars(cents) })}</span>;
export const planServices = (p: Pick<ClientPlan, "serviceIds">, b: Pick<BarberDetail, "services">) => b.services.filter((s) => p.serviceIds.includes(s.id)).map((s) => offerName(s.name)).join(", ");

/** The Subscriptions tab on a barber's page: the subscriptions they sell, or the one this person has. Subscribing happens in the sheet. */
export function PlansHere({ b, mine, onChange }: { b: BarberDetail; mine: boolean; onChange: () => void }) {
  const { requireAccount, showToast } = useApp(), [open, setOpen] = useState<ClientPlan | null>(null), [form, setForm] = useState<(SubStart & CheckoutSession) | null>(null), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const close = () => { setOpen(null); setForm(null); setWrong(null); };
  if (b.sub) return <Group className="!pt-4" header={t("Your subscription")}><Row label={b.sub.name} sub={subRuns(b.sub) ? `${subLeft(b.sub)} · ${subState(b.sub, shortDate)}` : subState(b.sub, shortDate)} href="/settings/subscriptions" /></Group>;
  if (!b.plans?.length) return null;
  const subscribed = () => { close(); showToast(t("You're subscribed")); onChange(); };
  const start = async () => {
    if (!open || !requireAccount()) return;
    setBusy(true); setWrong(null);
    try { const r = await subAction("start", { plan: open.id }); if (r.done) subscribed(); else setForm(r as SubStart & CheckoutSession); } catch (e) { setWrong((e as Error).message); } finally { setBusy(false); }
  };
  // Stripe says it's done a moment before the first payment settles, so ask a few times. Its own message to our server saves it too.
  const paid = async () => {
    const f = form!; await wait(900);
    for (let i = 0; i < 6; i++) {
      try { if ((await subAction("finish", { id: f.id, session: f.session })).done) return subscribed(); }
      catch (e) { setForm(null); setWrong((e as Error).message); return; }
      await wait(1500);
    }
    close(); showToast(t("It shows up in a moment.")); onChange();
  };
  return <>
    <Group className="!pt-4">{b.plans.map((p) => <Row key={p.id} label={p.name} sub={`${visitsText(p.visits)} · ${planServices(p, b)}`} detail={perMonth(p.priceCents)} onClick={mine ? undefined : () => setOpen(p)} chevron={!mine} />)}</Group>
    <Sheet open={open !== null} onClose={close} title={open?.name ?? ""} detent={form ? "large" : "auto"}>{open && (form ? <div className="px-3 pb-6"><CheckoutForm session={form} onComplete={() => void paid()} /></div> : <>
      <Group className="!pt-0">
        <Row label={t("Price")} detail={perMonth(open.priceCents)} /><Row label={t("Visits")} detail={visitsText(open.visits)} />
        <Row label={t("Covers")} sub={planServices(open, b)} /></Group>
      <div className="px-8 pt-4 text-footnote text-muted"><p>{t("Visits you don't use don't move to the next month. If you cancel a visit too late, it counts as used.")} {b.noShow === "keep" && t("So does one you miss.")} {t("The money goes straight to {name}.", { name: b.name })}</p><p className="pt-2">{subTerms(open, dollars)}</p></div>
      {wrong && <p role="alert" className="note-warn mx-4 mt-4 text-subhead">{wrong}</p>}
      <div className="px-4 pt-5"><Button className="w-full tabular-nums" disabled={busy} onClick={() => void start()}>{busy ? t("One moment…") : t("Subscribe for {price} a month", { price: dollars(open.priceCents) })}</Button></div></>)}</Sheet>
  </>;
}

interface Bill { id: string; at: string; cents: number; url: string | null }
/** Settings, Payments, Subscriptions: what they pay barbers every month, and everything they can do about it. */
export function MySubscriptions() {
  const { signedIn, showToast } = useApp(), [list, setList] = useState<ClientSub[] | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState<string | null>(null), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [form, setForm] = useState<(SubStart & CheckoutSession) | null>(null), [bills, setBills] = useState<Bill[]>([]);
  const load = useCallback(() => { setFailed(false); return mySubs().then(setList).catch(() => setFailed(true)); }, []);
  useEffect(() => { if (signedIn) void load(); }, [signedIn, load]);
  useEffect(() => { setBills([]); setAsk(false); if (!open) return; let on = true; void subAction<{ receipts: Bill[] }>("receipts", { id: open }).then((r) => { if (on) setBills(r.receipts); }).catch(() => {}); return () => { on = false; }; }, [open]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => void load()} />;
  if (!list) return <div className="px-4 pt-3" aria-busy="true" aria-label={t("Loading")}><Skeleton className="h-[140px]" /></div>;
  if (!list.length) return <Empty title={t("No subscriptions yet")} text={t("Some barbers offer a number of visits for one price a month. You'll see it on their page.")} action={<Link href="/barbers" className={linkButton.tinted}>{t("Find a barber")}</Link>} />;
  const s = list.find((x) => x.id === open), now = list.filter((x) => x.status !== "ended"), past = list.filter((x) => x.status === "ended");
  const run = async (f: () => Promise<unknown>, said?: string) => { setBusy(true); try { await f(); if (said) showToast(said); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); setAsk(false); await load(); } };
  const row = (x: ClientSub) => <Row key={x.id} label={x.peer.name} sub={<>{x.name} · {subState(x, shortDate)}{subRuns(x) ? <><br />{subLeft(x)}</> : null}</>} detail={<span className="tabular-nums">{dollars(x.priceCents)}</span>} onClick={() => setOpen(x.id)} chevron />;
  const card = () => run(async () => setForm(await subAction("card", { id: s!.id }) as SubStart & CheckoutSession));
  return <>
    {now.length > 0 && <Group className="!pt-1">{now.map(row)}</Group>}
    {past.length > 0 && <Group header={t("Ended")} className={now.length ? undefined : "!pt-1"}>{past.map(row)}</Group>}
    <Sheet open={Boolean(s) && !form} onClose={() => setOpen(null)} title={s?.name ?? ""} detent="auto">{s && <>
      {s.status === "past_due" && <p className="note-warn mx-4 mb-4 text-subhead" role="alert">{t("The last payment didn't go through. Update your card to keep using it.")}</p>}
      <Group className="!pt-0">
        <Row label={s.peer.name} href={s.peer.username || s.peer.id ? `/@${s.peer.username ?? s.peer.id}` : undefined} /><Row label={t("Price")} detail={perMonth(s.priceCents)} />
        {s.status !== "ended" && <Row label={t("Visits left this month")} detail={<span className="tabular-nums">{t("{n} of {total}", { n: Math.min(s.visitsLeft, s.visits), total: s.visits })}</span>} />}
        {s.services.length > 0 && <Row label={t("Covers")} sub={s.services.map(offerName).join(", ")} />}
        {s.status !== "past_due" && <Row label={s.status === "ended" ? t("Ended") : s.ending ? t("Ends") : t("Renews")} detail={shortDate(s.status === "ended" ? s.endedAt ?? s.paidUntil : s.paidUntil)} />}</Group>
      {s.status !== "ended" && !ask && <>
        {subRuns(s) && s.visitsLeft > 0 && s.peer.id && <div className="px-4 pt-5"><Link href={bookHref(s.peer)} className={`${linkButton.filled} w-full`}>{t("Book")}</Link></div>}
        <Group><Row label={t("Update card")} onClick={() => { if (!busy) void card(); }} chevron />
          {!s.ending ? <Row destructive label={t("Cancel subscription")} onClick={() => setAsk(true)} /> : s.canKeep && <Row label={t("Keep my subscription")} onClick={() => { if (!busy) void run(() => subAction("keep", { id: s.id }), t("Your subscription stays on")); }} />}</Group></>}
      {ask && <div className="px-4 pt-5"><p className="px-4 text-body">{t("You can use it until {day}. After that it ends, and you aren't charged again.", { day: shortDate(s.paidUntil) })}</p>
        <Button variant="danger" className="mt-4 w-full" disabled={busy} onClick={() => void run(() => subAction("cancel", { id: s.id }), t("Your subscription won't renew"))}>{busy ? t("One moment…") : t("Cancel subscription")}</Button>
        <Button variant="tinted" className="mt-2.5 w-full" onClick={() => setAsk(false)}>{t("Keep my subscription")}</Button></div>}
      {bills.length > 0 && !ask && <Group header={t("Receipts")}>{bills.map((r) => <Row key={r.id} label={shortDate(r.at)} detail={<span className="tabular-nums">{dollars(r.cents)}</span>} href={r.url ?? undefined} />)}</Group>}
      <p className="px-8 pt-4 text-footnote text-muted">{t("For a refund, ask {name}: they have the money.", { name: s.peer.name })}</p>
    </>}</Sheet>
    <InAppCheckout session={form} title={t("Update card")} onClose={() => { setForm(null); void load(); }} onComplete={() => { const f = form!; setTimeout(() => { setForm(null); void run(() => subAction("finish_card", { id: f.id, session: f.session }), t("Card updated")); }, 900); }} />
  </>;
}

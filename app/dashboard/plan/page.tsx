"use client";
import { useEffect, useState } from "react";
import { InAppCheckout, type CheckoutSession } from "@/components/in-app-checkout";
import { PlanPicker, planTerms } from "@/components/plan-picker";
import { Button, Empty, Group, LoadError, Row, Sheet, Skeleton } from "@/components/ui";
import { dollars, shortDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { planAction } from "@/lib/pay";
import { currentPlanPrice, PLANS, planRuns, type Every } from "@/lib/plans";
import { useApp } from "@/lib/store";
import { useMyBarber } from "@/lib/use-my-barber";

type Receipt = { id: string; at: string; cents: number; url: string | null };
/** A barber's plan: what they pay, when, and every way to change it, without leaving Haircutte. */
export default function PlanPage() {
  const { showToast } = useApp(), { b, failed, load } = useMyBarber();
  const [busy, setBusy] = useState(false), [pick, setPick] = useState<Every>("month"), [ask, setAsk] = useState<null | "switch" | "cancel">(null);
  const [checkout, setCheckout] = useState<(CheckoutSession & { session?: string; card?: boolean }) | null>(null), [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const has = Boolean(b?.plan.every && b.plan.provider !== "apple");
  useEffect(() => { if (has) void planAction<{ receipts: Receipt[] }>("receipts").then((r) => setReceipts(r.receipts)).catch(() => {}); }, [has]);
  if (failed) return <LoadError text={t("We couldn't load your plan. Check your connection and try again.")} onRetry={() => void load()} />;
  if (b === undefined) return <div className="px-4"><Skeleton className="h-[200px]" /></div>;
  if (!b) return <Empty page title={t("No plan yet")} text={t("Start your barber application first.")} />;
  const p = b.plan, runs = planRuns(p), apple = p.provider === "apple";
  const every = p.every ?? "month", other: Every = every === "month" ? "year" : "month", until = p.renewsAt ? shortDate(p.renewsAt) : "";
  const rate = currentPlanPrice(p);
  const act = async (f: () => Promise<unknown>, done?: string) => { setBusy(true); try { await f(); await load(); if (done) showToast(done); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); setAsk(null); } };
  const start = () => act(async () => { const c = await planAction("start", { every: pick }); if (!c.done) setCheckout(c as CheckoutSession); });
  const card = () => act(async () => setCheckout({ ...((await planAction("card")) as CheckoutSession), card: true }));
  const finished = () => { const c = checkout; setTimeout(() => { setCheckout(null); void act(() => planAction("finish", { session: c?.session }), c?.card ? t("Card updated") : t("Your plan is on")); }, 900); };
  const closeCheckout = () => {
    const c = checkout;
    setCheckout(null);
    if (c?.session && !c.card) void act(() => planAction("cancel_checkout", { session: c.session }));
    else void load();
  };
  return (
    <>
      <h1 className="sr-only">{t("Plan")}</h1>
      {p.free ? <Group className="!pt-0"><Row label={t("Free plan")} sub={t("You have everything, and nothing to pay.")} /></Group> : runs ? <>
        {p.status === "past_due" && <p className="note-warn mx-4 mb-4 text-subhead" role="alert">{apple ? t("Your last payment didn't go through.") : t("Your last payment didn't go through. Update your card to keep your page public.")}</p>}
        <Group className="!pt-0" footer={p.cancels ? t("Your page stays public until then. After that it's hidden, and nothing is deleted.") : undefined}>
          <Row label={every === "month" ? t("Monthly") : t("Yearly")} detail={rate ? <span className="tabular-nums">{t(every === "month" ? "{price} a month" : "{price} a year", { price: rate })}</span> : undefined} />
          <Row label={p.cancels ? t("Ends") : p.status === "trialing" ? t("Free until") : t("Renews")} detail={until} />
        </Group>
        {apple ? <Group footer={t("Apple handles your billing, renewals and receipts.")}>
          <Row label={t("Manage Apple subscription")} href="https://apps.apple.com/account/subscriptions" />
        </Group> : <Group>
          {!p.cancels && <Row label={other === "year" ? t("Switch to yearly") : t("Switch to monthly")} sub={other === "year" ? t("{price} a year, save over 2 months", { price: PLANS.year.price }) : t("{price} a month", { price: PLANS.month.price })} onClick={() => setAsk("switch")} chevron />}
          <Row label={t("Update card")} onClick={() => void card()} chevron />
          {p.cancels ? <Row label={t("Keep my plan")} onClick={() => void act(() => planAction("resume"), t("Your plan stays on"))} /> : <Row destructive label={t("Cancel plan")} onClick={() => setAsk("cancel")} />}
        </Group>}
      </> : <>
        {p.status !== "none" && <p className="note-warn mx-4 mb-4 text-subhead" role="status">{t("Your plan has ended and your page is hidden. Your photos, reviews and appointments are still here.")}</p>}
        <PlanPicker every={pick} onPick={setPick} footer={planTerms(pick, !p.trialUsed)} />
        <div className="px-4 pt-6"><Button className="w-full" disabled={busy} onClick={() => void start()}>{busy ? t("One moment…") : p.trialUsed ? t("Start plan") : t("Start 14 days free")}</Button></div>
      </>}
      {!apple && receipts && receipts.length > 0 && <Group header={t("Receipts")}>{receipts.map((r) => <Row key={r.id} label={shortDate(r.at)} detail={<span className="tabular-nums">{dollars(r.cents)}</span>} href={r.url ?? undefined} />)}</Group>}
      <Sheet open={ask !== null} onClose={() => setAsk(null)} title={ask === "cancel" ? t("Cancel plan?") : other === "year" ? t("Switch to yearly?") : t("Switch to monthly?")} detent="auto">
        <div className="px-4"><p className="text-body">{ask === "cancel" ? t("You keep everything until {date}. Then your page and website are hidden, and you aren't charged again.", { date: until })
          : p.status === "trialing" ? other === "year" ? t("Your free days stay the same. Then it's {price} a year.", { price: PLANS.year.price }) : t("Your free days stay the same. Then it's {price} a month.", { price: PLANS.month.price })
          : other === "year" ? t("You pay {price} today, less what's left of this month.", { price: PLANS.year.price }) : t("What's left of your year pays for the months ahead. Then it's {price} a month.", { price: PLANS.month.price })}</p>
          <Button variant={ask === "cancel" ? "danger" : undefined} className="mt-5 w-full" disabled={busy} onClick={() => void act(() => (ask === "cancel" ? planAction("cancel") : planAction("switch", { every: other })), ask === "cancel" ? t("Your plan won't renew") : t("Plan switched"))}>{busy ? t("One moment…") : ask === "cancel" ? t("Cancel plan") : other === "year" ? t("Switch to yearly") : t("Switch to monthly")}</Button>
          <Button variant="tinted" className="mt-2.5 w-full" onClick={() => setAsk(null)}>{t("Keep my plan")}</Button></div>
      </Sheet>
      <InAppCheckout session={checkout} title={checkout?.card ? t("Update card") : t("Your plan")} onClose={closeCheckout} onComplete={finished} />
    </>
  );
}

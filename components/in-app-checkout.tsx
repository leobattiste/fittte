"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// "pure" doesn't inject Stripe's script just because this file was imported.
import { loadStripe } from "@stripe/stripe-js/pure";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { inPerson, serviceNames, type Appointment } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { t, whenText } from "@/lib/i18n";
import { cardEnds, cardName, cardOver, cards, post, startPayment, type PayFor, type SavedCard, type Send } from "@/lib/pay";
import { Check } from "./icons";
import { Button, Group, Row, Sheet, Skeleton } from "./ui";

export interface CheckoutSession { clientSecret: string; publishableKey: string; stripeAccount?: string | null }

/** Stripe's card form. For deposits, Stripe.js is initialized on the barber's connected account (direct charge). */
export function CheckoutForm({ session, onComplete }: { session: CheckoutSession; onComplete: () => void }) {
  const stripe = useMemo(() => loadStripe(session.publishableKey, session.stripeAccount ? { stripeAccount: session.stripeAccount } : undefined), [session.publishableKey, session.stripeAccount]);
  return (
    <EmbeddedCheckoutProvider key={session.clientSecret} stripe={stripe} options={{ fetchClientSecret: async () => session.clientSecret, onComplete }}>
      {/* Stripe draws this form on white in both looks. */}
      <div className="overflow-hidden rounded-card bg-white py-2"><EmbeddedCheckout /></div>
    </EmbeddedCheckoutProvider>
  );
}

/** Stripe Checkout inside a sheet of ours: the card form, 3-D Secure and the result all stay in the app. */
export function InAppCheckout({ session, title, onClose, onComplete }: { session: CheckoutSession | null; title: string; onClose: () => void; onComplete: () => void }) {
  return (
    <Sheet open={Boolean(session)} onClose={onClose} title={title} detent="large">
      {session && <div className="px-3 pb-6"><CheckoutForm session={session} onComplete={onComplete} /></div>}
    </Sheet>
  );
}

/**
 * Paying a deposit or a gift card: their saved cards first, or Stripe's form for another card, Apple Pay or Google Pay. Without saved
 * cards the form opens right away. If the bank wants to check it's them, Stripe asks right here.
 */
export function PayForm({ to, onPaid, send = post, onStuck }: { to: PayFor; onPaid: () => void; send?: Send; /** The deposit can't be paid anymore. */ onStuck?: (why: string) => void }) {
  const [list, setList] = useState<SavedCard[] | null>(null), [pick, setPick] = useState<string | null>(null), [form, setForm] = useState<CheckoutSession | null>(null), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const stuck = useRef(onStuck), asked = useRef(false); stuck.current = onStuck;
  const open = useCallback(async () => {
    setBusy(true); setWrong(null);
    try { setForm(await startPayment(send, to) as CheckoutSession); } catch (e) { if (stuck.current) stuck.current((e as Error).message); setWrong((e as Error).message); } finally { setBusy(false); }
  }, [send, to]);
  useEffect(() => {
    if (asked.current) return; asked.current = true;
    void cards("list", undefined, send).then((r) => r.cards.filter((c) => !cardOver(c))).catch(() => [] as SavedCard[]).then((l) => { setList(l); setPick(l[0]?.id ?? null); if (!l.length) void open(); });
  }, [open, send]);
  const pay = async () => {
    setBusy(true); setWrong(null);
    try {
      let r = await startPayment(send, to, { card: pick!, attempt: crypto.randomUUID() });
      if (r.confirm) {
        const c = r.confirm, stripe = await loadStripe(c.publishableKey, { stripeAccount: c.stripeAccount ?? undefined });
        const done = await stripe!.handleNextAction({ clientSecret: c.clientSecret });
        if (done.error) throw new Error(done.error.message ?? t("Your bank didn't confirm this payment. Try again or use another card."));
        r = await startPayment(send, to, { intent: c.intent });
      }
      if (r.paid) onPaid();
    } catch (e) { setWrong((e as Error).message); } finally { setBusy(false); }
  };
  const problem = wrong && <p role="alert" className="note-warn mx-4 mt-3 text-subhead">{wrong}</p>;
  if (form) return <CheckoutForm session={form} onComplete={onPaid} />;
  if (!list || (!list.length && busy)) return <div aria-busy="true" aria-label={t("Loading checkout")}><Skeleton className="h-[420px] rounded-card" /></div>;
  if (!list.length) return <>{problem}<div className="px-4 pt-4"><Button className="w-full" onClick={() => void open()}>{t("Try again")}</Button></div></>;
  return <>
    <Group className="!px-1 !pt-0" footer={t("The money goes straight to the barber. Stripe keeps your card, not us.")}>
      {list.map((c) => <Row key={c.id} label={cardName(c)} sub={t("Ends {when}", { when: cardEnds(c) })} selected={pick === c.id} right={pick === c.id ? <Check className="h-5 w-5" aria-hidden /> : undefined} onClick={() => setPick(c.id)} />)}
      <Row label={t("Another card, Apple Pay or Google Pay")} onClick={() => { if (!busy) void open(); }} chevron />
    </Group>
    {problem}
    <div className="px-1 pt-5"><Button className="w-full tabular-nums" disabled={busy || !pick} onClick={() => void pay()}>{busy ? t("One moment…") : t("Pay {amount}", { amount: dollars(to.cents) })}</Button></div>
  </>;
}
export function PaySheet({ to, title, onClose, onPaid }: { to: PayFor | null; title: string; onClose: () => void; onPaid: () => void }) {
  return <Sheet open={Boolean(to)} onClose={onClose} title={title} detent="large">{to && <div className="px-3 pb-6"><PayForm key={to.id} to={to} onPaid={onPaid} /></div>}</Sheet>;
}

/** The deposit screen for a demo barber: everything but a way to pay. */
export function DemoCheckout({ a, onClose }: { a: Appointment | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(a)} onClose={onClose} title={t("Pay your deposit")}>
      {a && <>
        <Group className="!pt-1"><Row label={a.peer.name} sub={serviceNames(a)} /><Row label={t("When")} detail={whenText(a.startsAt, a.timezone)} /><Row label={t("Deposit now")} detail={dollars(a.depositCents)} /><Row label={t("In person")} detail={dollars(inPerson(a))} /></Group>
        <div className="px-4 pt-5"><Button className="w-full" disabled>{t("Pay {amount} deposit", { amount: dollars(a.depositCents) })}</Button><p className="px-4 pt-2 text-footnote text-muted">{t("Paying is off for demo barbers.")}</p></div>
      </>}
    </Sheet>
  );
}

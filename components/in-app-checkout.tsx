"use client";

import { useMemo } from "react";
// "pure" doesn't inject Stripe's script just because this file was imported.
import { loadStripe } from "@stripe/stripe-js/pure";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { serviceNames, type Appointment } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { t, whenText } from "@/lib/i18n";
import { Button, Group, Row, Sheet } from "./ui";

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

/** The deposit screen for a demo barber: everything but a way to pay. */
export function DemoCheckout({ a, onClose }: { a: Appointment | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(a)} onClose={onClose} title={t("Pay your deposit")}>
      {a && <>
        <Group className="!pt-1"><Row label={a.peer.name} sub={serviceNames(a)} /><Row label={t("When")} detail={whenText(a.startsAt, a.timezone)} /><Row label={t("Deposit now")} detail={dollars(a.depositCents)} /><Row label={t("In person")} detail={dollars(a.priceCents - a.depositCents)} /></Group>
        <div className="px-4 pt-5"><Button className="w-full" disabled>{t("Pay {amount} deposit", { amount: dollars(a.depositCents) })}</Button><p className="px-4 pt-2 text-footnote text-muted">{t("Paying is off for demo barbers.")}</p></div>
      </>}
    </Sheet>
  );
}

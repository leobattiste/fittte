"use client";

import { useMemo } from "react";
// "pure" doesn't inject Stripe's script just because this file was imported.
import { loadStripe } from "@stripe/stripe-js/pure";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { Sheet } from "./ui";

export interface CheckoutSession { clientSecret: string; publishableKey: string; stripeAccount?: string | null }

/** Stripe's card form. For bookings, Stripe.js is initialized on the partner's connected account (direct charge). */
export function CheckoutForm({ session, onComplete }: { session: CheckoutSession; onComplete: () => void }) {
  const stripe = useMemo(() => loadStripe(session.publishableKey, session.stripeAccount ? { stripeAccount: session.stripeAccount } : undefined), [session.publishableKey, session.stripeAccount]);
  return (
    <EmbeddedCheckoutProvider key={session.clientSecret} stripe={stripe} options={{ fetchClientSecret: async () => session.clientSecret, onComplete }}>
      {/* Stripe draws this form on white in both looks. */}
      <div className="overflow-hidden rounded-card bg-white py-2"><EmbeddedCheckout /></div>
    </EmbeddedCheckoutProvider>
  );
}

/** Stripe Checkout inside a fittte sheet: the card form, 3-D Secure and the result all stay in the app. */
export function InAppCheckout({ session, title, onClose, onComplete }: { session: CheckoutSession | null; title: string; onClose: () => void; onComplete: () => void }) {
  return (
    <Sheet open={Boolean(session)} onClose={onClose} title={title} detent="large">
      {session && <div className="px-3 pb-6"><CheckoutForm session={session} onComplete={onComplete} /></div>}
    </Sheet>
  );
}

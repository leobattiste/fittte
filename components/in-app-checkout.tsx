"use client";

import { useMemo } from "react";
// "pure" doesn't inject Stripe's script just because this file was imported.
import { loadStripe } from "@stripe/stripe-js/pure";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { Sheet } from "./ui";

export interface CheckoutSession { clientSecret: string; publishableKey: string; stripeAccount?: string | null }

/**
 * Stripe Checkout inside a fittte sheet: the card form, 3-D Secure and the result all stay in the app.
 * For bookings, Stripe.js is initialized on the partner's connected account (direct charge).
 */
export function InAppCheckout({ session, title, onClose, onComplete }: { session: CheckoutSession | null; title: string; onClose: () => void; onComplete: () => void }) {
  const stripe = useMemo(() => session ? loadStripe(session.publishableKey, session.stripeAccount ? { stripeAccount: session.stripeAccount } : undefined) : null,
    [session?.publishableKey, session?.stripeAccount]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet open={Boolean(session)} onClose={onClose} title={title} detent="large">
      {session && stripe && (
        <div className="px-1 pb-6">
          <EmbeddedCheckoutProvider key={session.clientSecret} stripe={stripe} options={{ fetchClientSecret: async () => session.clientSecret, onComplete }}>
            <EmbeddedCheckout />
          </EmbeddedCheckoutProvider>
        </div>
      )}
    </Sheet>
  );
}

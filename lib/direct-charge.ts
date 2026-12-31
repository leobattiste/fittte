import type Stripe from "stripe";
import { json } from "@/lib/server";

/*
 * Money for a barber: deposits and gift cards. Both are direct charges on the barber's connected account, so it lands in the
 * barber's Stripe balance and the barber is the merchant of record. We keep nothing. New accounts use platform pricing, so
 * Stripe bills its card fee to us and exactly that fee (2.9% + 30¢) is passed on as the application fee.
 */
export const cardFee = (cents: number) => Math.min(cents, Math.round(cents * 0.029) + 30);
export const fail = (error: string, status = 400) => json({ error }, status);
export const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);

/** Card errors are for the person paying; invalid requests are our bugs and are logged. */
export function explain(e: unknown): { message: string; status: number } {
  const err = e as { type?: string; code?: string; message?: string; requestId?: string };
  if (err.type === "StripeCardError") return { message: err.message ?? "Your card was declined.", status: 402 };
  if (err.type === "StripeInvalidRequestError") { console.error("Stripe invalid request (bug)", { code: err.code, requestId: err.requestId }); return { message: "Something went wrong on our side. Try again later.", status: 500 }; }
  return { message: "Couldn't reach Stripe. Try again in a moment.", status: 503 };
}

export interface Charge { account: string; cents: number; name: string; meta: Record<string, string>; user: string; /** Stripe bills its fee to us, so it's passed on. */ passFee: boolean }
/** Stripe's own form, for a new card, Apple Pay or Google Pay. */
export function openForm(client: Stripe, c: Charge, expires: number, key: string) {
  return client.checkout.sessions.create({
    mode: "payment", line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: c.cents, product_data: { name: c.name.slice(0, 200) } } }],
    payment_intent_data: { ...(c.passFee ? { application_fee_amount: cardFee(c.cents) } : {}), metadata: c.meta },
    metadata: c.meta, client_reference_id: c.user, ui_mode: "embedded_page", redirect_on_completion: "never", expires_at: expires,
  }, { stripeAccount: c.account, idempotencyKey: key });
}
/**
 * A card saved with us, charged on the barber's account. Stripe makes a one-time copy of the card there; the copy is used up by this
 * payment, and the barber never gets a card they could charge again. `attempt` is made in the browser once per tap, so a retry
 * of the same tap can't pay twice.
 */
export async function chargeSaved(client: Stripe, c: Charge, customer: string, card: string, attempt: string) {
  const on = (key: string) => ({ stripeAccount: c.account, idempotencyKey: `${key}-${c.meta.kind}-${attempt}` });
  const copy = await client.paymentMethods.create({ customer, payment_method: card }, on("copy"));
  return client.paymentIntents.create({ amount: c.cents, currency: "usd", payment_method: copy.id, automatic_payment_methods: { enabled: true, allow_redirects: "never" }, confirm: true, use_stripe_sdk: true, description: c.name.slice(0, 200), metadata: c.meta, ...(c.passFee ? { application_fee_amount: cardFee(c.cents) } : {}) }, on("pay"));
}
/** What someone may send along to pay: nothing (open the form), a saved card, or a payment they just confirmed with their bank. */
export interface PayWith { card?: string; attempt?: string; intent?: string; native?: true }
export const payWith = (b: Record<string, unknown>): PayWith | null => {
  const card = b.card, attempt = b.attempt, intent = b.intent;
  if (intent !== undefined) return typeof intent === "string" && /^pi_\w+$/.test(intent) ? { intent } : null;
  if (card === undefined) return b.native === true ? { native: true } : {};
  return typeof card === "string" && /^pm_\w+$/.test(card) && typeof attempt === "string" && /^[0-9a-f-]{36}$/i.test(attempt) ? { card, attempt } : null;
};

export interface Payer {
  stripe: () => Stripe; publishableKey: () => string | null; wallets?: (account: string) => Promise<void>; report?: (error: unknown, extra: Record<string, unknown>) => void;
  /** Their customer at Stripe, if this saved card is really theirs. */ ownCard: (user: string, card: string) => Promise<string | null>;
}
/** The three ways to pay, the same for a deposit and a gift card. `paid` records it, or answers "return" when it came too late and the money went back. */
export async function takePayment(d: Payer, c: Charge, w: PayWith, form: { expires: number; key: string }, paid: (intent: string) => Promise<string>): Promise<Response> {
  const count = async (intent: string) => (await paid(intent)) === "return" ? fail("This came too late to be used. Your money is on its way back to your card.", 409) : json({ paid: true });
  const key = d.publishableKey(); if (!key) return fail("Payments aren't set up yet.", 503);
  try {
    if (w.intent) {
      const p = await d.stripe().paymentIntents.retrieve(w.intent, {}, { stripeAccount: c.account });
      if (Object.entries(c.meta).some(([k, v]) => p.metadata?.[k] !== v)) return fail("Something went wrong. Try again.");
      if (p.status !== "succeeded") return fail("Your bank didn't confirm this payment. Try again or use another card.", 402);
      return await count(p.id);
    }
    if (w.card) {
      const customer = await d.ownCard(c.user, w.card); if (!customer) return fail("That card isn't saved anymore. Use another one.", 409);
      const p = await chargeSaved(d.stripe(), c, customer, w.card, w.attempt!);
      if (p.status === "succeeded") return await count(p.id);
      if (p.status === "requires_action" && p.client_secret) return json({ confirm: { clientSecret: p.client_secret, publishableKey: key, stripeAccount: c.account, intent: p.id } });
      return fail("Your card was declined.", 402);
    }
    if (w.native) {
      const client = d.stripe(), owner = c.meta.appointment_id ?? c.meta.gift_id;
      // Returning to the same checkout resumes its intent. Stripe scopes idempotency to the connected account.
      const stable = `native-${c.meta.kind}-${owner}-${c.cents}-${Number(c.passFee)}`;
      const open = (idempotencyKey: string) => client.paymentIntents.create({
        amount: c.cents, currency: "usd", description: c.name.slice(0, 200), metadata: c.meta,
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        ...(c.passFee ? { application_fee_amount: cardFee(c.cents) } : {}),
      }, { stripeAccount: c.account, idempotencyKey });
      const original = await open(stable);
      let p = await client.paymentIntents.retrieve(original.id, {}, { stripeAccount: c.account });
      if (p.status === "canceled") {
        const replacement = await open(`${stable}-${p.id}`);
        p = await client.paymentIntents.retrieve(replacement.id, {}, { stripeAccount: c.account });
      }
      if (p.status === "succeeded") return await count(p.id);
      if (p.status === "processing") return json({ processing: true });
      if (p.status === "canceled" || !p.client_secret) return fail("We couldn't open checkout. Try again shortly.", 503);
      return json({ clientSecret: p.client_secret, publishableKey: key, stripeAccount: c.account, intent: p.id });
    }
    await d.wallets?.(c.account).catch((e) => d.report?.(e, { account: c.account }));
    const s = await openForm(d.stripe(), c, form.expires, form.key);
    return json({ clientSecret: s.client_secret, publishableKey: key, stripeAccount: c.account });
  } catch (e) { const x = explain(e); if (x.status === 500) d.report?.(e, { account: c.account, saved: Boolean(w.card) }); return fail(x.message, x.status); }
}

import "server-only";
import type Stripe from "stripe";
import * as Sentry from "@sentry/nextjs";
import { cardOwner } from "@/lib/cards";
import { registerApplePay } from "@/lib/deposits";
import { fail, idOf, payWith, takePayment, type PayWith } from "@/lib/direct-charge";
import { sendMail } from "@/lib/mail";
import { giftEmail } from "@/lib/notification-email";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { getChargeReadiness } from "@/lib/stripe-connect";

/*
 * Gift cards for one barber. The money goes straight to the barber's Stripe balance like a deposit does, so the card is only good
 * with them and the barber is the one who honors or refunds it. The database keeps the balance and hands out the code.
 */
export interface Gift { id: string; code: string; buyer_id: string | null; barber_id: string | null; barber_name: string; buyer_name: string; to_name: string; to_email: string; message: string; lang: string; amount_cents: number; balance_cents: number; refunded_cents: number; status: "pending" | "active" | "refund_due" | "refunded"; payment_intent: string | null; account: string | null }
export interface GiftDeps {
  stripe: () => Stripe;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  secret: () => string;
  terms: (account: string) => Promise<{ ready: boolean; platformPaysFees: boolean }>;
  mail: (g: Gift) => Promise<"off" | "sent" | "failed">;
  livemode: () => boolean;
  publishableKey: () => string | null;
  ownCard: (user: string, card: string) => Promise<string | null>;
  wallets?: (account: string) => Promise<void>;
  report?: (error: unknown, extra: Record<string, unknown>) => void;
  now?: () => number;
}
const UUID = /^[0-9a-f-]{36}$/i;
/** Sentences the database wrote for people; anything else is a fault. */
class Said extends Error {}

export function createGifts(d: GiftDeps) {
  const now = d.now ?? (() => Date.now());
  const rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const { data, error } = await d.rpc(name, { p_secret: d.secret(), ...args });
    if (error) throw (error as { code?: string }).code === "P0001" && error.message ? new Said(error.message) : new Error(`Gift cards: ${name} failed`);
    return data as T;
  };
  const load = (id: string) => rpc<Gift | null>("server_gift", { p_id: id });
  const refund = (g: Gift, intent: string, cents: number, key: string) => d.stripe().refunds.create({ payment_intent: intent, amount: cents, refund_application_fee: false, metadata: { gift_id: g.id } }, { stripeAccount: g.account!, idempotencyKey: `gift-refund-${intent}-${key}` })
    .catch((e: unknown) => { if ((e as { code?: string }).code !== "charge_already_refunded") throw e; });
  const send = async (id: string) => {
    const g = await rpc<Gift | null>("server_gift_email", { p_id: id });
    if (!g || await d.mail(g) !== "failed") return;
    // Give the claim back, so the daily job tries again. Resend's key keeps it from arriving twice.
    await rpc("server_gift_email_failed", { p_id: id });
    throw new Error("A gift card email wasn't sent");
  };
  const record = async (g: Gift, intent: string) => {
    const r = await rpc<string>("server_gift_paid", { p_id: g.id, p_intent: intent, p_live: d.livemode() });
    if (r === "return") { await refund(g, intent, g.amount_cents, "not_open"); d.report?.(new Error("Returned the money for a gift card that was gone"), { gift: g.id, intent }); }
    else await send(g.id).catch((e) => d.report?.(e, { gift: g.id }));
    return r;
  };
  /** Sends back what's left on a card. Safe to repeat. */
  const giveBack = async (g: Gift) => {
    if (g.status !== "refund_due" || !g.payment_intent || !g.account) return;
    if (g.balance_cents > 0) await refund(g, g.payment_intent, g.balance_cents, String(g.refunded_cents));
    await rpc("server_gift_refunded", { p_id: g.id });
  };
  return {
    record,
    async act(user: string, body: Record<string, unknown>): Promise<Response> {
      try {
        if (body.action === "start") {
          const g = await rpc<Gift>("server_gift_start", { p_user: user, p: { barber: body.barber, cents: body.cents, name: body.name, email: body.email, message: body.message } });
          return json({ id: g.id });
        }
        if (typeof body.id !== "string" || !UUID.test(body.id)) return fail("We couldn't find that gift card. Check the code.", 404);
        if (body.action === "refund") { const g = await rpc<Gift>("server_gift_return", { p_id: body.id, p_user: user }); await giveBack(g); return json({ done: true }); }
        if (body.action !== "pay") return fail("Something went wrong. Try again.");
        const g = await load(body.id), how: PayWith | null = payWith(body);
        if (!g || g.buyer_id !== user) return fail("We couldn't find that gift card. Check the code.", 404);
        if (!how) return fail("Something went wrong. Try again.");
        if (g.status !== "pending") return how.intent && g.payment_intent === how.intent ? json({ paid: true }) : fail("This gift card is already paid.", 409);
        const terms = g.account ? await d.terms(g.account) : null;
        if (!g.account || !terms?.ready) return fail("This barber isn't selling gift cards right now", 409);
        const expires = Math.floor(now() / 1000) + 3600;
        return await takePayment(d, { account: g.account, cents: g.amount_cents, name: `Gift card: ${g.barber_name}`, meta: { gift_id: g.id, kind: "gift" }, user, passFee: terms.platformPaysFees }, how, { expires, key: `gift-${g.id}-${expires}` }, (intent) => record(g, intent));
      } catch (e) { if (e instanceof Said) return fail(e.message, 409); throw e; }
    },
    async handleEvent(event: Stripe.Event): Promise<boolean> {
      if (event.livemode !== d.livemode() || !event.account) return false;
      const account = event.account;
      /** An event only counts if the card's barber owns the account it came from. */
      const owned = async (id: string | undefined) => { const g = id && UUID.test(id) ? await load(id) : null; return g?.account === account ? g : null; };
      if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
        const s = event.data.object as Stripe.Checkout.Session; if (s.metadata?.kind !== "gift") return false;
        const g = await owned(s.metadata.gift_id), intent = idOf(s.payment_intent);
        if (g && intent && s.payment_status === "paid") await record(g, intent);
        return true;
      }
      if (event.type === "payment_intent.succeeded") {
        const p = event.data.object as Stripe.PaymentIntent; if (p.metadata?.kind !== "gift") return false;
        const g = await owned(p.metadata.gift_id); if (g) await record(g, p.id);
        return true;
      }
      // The barber refunded all of it in Stripe, or the buyer's bank took it back: the card stops working.
      if (event.type === "charge.refunded" || event.type === "charge.dispute.closed") {
        const o = event.data.object as Stripe.Charge | Stripe.Dispute, id = idOf(o.payment_intent); if (!id) return false;
        const p = await d.stripe().paymentIntents.retrieve(id, {}, { stripeAccount: account }); if (p.metadata?.kind !== "gift") return false;
        const g = await owned(p.metadata.gift_id), over = event.type === "charge.refunded" ? (o as Stripe.Charge).refunded : (o as Stripe.Dispute).status === "lost";
        if (g && g.payment_intent === id && over) await rpc("server_gift_refunded", { p_id: g.id });
        return true;
      }
      return false;
    },
    /** Once a day: refunds and emails that didn't go through the first time. */
    async daily() {
      const due = await rpc<{ refund: string[]; email: string[] }>("server_gifts_due", {}); let failed = 0;
      for (const id of due.refund) try { const g = await load(id); if (g) await giveBack(g); } catch (e) { failed++; d.report?.(e, { gift: id }); }
      for (const id of due.email) await send(id).catch((e) => { failed++; d.report?.(e, { gift: id }); });
      return { gifts: due.refund.length + due.email.length, giftsFailed: failed };
    },
  };
}
const service = createGifts({
  stripe, rpc: (n, a) => db().rpc(n, a), secret: () => SECRET, ownCard: cardOwner,
  terms: async (account) => { const r = await getChargeReadiness(account); return { ready: r.chargesEnabled, platformPaysFees: r.platformPaysFees }; },
  wallets: (account) => registerApplePay(stripe(), account), livemode: () => paymentMode().livemode, publishableKey: () => billingConfiguration().publishableKey,
  mail: (g) => { const m = giftEmail(g); return sendMail({ to: g.to_email, ...m, key: `gift-${g.id}` }); },
  report: (error, extra) => Sentry.captureException(error, { tags: { area: "gifts" }, extra }),
});
export async function giftAction(req: Request): Promise<Response> {
  try {
    if (!billingConfiguration().configured) return fail("Payments aren't open yet.", 503);
    const user = await userFrom(req); if (!user) return fail("Sign in again.", 401);
    return await service.act(user.id, (await req.json().catch(() => ({}))) as Record<string, unknown>);
  } catch (e) { Sentry.captureException(e, { tags: { area: "gifts" } }); return fail("Something went wrong on our side. Try again in a moment.", 503); }
}
export const handleGiftEvent = service.handleEvent;
export const giftsDaily = service.daily;

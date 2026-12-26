import "server-only";
import type Stripe from "stripe";
import * as Sentry from "@sentry/nextjs";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { getChargeReadiness } from "@/lib/stripe-connect";
import { HOST } from "@/lib/site";

/*
 * Deposits are direct charges on the barber's connected account: the money lands in the barber's Stripe balance and the
 * barber is the merchant of record, so refunds and disputes come out of that balance. We keep nothing. New accounts use
 * platform pricing, so Stripe bills its card fee to us and exactly that fee (2.9% + 30¢) is passed on as the application fee.
 */
export const cardFee = (cents: number) => Math.min(cents, Math.round(cents * 0.029) + 30);

interface Row {
  id: string; client_id: string | null; barber_id: string | null; status: string; deposit: string; deposit_cents: number; title: string;
  hold_until: string | null; starts_at: string; payment_intent: string | null; account: string | null; enabled: boolean | null;
}
export interface DepositDeps {
  stripe: () => Stripe;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  secret: () => string;
  /** Whether the account can take cards, and whether Stripe bills its fee to us. */
  terms: (account: string) => Promise<{ ready: boolean; platformPaysFees: boolean }>;
  wallets?: (account: string) => Promise<void>;
  livemode: () => boolean;
  publishableKey: () => string | null;
  report?: (error: unknown, extra: Record<string, unknown>) => void;
  now?: () => number;
}
const fail = (error: string, status = 400) => json({ error }, status);
const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : v?.id ?? null);

/** Card errors are for the person paying; invalid requests are our bugs and are logged. */
function explain(e: unknown): { message: string; status: number } {
  const err = e as { type?: string; code?: string; message?: string; requestId?: string };
  if (err.type === "StripeCardError") return { message: err.message ?? "Your card was declined.", status: 402 };
  if (err.type === "StripeInvalidRequestError") { console.error("Stripe invalid request (bug)", { code: err.code, requestId: err.requestId }); return { message: "Something went wrong on our side. Try again later.", status: 500 }; }
  return { message: "Couldn't reach Stripe. Try again in a moment.", status: 503 };
}

const registered = new Set<string>();
/** Apple Pay shows only where the site's address is registered on the account that takes the payment. Once per account. */
export async function registerApplePay(client: Stripe, account: string, host = HOST, seen = registered) {
  if (seen.has(account)) return;
  const on = { stripeAccount: account, timeout: 4000, maxNetworkRetries: 0 };
  const { data } = await client.paymentMethodDomains.list({ domain_name: host, limit: 1 }, on);
  if (!data.length) await client.paymentMethodDomains.create({ domain_name: host }, on);
  seen.add(account);
}

export function createDeposits(d: DepositDeps) {
  const now = d.now ?? (() => Date.now());
  const load = async (id: string): Promise<Row | null> => {
    const { data, error } = await d.rpc("server_appointment", { p_secret: d.secret(), p_id: id });
    if (error) throw new Error("Couldn't load the appointment");
    return (data as Row | null) ?? null;
  };
  /** An event only counts if the appointment belongs to the account it came from. */
  const owned = async (id: string | undefined, account: string | undefined) => {
    if (!id || !account) return null;
    const a = await load(id);
    return a && a.account === account ? a : null;
  };
  const refund = (a: Pick<Row, "id">, intent: string, account: string, reason: string) =>
    d.stripe().refunds.create({ payment_intent: intent, refund_application_fee: false, metadata: { appointment_id: a.id, reason } }, { stripeAccount: account, idempotencyKey: `deposit-refund-${intent}` })
      .catch((e: unknown) => { if ((e as { code?: string }).code !== "charge_already_refunded") throw e; });
  /** Counts the deposit. If the time is gone (the hold ran out and someone took it), the client gets the money straight back. */
  const record = async (a: Row, intent: string, account: string) => {
    const { data, error } = await d.rpc("server_deposit_paid", { p_secret: d.secret(), p_id: a.id, p_intent: intent, p_live: d.livemode() });
    if (error) throw new Error("Couldn't record the deposit");
    if (data === "return") { await refund(a, intent, account, "not_open"); d.report?.(new Error("Returned a deposit for a time that was gone"), { appointment: a.id, intent }); }
    return data as string;
  };

  return {
    load,
    async checkout(a: Row, userId: string): Promise<Response> {
      const key = d.publishableKey();
      if (!key) return fail("Payments aren't set up yet.", 503);
      if (a.client_id !== userId) return fail("Only the client can pay this deposit.", 403);
      if (a.status === "confirmed") return fail("This deposit is already paid.", 409);
      if (a.status !== "held" || a.deposit !== "due" || !a.hold_until || Date.parse(a.hold_until) <= now()) return fail("This time isn't being held for you anymore. Pick a time again.", 409);
      if (!a.account) return fail("This barber can't take deposits right now. Message them.", 409);
      const terms = await d.terms(a.account);
      if (!terms.ready) return fail("This barber can't take deposits right now. Message them.", 409);
      const amount = a.deposit_cents;
      if (!Number.isInteger(amount) || amount < 50) return fail("This deposit has an invalid amount.", 409);
      const meta = { appointment_id: a.id, kind: "deposit" };
      // Stripe keeps a checkout open for at least 30 minutes; a payment after the hold is counted only if the time is still free.
      const left = (Date.parse(a.hold_until) - now()) / 1000, expires = Math.floor(now() / 1000 + Math.min(Math.max(left, 31 * 60), 23.5 * 3600));
      await d.wallets?.(a.account).catch((e) => d.report?.(e, { account: a.account }));
      try {
        const s = await d.stripe().checkout.sessions.create({
          mode: "payment", line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amount, product_data: { name: `Deposit: ${a.title}`.slice(0, 200) } } }],
          payment_intent_data: { ...(terms.platformPaysFees ? { application_fee_amount: cardFee(amount) } : {}), metadata: meta },
          metadata: meta, client_reference_id: userId, ui_mode: "embedded_page", redirect_on_completion: "never", expires_at: expires,
        }, { stripeAccount: a.account, idempotencyKey: `deposit-${a.id}-${amount}-${expires}` });
        return json({ clientSecret: s.client_secret, publishableKey: key, stripeAccount: a.account });
      } catch (e) { const x = explain(e); return fail(x.message, x.status); }
    },

    /** Sends back a deposit that's due back. Safe to repeat. */
    async payBack(a: Row): Promise<boolean> {
      if (a.deposit !== "refund_due" || !a.payment_intent || !a.account) return false;
      await refund(a, a.payment_intent, a.account, "cancelled");
      const { error } = await d.rpc("server_deposit_refunded", { p_secret: d.secret(), p_id: a.id });
      if (error) throw new Error("Couldn't record the refund");
      return true;
    },

    async handleEvent(event: Stripe.Event): Promise<boolean> {
      if (event.livemode !== d.livemode() || !event.account) return false;
      const account = event.account, scope = { stripeAccount: account };
      const intentOf = async (id: string | null) => { if (!id) return null; const p = await d.stripe().paymentIntents.retrieve(id, {}, scope); return p.metadata?.kind === "deposit" ? p : null; };
      if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.metadata?.kind !== "deposit") return false;
        const a = await owned(s.metadata.appointment_id, account), intent = idOf(s.payment_intent);
        if (a && intent && s.payment_status === "paid") await record(a, intent, account);
        return true;
      }
      if (event.type === "payment_intent.succeeded") {
        const p = event.data.object as Stripe.PaymentIntent;
        if (p.metadata?.kind !== "deposit") return false;
        const a = await owned(p.metadata.appointment_id, account);
        if (a) await record(a, p.id, account);
        return true;
      }
      if (event.type === "charge.refunded" || event.type === "charge.dispute.closed" || event.type === "charge.dispute.created") {
        const o = event.data.object as Stripe.Charge | Stripe.Dispute, p = await intentOf(idOf(o.payment_intent));
        if (!p) return false;
        const a = await owned(p.metadata.appointment_id, account);
        if (!a || a.payment_intent !== p.id) return true;
        const back = event.type === "charge.refunded" ? (o as Stripe.Charge).refunded : event.type === "charge.dispute.closed" && (o as Stripe.Dispute).status === "lost";
        if (event.type === "charge.dispute.created") d.report?.(new Error("A client disputed a deposit with their bank"), { appointment: a.id });
        if (!back) return true;
        const { error } = await d.rpc("server_deposit_refunded", { p_secret: d.secret(), p_id: a.id });
        if (error) throw new Error("Couldn't record the refund");
        return true;
      }
      return false;
    },

    /** Once a day: finishes appointments, sends the day-before reminders, and sends back any deposit that's still owed. */
    async daily() {
      const { data, error } = await d.rpc("server_daily", { p_secret: d.secret() });
      if (error) throw new Error("The daily appointment job failed");
      const due = await d.rpc("server_refunds_due", { p_secret: d.secret() });
      if (due.error) throw new Error("Couldn't load the refunds that are due");
      let refunded = 0, stuck = 0;
      for (const id of (due.data ?? []) as string[]) {
        try { const a = await load(id); if (a && await this.payBack(a)) refunded++; } catch (e) { stuck++; d.report?.(e, { appointment: id }); }
      }
      return { ...(data as Record<string, number>), refunded, stuck };
    },
  };
}

const service = createDeposits({
  stripe, rpc: (name, args) => db().rpc(name, args), secret: () => SECRET,
  terms: async (account) => { const r = await getChargeReadiness(account); return { ready: r.chargesEnabled, platformPaysFees: r.platformPaysFees }; },
  wallets: (account) => registerApplePay(stripe(), account),
  livemode: () => paymentMode().livemode, publishableKey: () => billingConfiguration().publishableKey,
  report: (error, extra) => Sentry.captureException(error, { tags: { area: "deposits" }, extra }),
});

const route = (run: (a: Row, userId: string) => Promise<Response>) => async (req: Request) => {
  try {
    if (!billingConfiguration().configured) return fail("Payments aren't open yet.", 503);
    const user = await userFrom(req);
    if (!user) return fail("Sign in again.", 401);
    const { id } = (await req.json().catch(() => ({}))) as { id?: string };
    const a = typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? await service.load(id) : null;
    if (!a || ![a.client_id, a.barber_id].includes(user.id)) return fail("Appointment not found.", 404);
    return await run(a, user.id);
  } catch (e) { Sentry.captureException(e, { tags: { area: "deposits" } }); return fail("Something went wrong on our side. Try again in a moment.", 503); }
};
export const payDeposit = route(service.checkout);
/** Called right after a cancellation, so the refund starts now instead of at the daily job. */
export const refundDeposit = route(async (a) => json({ refunded: await service.payBack(a) }));
export const handleDepositEvent = (event: Stripe.Event) => service.handleEvent(event);
export const runDaily = () => service.daily();

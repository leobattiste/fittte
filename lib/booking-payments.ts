import "server-only";
import type Stripe from "stripe";
import * as Sentry from "@sentry/nextjs";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { getChargeReadiness } from "@/lib/stripe-connect";

/*
 * Booking payments use direct charges on the partner's connected account (Stripe-Account header).
 * The client pays once the partner has accepted, and the money lands in the partner's Stripe balance.
 * The partner is the merchant of record: refunds and disputes debit the partner's balance.
 * New partner accounts use platform pricing (fees_collector: application), so Stripe bills its processing fee to fittte.
 * fittte passes exactly that fee on: application_fee_amount = Stripe's standard US card fee (2.9% + 30¢).
 * fittte keeps no booking fee or commission on top.
 */

/** fittte's own cut of each booking, in cents, on top of card processing. There is none. */
export const PLATFORM_FEE_CENTS = 0;
/** Stripe's standard US card pricing, which partners cover: 2.9% + 30¢ per payment. */
export const CARD_FEE_PERCENT = 0.029;
export const CARD_FEE_FIXED_CENTS = 30;
export const cardProcessingFee = (amountCents: number) => Math.round(amountCents * CARD_FEE_PERCENT) + CARD_FEE_FIXED_CENTS;

interface ServerBooking {
  id: string; client_id: string; student_id: string; status: string; amount_cents: number; fee_cents: number; title: string; series_id: string | null;
  payment_intent: string | null; student_account: string | null; student_enabled: boolean | null;
  starts_at?: string; ends_at?: string;
}
interface DueSession { id: string; amount_cents: number; fee_cents: number; title: string; customer: string; payment_method: string; account: string | null; account_enabled: boolean }
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

export interface BookingDeps {
  stripe: () => Stripe;
  rpc: Rpc;
  secret: () => string;
  /** True only when the account's merchant card_payments capability is active. */
  chargesReady: (accountId: string) => Promise<boolean>;
  /** Readiness plus who Stripe bills for processing. When it's fittte (platform-managed accounts) the card fee is passed on. */
  chargeTerms?: (accountId: string) => Promise<{ ready: boolean; platformPaysFees: boolean }>;
  /** Turns on Apple Pay for the site on the partner's account. Paying by card works without it. */
  wallets?: (accountId: string) => Promise<void>;
  livemode: () => boolean;
  publishableKey: () => string | null;
  /** Error monitoring for problems nobody sees in the app. */
  report?: (error: unknown, extra: Record<string, unknown>) => void;
  /** Current time in ms (injectable for tests). */
  now?: () => number;
}

const fail = (error: string, status = 400) => json({ error }, status);
const idOf = (v: string | { id: string } | null | undefined) => typeof v === "string" ? v : v?.id ?? null;
/** The application fee: card processing plus fittte's cut (none). Never more than the booking amount, only sent when there is one. */
export const applicationFee = (amountCents: number, feeCents = cardProcessingFee(amountCents) + PLATFORM_FEE_CENTS) => {
  const fee = Math.max(0, Math.min(Math.round(feeCents), amountCents));
  return fee > 0 ? { application_fee_amount: fee } : {};
};

/** Card errors are for the buyer; invalid requests are our bugs and are logged. */
function describeStripeError(e: unknown): { message: string; status: number } {
  const err = e as { type?: string; code?: string; message?: string; requestId?: string };
  if (err.type === "StripeCardError") return { message: err.message ?? "Your card was declined.", status: 402 };
  if (err.type === "StripeInvalidRequestError") {
    console.error("Stripe invalid request (bug)", { code: err.code, requestId: err.requestId });
    return { message: "Something went wrong on our side. Try again later.", status: 500 };
  }
  if (err.type === "StripeConnectionError" || err.type === "StripeAPIError") return { message: "Couldn't reach Stripe. Try again in a moment.", status: 503 };
  return { message: "Payment couldn't be started. Try again.", status: 500 };
}

/** Apple Pay shows in embedded Checkout only where the domain is registered on the account that takes the payment. */
export const APPLE_PAY_DOMAIN = "www.fittte.com";
const registered = new Set<string>();
/** Registers the domain once per account: Stripe asks not to repeat it, so an existing one is looked for first. */
export async function registerApplePay(client: Stripe, accountId: string, seen = registered) {
  if (seen.has(accountId)) return;
  const on = { stripeAccount: accountId, timeout: 4000, maxNetworkRetries: 0 };
  const { data } = await client.paymentMethodDomains.list({ domain_name: APPLE_PAY_DOMAIN, limit: 1 }, on);
  if (!data.length) await client.paymentMethodDomains.create({ domain_name: APPLE_PAY_DOMAIN }, on);
  seen.add(accountId);
}

export function createBookingPayments(input: BookingDeps) {
  const deps = { ...input, now: input.now ?? (() => Date.now()) };
  const terms = async (accountId: string) => deps.chargeTerms ? deps.chargeTerms(accountId) : { ready: await deps.chargesReady(accountId), platformPaysFees: true };
  // Stripe-managed (older) accounts already pay Stripe's fee themselves; only platform-managed ones get it passed on.
  const feeFor = (amount: number, platformPaysFees: boolean) => applicationFee(amount, (platformPaysFees ? cardProcessingFee(amount) : 0) + PLATFORM_FEE_CENTS);
  const setStatus = (id: string, status: string, extra: { pi?: string; session?: string; error?: string; /** Who did it, so the other side gets told. */ actor?: string } = {}) =>
    deps.rpc("server_set_booking", { p_secret: deps.secret(), p_booking: id, p_status: status, p_payment_intent: extra.pi ?? null, p_session: extra.session ?? null,
      p_transfer: null, p_charge_error: extra.error ?? null, p_actor: extra.actor ?? null });
  const booking = async (id: string): Promise<ServerBooking | null> => {
    const { data, error } = await deps.rpc("server_booking", { p_secret: deps.secret(), p_booking: id });
    if (error) throw new Error("Couldn't load booking");
    return (data as ServerBooking | null) ?? null;
  };
  /** A connected-account event only counts if the booking belongs to that partner's account. */
  const owned = async (bookingId: string | undefined, account: string | undefined) => {
    if (!bookingId || !account) return null;
    const b = await booking(bookingId);
    return b && b.student_account === account ? b : null;
  };

  /**
   * Records a booking payment. If the booking can't take it (cancelled while Checkout was open, or already paid
   * another way), the client gets their money back instead of paying for nothing.
   */
  const recordPayment = async (b: ServerBooking, pi: string | null, account: string, session?: string) => {
    if (b.payment_intent && pi && b.payment_intent !== pi) { await returnPayment(b.id, pi, account); return false; }
    const { error } = await setStatus(b.id, "paid", { pi: pi ?? undefined, session });
    if (error) throw new Error("Couldn't record booking payment");
    if (!pi) return true;
    const after = await booking(b.id);
    if (after && after.payment_intent !== pi) { await returnPayment(b.id, pi, account); return false; }
    return true;
  };
  const returnPayment = async (bookingId: string, pi: string, account: string) => {
    try {
      await deps.stripe().refunds.create({ payment_intent: pi, refund_application_fee: false, metadata: { booking_id: bookingId, reason: "booking_not_open" } },
        { stripeAccount: account, idempotencyKey: `booking-return-${pi}` });
    } catch (e) { if ((e as { code?: string }).code !== "charge_already_refunded") throw e; }
    const { error } = await deps.rpc("server_note_payment_returned", { p_secret: deps.secret(), p_booking: bookingId });
    if (error) deps.report?.(new Error("Couldn't tell a client their payment was returned"), { booking: bookingId });
    deps.report?.(new Error("Returned a payment for a booking that wasn't open"), { booking: bookingId, payment_intent: pi });
  };

  return {
    setStatus, booking,

    /** Client pays an accepted booking with Checkout, created on the partner's connected account. */
    async checkout(b: ServerBooking, userId: string) {
      if (!deps.publishableKey()) return fail("Payments aren't set up yet.", 503);
      if (b.client_id !== userId) return fail("Only the client can pay for this booking.", 403);
      if (b.status !== "accepted") return fail(b.status === "paid" ? "This booking is already paid." : "The partner has to accept before you pay.", 409);
      if (b.starts_at && Date.parse(b.starts_at) <= deps.now()) return fail("This session's start time has passed. Book a new time with your partner.", 409);
      if (!b.student_account) return fail("This partner hasn't set up payouts yet. Message them, then try again.", 409);
      const t = await terms(b.student_account);
      if (!t.ready) return fail("This partner's Stripe account isn't ready to take payments yet. Message them, then try again.", 409);
      // The amount comes only from our own booking record, in cents.
      const amount = Math.round(b.amount_cents);
      if (!Number.isInteger(amount) || amount < 50) return fail("This booking has an invalid amount.", 409);
      const meta = { booking_id: b.id, kind: "booking", series_id: b.series_id ?? "" };
      // Checkout closes when the session starts, when that falls inside what Stripe allows (30 minutes to 24 hours).
      const start = b.starts_at ? Math.floor(Date.parse(b.starts_at) / 1000) : null;
      const left = start ? start - deps.now() / 1000 : null;
      const expires = start && left && left > 35 * 60 && left < 23.5 * 3600 ? start : null;
      await deps.wallets?.(b.student_account).catch((e) => deps.report?.(e, { account: b.student_account }));
      try {
        const session = await deps.stripe().checkout.sessions.create({
          mode: "payment",
          line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amount, product_data: { name: b.title } } }],
          // Weekly series: create a customer on the partner's account and save the card for the next sessions.
          ...(b.series_id ? { customer_creation: "always" as const } : {}),
          payment_intent_data: { ...feeFor(amount, t.platformPaysFees), metadata: meta,
            ...(b.series_id ? { setup_future_usage: "off_session" as const } : {}) },
          metadata: meta,
          client_reference_id: userId,
          // Only offer methods that complete in embedded Checkout.
          ui_mode: "embedded_page",
          redirect_on_completion: "never",
          ...(expires ? { expires_at: expires } : {}),
        }, { stripeAccount: b.student_account, idempotencyKey: `booking-checkout-${b.id}-${amount}-embedded-v4${expires ? `-${expires}` : ""}` });
        return json({ clientSecret: session.client_secret, publishableKey: deps.publishableKey(), stripeAccount: b.student_account });
      } catch (e) { const d = describeStripeError(e); return fail(d.message, d.status); }
    },

    /** Funds are already with the partner; completing only closes the booking and opens reviews. Either side can, once the session has ended. */
    async complete(b: ServerBooking, userId: string) {
      if (![b.client_id, b.student_id].includes(userId)) return fail("You can't complete this booking.", 403);
      if (b.status !== "paid") return fail("Only paid bookings can be completed.", 409);
      if (b.ends_at && Date.parse(b.ends_at) > deps.now()) return fail("You can mark this complete once the session has ended.", 409);
      const { error } = await setStatus(b.id, "completed", { actor: userId });
      if (error) return fail("Couldn't save. Try again.", 500);
      return json({ ok: true });
    },

    /**
     * Refund a paid session from the partner's balance. Clients can cancel and get refunded only before the session starts;
     * after that, problems go through a report. Partners can refund their client at any time, including after completion.
     */
    async refund(b: ServerBooking, userId: string) {
      const partner = b.student_id === userId;
      if (!partner && b.client_id !== userId) return fail("You can't cancel this booking.", 403);
      if (!b.payment_intent || !b.student_account) return fail("Only paid bookings can be refunded here.", 409);
      if (partner ? !["paid", "completed"].includes(b.status) : b.status !== "paid") return fail("Only paid bookings can be refunded here.", 409);
      if (!partner && b.starts_at && Date.parse(b.starts_at) <= deps.now())
        return fail("This session has already started, so it can't be cancelled for a refund. If something went wrong, report it from the booking and we'll look into it.", 409);
      try {
        await deps.stripe().refunds.create({ payment_intent: b.payment_intent, refund_application_fee: false, metadata: { booking_id: b.id } },
          { stripeAccount: b.student_account, idempotencyKey: `booking-refund-${b.id}` });
      } catch (e) { const d = describeStripeError(e); return fail(d.message, d.status); }
      const { error } = await setStatus(b.id, "refunded", { actor: userId });
      if (error) return fail("Refund sent, but the booking didn't update. Refresh in a minute.", 500);
      return json({ ok: true });
    },

    /** Connected-account events for bookings. Returns true when the event was a booking event. */
    async handleEvent(event: Stripe.Event): Promise<boolean> {
      if (event.livemode !== deps.livemode()) return false;
      const account = event.account;
      const scope = account ? { stripeAccount: account } : undefined;
      switch (event.type) {
        case "checkout.session.completed":
        case "checkout.session.async_payment_succeeded": {
          const s = event.data.object as Stripe.Checkout.Session;
          if (s.metadata?.kind !== "booking") return false;
          const b = await owned(s.metadata.booking_id, account);
          if (!b || s.payment_status !== "paid") return true;
          const pi = idOf(s.payment_intent);
          const recorded = await recordPayment(b, pi, account!, s.id);
          if (recorded && b.series_id && pi) {
            const intent = await deps.stripe().paymentIntents.retrieve(pi, {}, scope);
            const customer = idOf(intent.customer), pm = idOf(intent.payment_method);
            if (customer && pm) {
              const { error: e } = await deps.rpc("server_save_series_card", { p_secret: deps.secret(), p_series: b.series_id, p_customer: customer, p_payment_method: pm, p_account: account });
              if (e) throw new Error("Couldn't save the card for the series");
            }
          }
          return true;
        }
        case "payment_intent.succeeded": {
          const pi = event.data.object as Stripe.PaymentIntent;
          if (pi.metadata?.kind !== "booking") return false;
          const b = await owned(pi.metadata.booking_id, account);
          if (!b) return true;
          await recordPayment(b, pi.id, account!);
          return true;
        }
        case "payment_intent.payment_failed": {
          const pi = event.data.object as Stripe.PaymentIntent;
          if (pi.metadata?.kind !== "booking") return false;
          const b = await owned(pi.metadata.booking_id, account);
          if (!b || b.status !== "accepted") return true;
          const { error } = await deps.rpc("server_booking_charge_error", { p_secret: deps.secret(), p_booking: b.id,
            p_error: pi.last_payment_error?.code === "authentication_required" ? "Your bank asked to confirm this payment. Pay for this session to keep it." : "Your card was declined. Pay for this session to keep it." });
          if (error) throw new Error("Couldn't record the failed charge");
          return true;
        }
        case "charge.refunded": {
          const charge = event.data.object as Stripe.Charge;
          const piId = idOf(charge.payment_intent);
          if (!piId || !charge.refunded) return false;
          const pi = await deps.stripe().paymentIntents.retrieve(piId, {}, scope);
          if (pi.metadata?.kind !== "booking") return false;
          const b = await owned(pi.metadata.booking_id, account);
          // A returned duplicate payment isn't a refund of the booking itself.
          if (!b || b.payment_intent !== piId) return true;
          const { error } = await setStatus(b.id, "refunded");
          if (error) throw new Error("Couldn't record the refund");
          return true;
        }
        case "charge.dispute.created":
        case "charge.dispute.closed": {
          const d = event.data.object as Stripe.Dispute;
          const piId = idOf(d.payment_intent);
          if (!piId) return false;
          const pi = await deps.stripe().paymentIntents.retrieve(piId, {}, scope);
          if (pi.metadata?.kind !== "booking") return false;
          const b = await owned(pi.metadata.booking_id, account);
          if (!b || b.payment_intent !== piId) return true;
          // Closed: lost means the client has the money back; won or withdrawn puts the booking back.
          const { error } = await setStatus(b.id, event.type === "charge.dispute.created" ? "disputed" : d.status === "lost" ? "refunded" : "completed");
          if (error) throw new Error("Couldn't record the dispute");
          return true;
        }
        default:
          return false;
      }
    },

    /**
     * Daily job for weekly series: creates the coming week's sessions, then charges the saved card on the
     * partner's account for accepted sessions starting within two days. A failed charge leaves the session
     * accepted so the client can pay by hand.
     */
    async chargeDueSeries(): Promise<{ charged: number; failed: number; skipped: number }> {
      const { data, error } = await deps.rpc("server_series_due", { p_secret: deps.secret() });
      if (error) throw new Error("Couldn't load due sessions");
      let charged = 0, failed = 0, skipped = 0;
      for (const d of (data ?? []) as DueSession[]) {
        // Only charge partners whose card_payments capability is active right now.
        // One partner's Stripe problem must not stop everyone else's sessions from being charged.
        const t = d.account && d.account_enabled ? await terms(d.account).catch((e: unknown) => { deps.report?.(e, { booking: d.id }); return null; }) : null;
        if (!d.account || !t?.ready) { skipped++; continue; }
        const { data: claimed } = await deps.rpc("server_mark_charge_attempt", { p_secret: deps.secret(), p_booking: d.id });
        if (!claimed) continue;
        try {
          const pi = await deps.stripe().paymentIntents.create({
            amount: Math.round(d.amount_cents), currency: "usd", customer: d.customer, payment_method: d.payment_method, off_session: true, confirm: true,
            description: d.title, metadata: { booking_id: d.id, kind: "booking" }, ...feeFor(d.amount_cents, t.platformPaysFees),
          }, { stripeAccount: d.account, idempotencyKey: `series-charge-${d.id}` });
          if (pi.status === "succeeded") { await setStatus(d.id, "paid", { pi: pi.id }); charged++; }
          else { await deps.rpc("server_booking_charge_error", { p_secret: deps.secret(), p_booking: d.id, p_error: "Your card needs attention. Pay for this session to keep it." }); failed++; }
        } catch (e) {
          const code = (e as { code?: string }).code;
          if ((e as { type?: string }).type === "StripeInvalidRequestError") describeStripeError(e);
          const card = (e as { type?: string }).type === "StripeCardError";
          if (!card) deps.report?.(e, { booking: d.id });
          const msg = code === "authentication_required" ? "Your bank asked to confirm this payment. Pay for this session to keep it."
            : card ? "Your saved card was declined. Pay for this session to keep it." : "We couldn't charge your saved card. Pay for this session to keep it.";
          await deps.rpc("server_booking_charge_error", { p_secret: deps.secret(), p_booking: d.id, p_error: msg }); failed++;
        }
      }
      return { charged, failed, skipped };
    },

    /** Daily: complete paid sessions 48 hours after they end, and expire requests nobody acted on before the start time. */
    async closeOldBookings(): Promise<{ completed: number; expired: number }> {
      const { data, error } = await deps.rpc("server_close_old_bookings", { p_secret: deps.secret() });
      if (error) throw new Error("Couldn't close old bookings");
      return data as { completed: number; expired: number };
    },
  };
}

const service = createBookingPayments({
  stripe, rpc: (name, args) => db().rpc(name, args), secret: () => SECRET,
  chargesReady: async (accountId) => (await getChargeReadiness(accountId)).chargesEnabled,
  chargeTerms: async (accountId) => { const r = await getChargeReadiness(accountId); return { ready: r.chargesEnabled, platformPaysFees: r.platformPaysFees }; },
  wallets: (accountId) => registerApplePay(stripe(), accountId),
  livemode: () => paymentMode().livemode,
  publishableKey: () => billingConfiguration().publishableKey,
  report: (error, extra) => Sentry.captureException(error, { tags: { area: "bookings" }, extra }),
});

/** Unexpected failures still answer with JSON the app can show, and are reported. */
async function answer(run: () => Promise<Response>): Promise<Response> {
  try { return await run(); }
  catch (e) { Sentry.captureException(e, { tags: { area: "bookings" } }); return fail("Something went wrong on our side. Try again in a moment.", 503); }
}

async function load(req: Request): Promise<{ user: { id: string }; b: ServerBooking } | Response> {
    // Webhook secrets come from env or from destinations registered by /api/stripe/webhook-setup.
  if (!billingConfiguration().configured) return fail("Payments aren't open yet.", 503);
  const user = await userFrom(req);
  if (!user) return fail("Sign in again.", 401);
  const { bookingId } = (await req.json().catch(() => ({}))) as { bookingId?: string };
  if (typeof bookingId !== "string" || !/^[0-9a-f-]{36}$/i.test(bookingId)) return fail("Booking not found.", 404);
  const b = await service.booking(bookingId);
  if (!b) return fail("Booking not found.", 404);
  return { user, b };
}

const route = (run: (b: ServerBooking, userId: string) => Promise<Response>) => (req: Request) => answer(async () => {
  const r = await load(req);
  return r instanceof Response ? r : run(r.b, r.user.id);
});
export const pay = route(service.checkout);
export const complete = route(service.complete);
export const refund = route(service.refund);
export const handleBookingEvent = (event: Stripe.Event) => service.handleEvent(event);
export const closeOldBookings = () => service.closeOldBookings();
export async function chargeDueSeries() {
  if (!billingConfiguration().configured) return { charged: 0, failed: 0, skipped: 0 };
  return service.chargeDueSeries();
}

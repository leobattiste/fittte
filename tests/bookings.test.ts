import assert from "node:assert/strict";
import test from "node:test";
import type Stripe from "stripe";
import { applicationFee, cardProcessingFee, createBookingPayments, PLATFORM_FEE_CENTS, registerApplePay } from "../lib/booking-payments";

type Call = { name: string; args: unknown[] };
const BOOKING = { id: "11111111-1111-4111-8111-111111111111", client_id: "client", student_id: "partner", status: "accepted", amount_cents: 2200, fee_cents: 0,
  title: "Weightlifting", series_id: null as string | null, payment_intent: null as string | null, student_account: "acct_partner", student_enabled: true,
  starts_at: undefined as string | undefined, ends_at: undefined as string | undefined };

function fixture(opts: { ready?: boolean; partnerPaysStripe?: boolean; booking?: Partial<typeof BOOKING>; now?: number; badAccount?: string; due?: unknown[]; piStatus?: string; piMeta?: Record<string, string> } = {}) {
  const calls: Call[] = [];
  const call = (name: string, ...args: unknown[]) => { calls.push({ name, args }); };
  const b = { ...BOOKING, ...opts.booking };
  const client = {
    checkout: { sessions: { create: async (...a: unknown[]) => { call("checkout.create", ...a); return { client_secret: "test_embedded_session" }; } } },
    refunds: { create: async (...a: unknown[]) => { call("refunds.create", ...a); return { id: "re_1" }; } },
    paymentIntents: {
      create: async (...a: unknown[]) => { call("pi.create", ...a); return { id: "pi_series", status: opts.piStatus ?? "succeeded" }; },
      retrieve: async (...a: unknown[]) => { call("pi.retrieve", ...a); return { id: "pi_1", customer: "cus_on_partner", payment_method: "pm_1", metadata: opts.piMeta ?? { kind: "booking", booking_id: b.id } }; },
    },
  } as unknown as Stripe;
  const rpc = async (name: string, args: Record<string, unknown>) => {
    call(name, args);
    if (name === "server_booking") return { data: { ...b }, error: null };
    // Like the database: only open bookings can be paid, and the first payment recorded is the one that counts.
    if (name === "server_set_booking") {
      const to = args.p_status as string;
      if (to !== "paid" || b.status === "accepted") { b.status = to; b.payment_intent ??= (args.p_payment_intent as string | null) ?? null; }
      return { data: null, error: null };
    }
    if (name === "server_series_due") return { data: opts.due ?? [], error: null };
    if (name === "server_mark_charge_attempt") return { data: true, error: null };
    return { data: null, error: null };
  };
  const svc = createBookingPayments({ stripe: () => client, rpc, secret: () => "s", chargesReady: async (id) => { if (id === opts.badAccount) throw new Error("Stripe is down"); return opts.ready ?? true; }, ...(opts.now ? { now: () => opts.now! } : {}),
    ...(opts.partnerPaysStripe ? { chargeTerms: async () => ({ ready: opts.ready ?? true, platformPaysFees: false }) } : {}), livemode: () => false, publishableKey: () => "pk_test_x" });
  return { svc, calls, b };
}
const ev = (type: string, object: unknown, account = "acct_partner") => ({ id: "evt", type, account, livemode: false, data: { object } } as unknown as Stripe.Event);
const rpcStatus = (calls: Call[]) => calls.filter((c) => c.name === "server_set_booking").map((c) => (c.args[0] as { p_status: string }).p_status);

test("checkout is a direct charge on the partner's account with a server-computed amount and idempotency key", async () => {
  const { svc, calls, b } = fixture();
  const res = await svc.checkout(b, "client");
  assert.equal(res.status, 200);
  const [params, options] = calls.find((c) => c.name === "checkout.create")!.args as [Stripe.Checkout.SessionCreateParams, Stripe.RequestOptions];
  assert.equal(options.stripeAccount, "acct_partner");
  assert.equal(options.idempotencyKey, `booking-checkout-${b.id}-2200-embedded-v4`);
  assert.equal(params.ui_mode, "embedded_page", "checkout stays in the app");
  assert.equal(params.redirect_on_completion, "never");
  assert.equal("return_url" in params, false);
  assert.equal((await res.json()).clientSecret, "test_embedded_session");
  assert.equal("success_url" in params, false);
  assert.equal(params.line_items?.[0].price_data?.unit_amount, 2200);
  assert.equal(params.payment_intent_data?.application_fee_amount, 94, "Stripe's card fee passed on: 2.9% of $22 + 30¢, no fittte cut");
  assert.equal("on_behalf_of" in (params.payment_intent_data ?? {}), false);
  assert.equal("transfer_data" in (params.payment_intent_data ?? {}), false);
  assert.equal(PLATFORM_FEE_CENTS, 0);
});

test("the application fee is Stripe's card fee (2.9% + 30¢) plus no fittte cut, never more than the booking", () => {
  assert.equal(cardProcessingFee(2500), 103);
  assert.deepEqual(applicationFee(2500), { application_fee_amount: 103 });
  assert.deepEqual(applicationFee(2200, 0), {});
  assert.deepEqual(applicationFee(2200, 300), { application_fee_amount: 300 });
  assert.deepEqual(applicationFee(2200, 9999), { application_fee_amount: 2200 });
});

test("no charge until the partner's card_payments capability is active", async () => {
  const { svc, calls, b } = fixture({ ready: false });
  assert.equal((await svc.checkout(b, "client")).status, 409);
  assert.equal(calls.some((c) => c.name === "checkout.create"), false);
});

test("only the client can pay, and only after the partner accepts", async () => {
  assert.equal((await fixture().svc.checkout(BOOKING, "someone")).status, 403);
  assert.equal((await fixture().svc.checkout({ ...BOOKING, status: "requested" }, "client")).status, 409);
});

test("weekly series saves the card on the partner's account", async () => {
  const { svc, calls, b } = fixture({ booking: { series_id: "series-1" } });
  await svc.checkout(b, "client");
  const [params] = calls.find((c) => c.name === "checkout.create")!.args as [Stripe.Checkout.SessionCreateParams];
  assert.equal(params.payment_intent_data?.setup_future_usage, "off_session");
  await svc.handleEvent(ev("checkout.session.completed", { id: "cs_1", payment_status: "paid", payment_intent: "pi_1", metadata: { kind: "booking", booking_id: b.id, series_id: "series-1" } }));
  assert.deepEqual(calls.find((c) => c.name === "pi.retrieve")?.args[2], { stripeAccount: "acct_partner" });
  assert.deepEqual(calls.find((c) => c.name === "server_save_series_card")?.args[0], { p_secret: "s", p_series: "series-1", p_customer: "cus_on_partner", p_payment_method: "pm_1", p_account: "acct_partner" });
});

test("completing a booking moves no money", async () => {
  const { svc, calls, b } = fixture({ booking: { status: "paid", payment_intent: "pi_1" } });
  assert.equal((await svc.complete(b, "client")).status, 200);
  assert.deepEqual(rpcStatus(calls), ["completed"]);
  assert.equal(calls.some((c) => c.name.includes("transfer")), false);
});

test("refunds run on the partner's account; the card fee isn't returned, just as Stripe keeps its fee", async () => {
  const { svc, calls, b } = fixture({ booking: { status: "paid", payment_intent: "pi_1" } });
  assert.equal((await svc.refund(b, "partner")).status, 200);
  const [params, options] = calls.find((c) => c.name === "refunds.create")!.args as [Stripe.RefundCreateParams, Stripe.RequestOptions];
  assert.equal(params.payment_intent, "pi_1");
  assert.equal(params.refund_application_fee, false);
  assert.deepEqual(options, { stripeAccount: "acct_partner", idempotencyKey: `booking-refund-${b.id}` });
});

test("connected-account events update the booking only for the partner who owns it", async () => {
  const { svc, calls, b } = fixture();
  await svc.handleEvent(ev("checkout.session.completed", { id: "cs_1", payment_status: "paid", payment_intent: "pi_1", metadata: { kind: "booking", booking_id: b.id } }, "acct_intruder"));
  assert.deepEqual(rpcStatus(calls), []);
  await svc.handleEvent(ev("payment_intent.succeeded", { id: "pi_1", metadata: { kind: "booking", booking_id: b.id } }));
  await svc.handleEvent(ev("charge.refunded", { id: "ch_1", refunded: true, payment_intent: "pi_1" }));
  await svc.handleEvent(ev("charge.dispute.created", { id: "dp_1", payment_intent: "pi_1" }));
  assert.deepEqual(rpcStatus(calls), ["paid", "refunded", "disputed"]);
});

test("a failed payment records the error without changing the booking", async () => {
  const { svc, calls, b } = fixture();
  await svc.handleEvent(ev("payment_intent.payment_failed", { id: "pi_1", metadata: { kind: "booking", booking_id: b.id }, last_payment_error: { code: "card_declined" } }));
  assert.equal(calls.some((c) => c.name === "server_booking_charge_error"), true);
  assert.deepEqual(rpcStatus(calls), []);
});

test("series charges run on the partner's account and skip partners who aren't ready", async () => {
  const due = [
    { id: "b1", amount_cents: 2200, fee_cents: 0, title: "Run", customer: "cus_1", payment_method: "pm_1", account: "acct_partner", account_enabled: true },
    { id: "b2", amount_cents: 2200, fee_cents: 0, title: "Run", customer: "cus_2", payment_method: "pm_2", account: "acct_other", account_enabled: false },
  ];
  const { svc, calls } = fixture({ due });
  assert.deepEqual(await svc.chargeDueSeries(), { charged: 1, failed: 0, skipped: 1 });
  const creates = calls.filter((c) => c.name === "pi.create");
  assert.equal(creates.length, 1);
  assert.deepEqual(creates[0].args[1], { stripeAccount: "acct_partner", idempotencyKey: "series-charge-b1" });
  assert.equal((creates[0].args[0] as Stripe.PaymentIntentCreateParams).off_session, true);
});

const HOUR = 3600e3;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

test("clients can cancel and get refunded only before the session starts; partners can refund any time", async () => {
  const before = fixture({ booking: { status: "paid", payment_intent: "pi_1", starts_at: at(2 * HOUR), ends_at: at(3 * HOUR) } });
  assert.equal((await before.svc.refund(before.b, "client")).status, 200);

  const after = fixture({ booking: { status: "paid", payment_intent: "pi_1", starts_at: at(-3 * HOUR), ends_at: at(-2 * HOUR) } });
  const r = await after.svc.refund(after.b, "client");
  assert.equal(r.status, 409);
  assert.match((await r.json()).error, /report it/);
  assert.equal(after.calls.some((c) => c.name === "refunds.create"), false);
  assert.equal((await after.svc.refund(after.b, "partner")).status, 200);

  const done = fixture({ booking: { status: "completed", payment_intent: "pi_1", starts_at: at(-50 * HOUR), ends_at: at(-49 * HOUR) } });
  assert.equal((await done.svc.refund(done.b, "client")).status, 409);
  assert.equal((await done.svc.refund(done.b, "partner")).status, 200);
});

test("either side can mark a paid session complete, but only after it ends", async () => {
  const early = fixture({ booking: { status: "paid", payment_intent: "pi_1", starts_at: at(-HOUR / 2), ends_at: at(HOUR / 2) } });
  assert.equal((await early.svc.complete(early.b, "client")).status, 409);
  const ended = fixture({ booking: { status: "paid", payment_intent: "pi_1", starts_at: at(-2 * HOUR), ends_at: at(-HOUR) } });
  assert.equal((await ended.svc.complete(ended.b, "partner")).status, 200);
  assert.equal((await ended.svc.complete(ended.b, "stranger")).status, 403);
});

test("clients can't pay once the session's start time has passed", async () => {
  const late = fixture({ booking: { status: "accepted", starts_at: at(-HOUR), ends_at: at(0) } });
  assert.equal((await late.svc.checkout(late.b, "client")).status, 409);
  assert.equal(late.calls.some((c) => c.name === "checkout.create"), false);
});

test("older Stripe-managed accounts already pay Stripe's fee themselves, so no fee is passed on", async () => {
  const { svc, calls, b } = fixture({ partnerPaysStripe: true, booking: { starts_at: at(48 * HOUR) } });
  assert.equal((await svc.checkout(b, "client")).status, 200);
  const [params] = calls.find((c) => c.name === "checkout.create")!.args as [Stripe.Checkout.SessionCreateParams];
  assert.equal(params.payment_intent_data?.application_fee_amount, undefined);
});

const checkoutDone = (id: string, pi: string) => ev("checkout.session.completed", { id: `cs_${pi}`, payment_status: "paid", payment_intent: pi, metadata: { kind: "booking", booking_id: id } });

test("paying for a booking that was cancelled meanwhile sends the money back", async () => {
  const { svc, calls, b } = fixture({ booking: { status: "cancelled" } });
  await svc.handleEvent(checkoutDone(b.id, "pi_late"));
  const refund = calls.find((c) => c.name === "refunds.create");
  assert.equal((refund?.args[0] as { payment_intent: string }).payment_intent, "pi_late");
  assert.deepEqual(refund?.args[1], { stripeAccount: "acct_partner", idempotencyKey: "booking-return-pi_late" });
  assert.equal(b.status, "cancelled");
});

test("a second payment for a paid booking is returned and doesn't cancel the booking", async () => {
  const { svc, calls, b } = fixture({ booking: { status: "paid", payment_intent: "pi_first" } });
  await svc.handleEvent(checkoutDone(b.id, "pi_second"));
  assert.equal((calls.find((c) => c.name === "refunds.create")?.args[0] as { payment_intent: string }).payment_intent, "pi_second");
  await svc.handleEvent(ev("charge.refunded", { id: "ch_2", refunded: true, payment_intent: "pi_second" }));
  assert.equal(b.status, "paid");
  assert.equal(b.payment_intent, "pi_first");
});

test("duplicate deliveries of the same payment never refund it", async () => {
  const { svc, calls, b } = fixture();
  await svc.handleEvent(checkoutDone(b.id, "pi_1"));
  await svc.handleEvent(ev("payment_intent.succeeded", { id: "pi_1", metadata: { kind: "booking", booking_id: b.id } }));
  assert.equal(calls.some((c) => c.name === "refunds.create"), false);
});

test("closed disputes settle the booking: lost is a refund, won puts it back", async () => {
  for (const [status, expected] of [["lost", "refunded"], ["won", "completed"], ["warning_closed", "completed"]]) {
    const { svc, calls } = fixture({ booking: { status: "disputed", payment_intent: "pi_1" } });
    await svc.handleEvent(ev("charge.dispute.closed", { id: "dp_1", status, payment_intent: "pi_1" }));
    assert.deepEqual(rpcStatus(calls), [expected]);
  }
});

test("checkout closes at the session's start time when that's within a day", async () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const soon = fixture({ now, booking: { starts_at: "2026-12-23T18:00:00Z" } });
  await soon.svc.checkout(soon.b, "client");
  const [params, options] = soon.calls.find((c) => c.name === "checkout.create")!.args as [{ expires_at?: number }, { idempotencyKey: string }];
  assert.equal(params.expires_at, Date.parse("2026-12-23T18:00:00Z") / 1000);
  assert.ok(options.idempotencyKey.endsWith(`-v4-${params.expires_at}`));
  const later = fixture({ now, booking: { starts_at: "2026-12-30T18:00:00Z" } });
  await later.svc.checkout(later.b, "client");
  assert.equal((later.calls.find((c) => c.name === "checkout.create")!.args[0] as { expires_at?: number }).expires_at, undefined);
});

test("one partner's Stripe problem doesn't stop other weekly charges", async () => {
  const due = (id: string, account: string) => ({ id, amount_cents: 2200, fee_cents: 0, title: "Yoga", customer: "cus", payment_method: "pm", account, account_enabled: true });
  const { svc } = fixture({ badAccount: "acct_bad", due: [due("a", "acct_bad"), due("b", "acct_partner")] });
  assert.deepEqual(await svc.chargeDueSeries(), { charged: 1, failed: 0, skipped: 1 });
});

test("the person who refunds or completes is passed on, so the other side is told", async () => {
  const a = fixture({ booking: { status: "paid", payment_intent: "pi_1", starts_at: new Date(Date.now() + 864e5).toISOString() } });
  await a.svc.refund(a.b, a.b.client_id);
  const set = a.calls.find((c) => c.name === "server_set_booking")!.args[0] as { p_actor: string };
  assert.equal(set.p_actor, a.b.client_id);
});

test("Apple Pay's domain is registered once per partner account, and never twice at Stripe", async () => {
  const calls: string[] = []; let there = false;
  const client = { paymentMethodDomains: {
    list: async (_: unknown, o: { stripeAccount: string }) => { calls.push(`list ${o.stripeAccount}`); return { data: there ? [{ id: "pmd_1" }] : [] }; },
    create: async (d: { domain_name: string }, o: { stripeAccount: string }) => { calls.push(`create ${d.domain_name} ${o.stripeAccount}`); there = true; },
  } } as unknown as Stripe;
  const seen = new Set<string>();
  await registerApplePay(client, "acct_a", seen); await registerApplePay(client, "acct_a", seen);
  assert.deepEqual(calls, ["list acct_a", "create www.fittte.com acct_a"]);
  await registerApplePay(client, "acct_a", new Set());
  assert.equal(calls.at(-1), "list acct_a");
});
test("checkout still opens when Apple Pay can't be turned on", async () => {
  let reported = 0;
  const svc = createBookingPayments({ stripe: () => ({ checkout: { sessions: { create: async () => ({ client_secret: "cs" }) } } }) as unknown as Stripe, rpc: async () => ({ data: null, error: null }), secret: () => "s", chargesReady: async () => true,
    wallets: async () => { throw new Error("no"); }, livemode: () => false, publishableKey: () => "pk_test_x", report: () => { reported++; } });
  assert.equal((await svc.checkout(BOOKING, "client")).status, 200);
  assert.equal(reported, 1);
});

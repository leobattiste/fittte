import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { cardFee } from "../lib/direct-charge";
import { createDeposits, registerApplePay, type DepositDeps } from "../lib/deposits";

const NOW = Date.parse("2026-12-26T12:00:00Z"), at = (min: number) => new Date(NOW + min * 6e4).toISOString();
type Row = Record<string, unknown>;
function setup(row: Row = {}, o: { ready?: boolean; paid?: string; failRefund?: string; intentStatus?: string } = {}) {
  const a: Row = { id: "a1", client_id: "client", barber_id: "barber", status: "held", deposit: "due", deposit_cents: 1000, title: "Haircut", hold_until: at(15), starts_at: at(3000), payment_intent: null, account: "acct_b", enabled: true, ...row };
  const calls: { name: string; args: unknown[] }[] = [], reports: unknown[] = [];
  const stripe = {
    checkout: { sessions: { create: async (...args: unknown[]) => { calls.push({ name: "session", args }); return { client_secret: "cs_secret" }; } } },
    refunds: { create: async (...args: unknown[]) => { calls.push({ name: "refund", args }); if (o.failRefund) throw Object.assign(new Error("x"), { code: o.failRefund }); return {}; } },
    paymentIntents: { create: async (...args: unknown[]) => { calls.push({ name: "intent", args }); return { id: "pi_1" }; }, retrieve: async (id: string) => ({ id, status: o.intentStatus ?? "requires_payment_method", client_secret: "intent_secret", metadata: { kind: "deposit", appointment_id: "a1" } }) },
  } as unknown as Stripe;
  const deps: DepositDeps = {
    stripe: () => stripe, secret: () => "s", livemode: () => true, publishableKey: () => "pk", now: () => NOW, terms: async () => ({ ready: o.ready ?? true, platformPaysFees: true }), report: (e) => reports.push(e),
    rpc: async (name, args) => { calls.push({ name, args: [args] }); return { error: null, data: name === "server_appointment" ? a : name === "server_deposit_paid" ? o.paid ?? "confirmed" : name === "server_daily" ? { completed: 1, reminded: 2, let_go: 0 } : name === "server_refunds_due" ? ["a1"] : null }; },
  };
  return { d: createDeposits(deps), a: a as never, calls, reports, named: (n: string) => calls.filter((c) => c.name === n) };
}
const event = (type: string, object: object, account: string | undefined = "acct_b", livemode = true) => ({ type, livemode, account, data: { object } }) as unknown as Stripe.Event;

test("a deposit is charged on the barber's account for exactly the held amount, passing on only Stripe's fee", async () => {
  const s = setup(); const r = await s.d.checkout(s.a, "client"); assert.equal(r.status, 200);
  const [params, opts] = s.named("session")[0].args as [Stripe.Checkout.SessionCreateParams, { stripeAccount: string }];
  assert.equal(opts.stripeAccount, "acct_b"); assert.equal(params.line_items![0].price_data!.unit_amount, 1000);
  assert.equal(params.payment_intent_data!.application_fee_amount, 59); assert.equal(cardFee(1000), 59);
  assert.ok(params.expires_at! >= NOW / 1000 + 30 * 60, "Stripe refuses less than 30 minutes");
});
test("only the client can pay, only while the time is held, only when the barber can take cards", async () => {
  const status = async (row: Row, who = "client", o = {}) => { const s = setup(row, o); const r = await s.d.checkout(s.a, who); assert.equal(s.named("session").length, 0); return r.status; };
  assert.equal(await status({}, "barber"), 403); assert.equal(await status({ hold_until: at(-1) }), 409); assert.equal(await status({ status: "confirmed" }), 409);
  assert.equal(await status({ account: null }), 409); assert.equal(await status({}, "client", { ready: false }), 409); assert.equal(await status({ deposit_cents: 0 }), 409);
});
test("a paid checkout confirms; if the time was taken the money goes back", async () => {
  const paid = event("checkout.session.completed", { metadata: { kind: "deposit", appointment_id: "a1" }, payment_status: "paid", payment_intent: "pi_1" });
  const ok = setup(); assert.equal(await ok.d.handleEvent(paid), true); assert.equal(ok.named("refund").length, 0); assert.equal(ok.named("server_deposit_paid").length, 1);
  const gone = setup({}, { paid: "return" }); await gone.d.handleEvent(paid);
  assert.deepEqual((gone.named("refund")[0].args as [Row, Row])[1], { stripeAccount: "acct_b", idempotencyKey: "deposit-refund-pi_1" }); assert.equal(gone.reports.length, 1);
});
test("events from another account, the other mode, or without an account change nothing", async () => {
  const o = { metadata: { kind: "deposit", appointment_id: "a1" }, payment_status: "paid", payment_intent: "pi_1" }, type = "checkout.session.completed";
  for (const e of [event(type, o, "acct_other"), event(type, o, "acct_b", false), { ...event(type, o), account: undefined } as Stripe.Event]) { const s = setup(); await s.d.handleEvent(e); assert.equal(s.named("server_deposit_paid").length, 0); }
});
test("a cancellation refunds once, is safe to repeat, and never refunds a kept deposit", async () => {
  const s = setup({ status: "cancelled", deposit: "refund_due", payment_intent: "pi_1" }, { failRefund: "charge_already_refunded" });
  assert.equal(await s.d.payBack(s.a), true); assert.equal(s.named("server_deposit_refunded").length, 1);
  for (const deposit of ["kept", "paid", "none", "refunded"]) { const k = setup({ deposit, payment_intent: "pi_1" }); assert.equal(await k.d.payBack(k.a), false); assert.equal(k.named("refund").length, 0); }
});
test("a refund made in Stripe and a lost dispute are recorded; a partial refund isn't", async () => {
  const s = setup({ payment_intent: "pi_1", deposit: "paid", status: "confirmed" });
  await s.d.handleEvent(event("charge.refunded", { payment_intent: "pi_1", refunded: false })); assert.equal(s.named("server_deposit_refunded").length, 0);
  await s.d.handleEvent(event("charge.refunded", { payment_intent: "pi_1", refunded: true })); await s.d.handleEvent(event("charge.dispute.closed", { payment_intent: "pi_1", status: "lost" })); assert.equal(s.named("server_deposit_refunded").length, 2);
  await s.d.handleEvent(event("charge.refunded", { payment_intent: "pi_other", refunded: true })); assert.equal(s.named("server_deposit_refunded").length, 2);
});
test("the daily job sends refunds that are still owed", async () => {
  const s = setup({ status: "cancelled", deposit: "refund_due", payment_intent: "pi_1" });
  assert.deepEqual(await s.d.daily(), { completed: 1, reminded: 2, let_go: 0, refunded: 1, stuck: 0 });
});
test("Apple Pay is registered once per account", async () => {
  let made = 0, has = false; const client = { paymentMethodDomains: { list: async () => ({ data: has ? [{}] : [] }), create: async () => { made++; has = true; } } } as unknown as Stripe, seen = new Set<string>();
  await registerApplePay(client, "acct_1", "x.com", seen); await registerApplePay(client, "acct_1", "x.com", seen); await registerApplePay(client, "acct_1", "x.com", new Set()); assert.equal(made, 1);
});


test("native checkout resumes one intent with the held price and the barber's account", async () => {
  const s = setup();
  const first = await s.d.checkout(s.a, "client", { native: true });
  const again = await s.d.checkout(s.a, "client", { native: true });
  assert.deepEqual(await first.json(), { clientSecret: "intent_secret", publishableKey: "pk", stripeAccount: "acct_b", intent: "pi_1" });
  assert.equal(again.status, 200);
  const [[params, options], [, retryOptions]] = s.named("intent").map((call) => call.args) as [Stripe.PaymentIntentCreateParams, { stripeAccount: string; idempotencyKey: string }][];
  assert.equal(params.amount, 1000);
  assert.equal(params.application_fee_amount, 59);
  assert.equal(params.metadata?.appointment_id, "a1");
  assert.equal(options.stripeAccount, "acct_b");
  assert.equal(options.idempotencyKey, retryOptions.idempotencyKey);
  assert.equal(s.named("server_deposit_paid").length, 0);
  assert.equal((await s.d.checkout(s.a, "someone", { native: true })).status, 403);
  assert.equal(s.named("intent").length, 2);
});

test("native checkout reports an already completed intent without prompting payment twice", async () => {
  const s = setup({}, { intentStatus: "succeeded" });
  const r = await s.d.checkout(s.a, "client", { native: true });
  assert.deepEqual(await r.json(), { paid: true });
  assert.equal(s.named("server_deposit_paid").length, 1);
});

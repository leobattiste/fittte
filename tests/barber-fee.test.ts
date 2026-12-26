import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { BARBER_FEE_CENTS, createBarberFee } from "../lib/barber-fee";

type S = { status: string; ready: boolean; paid: boolean; attempt: string; session: string | null; missing: string[] };
function setup(state: S | null, sessionOver: object = {}) {
  let made = 0, session: Record<string, unknown> | null = null; const calls: { name: string; args: Record<string, unknown> }[] = [];
  const stripe = { checkout: { sessions: {
    create: async (p: Stripe.Checkout.SessionCreateParams, o: { idempotencyKey: string }) => { made++; session = { id: `cs_${made}`, client_secret: `sec_${made}`, status: "open", payment_status: "unpaid", livemode: true, metadata: p.metadata, amount_total: p.line_items![0].price_data!.unit_amount, key: o.idempotencyKey }; return session; },
    retrieve: async () => ({ ...session, ...sessionOver }), list: async () => ({ data: [{ id: "cs_1", metadata: { user_id: "u" } }] }) } },
    paymentIntents: { retrieve: async () => ({ metadata: { kind: "barber_fee", user_id: "u" } }) } } as unknown as Stripe;
  const fee = createBarberFee({ user: async () => ({ id: "u", email: "u@x.com" }), billing: () => ({ configured: true, livemode: true, publishableKey: "pk" }), stripe: () => stripe, secret: () => "s",
    rpc: async (name, args) => { calls.push({ name, args }); if (name === "server_barber_fee" && state) { if (args.p_expired) { state.attempt += "x"; state.session = null; } else if (args.p_session) state.session = args.p_session as string; } return { data: name === "server_barber_fee" ? state && { ...state } : {}, error: null }; } });
  return { fee, calls, count: () => made, pay: async () => { const r = await fee.pay(new Request("https://x")); return { status: r.status, body: await r.json() as Record<string, unknown> }; } };
}
const fresh = (o: Partial<S> = {}): S => ({ status: "draft", ready: true, paid: false, attempt: "a", session: null, missing: [], ...o });

test("the fee is $50 and only a finished page can pay it", async () => {
  assert.equal(BARBER_FEE_CENTS, 5000);
  for (const status of ["draft", "live", "removed"]) { const s = setup(fresh({ status, ready: false })); assert.equal((await s.pay()).status, 409); assert.equal(s.count(), 0); }
  assert.equal((await setup(null).pay()).status, 409); assert.equal((await setup(fresh({ paid: true })).pay()).body.paid, true);
});
test("an open checkout is reused; a paid one is never opened again; an expired one is replaced", async () => {
  const s = setup(fresh()); assert.equal((await s.pay()).body.clientSecret, "sec_1"); assert.equal((await s.pay()).body.clientSecret, "sec_1"); assert.equal(s.count(), 1);
  assert.equal((await setupPaid({ payment_status: "paid" })).body.confirming, true); assert.equal((await setupPaid({ status: "expired" })).body.clientSecret, "sec_2");
  assert.equal((await setupPaid({ metadata: { kind: "barber_fee", user_id: "someone" } })).status, 409); assert.equal((await setupPaid({ amount_total: 3900 })).status, 409);
});
async function setupPaid(over: object) { const s = setup(fresh(), over); await s.pay(); return s.pay(); }
test("only the exact paid fee counts, and a full refund takes the page down", async () => {
  const ev = (type: string, object: object, more: object = {}) => ({ type, livemode: true, data: { object }, ...more }) as unknown as Stripe.Event, ok = { id: "cs_1", metadata: { kind: "barber_fee", user_id: "u" }, payment_status: "paid", amount_total: 5000, currency: "usd" };
  const s = setup(fresh()); const n = (x: string) => s.calls.filter((c) => c.name === x).length;
  await s.fee.handleEvent(ev("checkout.session.completed", { ...ok, amount_total: 100 })); await s.fee.handleEvent(ev("checkout.session.completed", { ...ok, payment_status: "unpaid" })); await s.fee.handleEvent(ev("checkout.session.completed", ok, { account: "acct_x" })); assert.equal(n("server_barber_fee_paid"), 0);
  await s.fee.handleEvent(ev("checkout.session.completed", ok)); assert.equal(n("server_barber_fee_paid"), 1);
  await s.fee.handleEvent(ev("charge.refunded", { payment_intent: "pi", refunded: false })); assert.equal(n("server_barber_fee_reversed"), 0);
  await s.fee.handleEvent(ev("charge.refunded", { payment_intent: "pi", refunded: true })); assert.equal(n("server_barber_fee_reversed"), 1);
});

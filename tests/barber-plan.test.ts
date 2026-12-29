import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { createBarberPlan } from "../lib/barber-plan";
import { PLANS, TRIAL_DAYS } from "../lib/plans";

type S = Record<string, unknown>;
const fresh = (o: S = {}): S => ({ page: "draft", ready: true, waived: false, attempt: "a", session: null, customer: null, subscription: null, status: "none", every: null, cancels: false, trial_used: false, ...o });
function setup(state: S | null, o: { sub?: S; session?: S; setupIntent?: S; checkoutGate?: string } = {}) {
  const made: Stripe.Checkout.SessionCreateParams[] = [], updates: S[] = [], calls: { name: string; args: S }[] = [], cancelled: string[] = [];
  const session: S = { id: "cs_1", client_secret: "sec_1", status: "open", livemode: true, metadata: { kind: "barber_plan", user_id: "u", every: "month", cents: "1499" }, subscription: "sub_1", customer: "cus_1", ...o.session };
  const sub: S = { id: "sub_1", status: "trialing", customer: "cus_1", livemode: true, trial_end: 1800000000, cancel_at_period_end: false, cancel_at: null, metadata: { kind: "barber_plan", user_id: "u" }, items: { data: [{ id: "si", current_period_end: 1800000000, price: { unit_amount: 1400, recurring: { interval: "month" } } }] }, ...o.sub };
  const stripe = { products: { create: async () => { throw Object.assign(new Error("x"), { code: "resource_already_exists" }); } },
    checkout: { sessions: { create: async (p: Stripe.Checkout.SessionCreateParams) => { made.push(p); return { ...session, id: `cs_${made.length}`, client_secret: `sec_${made.length}`, metadata: p.metadata, url: p.ui_mode === "hosted" ? "https://checkout.stripe.com/c/pay/cs_1" : null }; }, retrieve: async () => session, expire: async () => ({}) } },
    setupIntents: { retrieve: async () => ({ id: "seti_card", livemode: true, status: "succeeded", customer: "cus_1", payment_method: "pm_own", metadata: { kind: "barber_plan_card", user_id: "u", subscription: "sub_1" }, ...o.setupIntent }) },
    subscriptions: { retrieve: async () => sub, update: async (_: string, p: S) => { updates.push(p); return sub; }, cancel: async (id: string) => { cancelled.push(id); return sub; } }, invoices: { list: async () => ({ data: [] }) } } as unknown as Stripe;
  const plan = createBarberPlan({ user: async () => ({ id: "u", email: "u@x.com" }), billing: () => ({ configured: true, livemode: true, publishableKey: "pk" }), stripe: () => stripe, secret: () => "s",
    rpc: async (name, args) => { calls.push({ name, args }); if (name === "server_barber_plan_checkout") return { data: { outcome: o.checkoutGate ?? "ok" }, error: null }; if (name === "server_barber_plan" && state) { if (args.p_expired) { state.attempt += "x"; state.session = null; } else if (args.p_session) state.session = args.p_session; return { data: { ...state }, error: null }; } return { data: name === "server_plans_due" ? [{ user: "g", subscription: "sub_g", gone: true, removed: false }, { user: "u", subscription: "sub_1", gone: false, removed: true }] : state && { kept: true }, error: null }; } });
  const act = async (body: S) => { const r = await plan.act(new Request("https://x", { method: "POST", body: JSON.stringify(body) })); return { status: r.status, body: await r.json() as S }; };
  return { plan, act, made, updates, calls, cancelled, sets: () => calls.filter((c) => c.name === "server_barber_plan_set") };
}
const ev = (type: string, object: S, more: S = {}) => ({ type, livemode: true, data: { object }, ...more }) as unknown as Stripe.Event;

test("$14.99 a month or $140.99 a year, seven days free once", async () => {
  assert.deepEqual([PLANS.month.cents, PLANS.year.cents, TRIAL_DAYS], [1499, 14099, 7]);
  const m = setup(fresh()); assert.equal((await m.act({ action: "start", every: "month" })).body.clientSecret, "sec_1");
  const p = m.made[0]; assert.equal(p.mode, "subscription"); assert.equal(p.line_items![0].price_data!.unit_amount, 1499); assert.equal(p.subscription_data!.trial_period_days, 7); assert.equal(p.payment_method_collection, "always"); assert.equal(p.ui_mode, "embedded_page");
  const y = setup(fresh({ trial_used: true, customer: "cus_1" })); await y.act({ action: "start", every: "year" });
  assert.equal(y.made[0].line_items![0].price_data!.unit_amount, 14099); assert.equal(y.made[0].line_items![0].price_data!.recurring!.interval, "year"); assert.equal(y.made[0].subscription_data!.trial_period_days, undefined); assert.equal(y.made[0].customer, "cus_1");
});
test("only a finished page can start, and nobody pays twice", async () => {
  assert.equal((await setup(null).act({ action: "start", every: "month" })).status, 409); assert.equal((await setup(fresh({ ready: false })).act({ action: "start", every: "month" })).status, 409);
  assert.equal((await setup(fresh({ page: "removed" })).act({ action: "start", every: "month" })).status, 409); assert.equal((await setup(fresh()).act({ action: "start", every: "week" })).status, 400);
  for (const o of [{ waived: true }, { status: "active" }, { status: "trialing" }, { status: "past_due" }]) { const s = setup(fresh(o)); assert.equal((await s.act({ action: "start", every: "month" })).body.done, true); assert.equal(s.made.length, 0); }
  const open = setup(fresh({ session: "cs_1" })); assert.equal((await open.act({ action: "start", every: "month" })).body.clientSecret, "sec_1"); assert.equal(open.made.length, 0);
  const other = setup(fresh({ session: "cs_1" })); await other.act({ action: "start", every: "year" }); assert.equal(other.made.length, 1);
  const paid = setup(fresh({ session: "cs_1" }), { session: { status: "complete" } }); assert.equal((await paid.act({ action: "start", every: "month" })).body.done, true); assert.equal(paid.sets().length, 1);
});
test("Stripe cannot start while Apple checkout is open or membership is active", async () => {
  const pending = setup(fresh(), { checkoutGate: "busy" });
  assert.equal((await pending.act({ action: "start", every: "month" })).status, 409);
  assert.equal(pending.made.length, 0);
  const paid = setup(fresh(), { checkoutGate: "active" });
  assert.equal((await paid.act({ action: "start", every: "year" })).body.done, true);
  assert.equal(paid.made.length, 0);
});

test("the plan is copied from Stripe, never from the browser", async () => {
  const s = setup(fresh(), { session: { status: "complete" } }); assert.equal((await s.act({ action: "finish", session: "cs_1" })).body.done, true); assert.equal(s.sets()[0].args.p_status, "trialing"); assert.equal(s.sets()[0].args.p_every, "month"); assert.equal(s.sets()[0].args.p_price_cents, 1400);
  assert.equal((await setup(fresh()).act({ action: "finish", session: "cs_1" })).body.done, false); // not finished
  const theirs = setup(fresh(), { session: { status: "complete", metadata: { kind: "barber_plan", user_id: "someone" } } }); assert.equal((await theirs.act({ action: "finish", session: "cs_1" })).body.done, false); assert.equal(theirs.sets().length, 0);
  const swapped = setup(fresh(), { session: { status: "complete" }, sub: { metadata: { kind: "barber_plan", user_id: "someone" } } }); await assert.rejects(swapped.act({ action: "finish", session: "cs_1" })); assert.equal(swapped.sets().length, 0);
});
test("cancel, keep and switch", async () => {
  const on = fresh({ status: "active", subscription: "sub_1", customer: "cus_1" });
  const c = setup({ ...on }); await c.act({ action: "cancel" }); assert.deepEqual(c.updates[0], { cancel_at_period_end: true }); const k = setup({ ...on }); await k.act({ action: "resume" }); assert.deepEqual(k.updates[0], { cancel_at_period_end: false });
  const t = setup({ ...on, status: "trialing" }); await t.act({ action: "switch", every: "year" }); assert.equal(t.updates[0].proration_behavior, "none");
  const a = setup({ ...on }, { sub: { status: "active" } }); await a.act({ action: "switch", every: "year" }); assert.equal(a.updates[0].proration_behavior, "always_invoice"); await a.act({ action: "switch", every: "month" }); assert.equal(a.updates.length, 1);
  assert.equal((await setup(fresh()).act({ action: "cancel" })).status, 409); assert.equal((await setup({ ...on, status: "canceled" }).act({ action: "cancel" })).status, 409);
});
test("Stripe's calls and the daily job keep it right", async () => {
  const s = setup(fresh(), { session: { status: "complete" } });
  assert.equal(await s.plan.handleEvent(ev("checkout.session.completed", { metadata: { kind: "deposit" } })), false); assert.equal(await s.plan.handleEvent(ev("customer.subscription.deleted", { id: "sub_1", metadata: { kind: "barber_plan", user_id: "u" } }, { account: "acct_1" })), false);
  assert.equal(await s.plan.handleEvent(ev("customer.subscription.deleted", { id: "sub_1", metadata: { kind: "barber_plan", user_id: "u" } })), true); assert.equal(s.sets().length, 1);
  const d = setup(fresh()); assert.deepEqual(await d.plan.daily(), { plans: 2, failed: 0 }); assert.deepEqual(d.cancelled, ["sub_g"]); assert.deepEqual(d.updates, [{ cancel_at_period_end: true }]); assert.equal(d.calls.filter((c) => c.name === "server_plan_forget").length, 1);
});


test("the app starts the same trial and plan in Stripe hosted checkout", async () => {
  const s = setup(fresh());
  const r = await s.act({ action: "start", every: "year", native: true });
  assert.equal(r.body.url, "https://checkout.stripe.com/c/pay/cs_1");
  assert.equal(s.made[0].ui_mode, "hosted");
  assert.equal(s.made[0].subscription_data?.trial_period_days, TRIAL_DAYS);
  assert.equal(s.made[0].line_items?.[0].price_data?.unit_amount, PLANS.year.cents);
  assert.equal((await setup(fresh({ ready: false })).act({ action: "start", every: "year", native: true })).status, 409);
});

test("a native setup intent must belong to the signed-in barber's active plan", async () => {
  const on = fresh({ status: "active", subscription: "sub_1", customer: "cus_1" });
  const s = setup({ ...on });
  assert.equal((await s.act({ action: "finish_card", setup: "seti_card" })).body.done, true);
  assert.deepEqual(s.updates[0], { default_payment_method: "pm_own", expand: ["latest_invoice"] });
  for (const setupIntent of [{ customer: "cus_other" }, { livemode: false }, { metadata: { kind: "barber_plan_card", user_id: "u", subscription: "sub_other" } }]) {
    const wrong = setup({ ...on }, { setupIntent });
    assert.equal((await wrong.act({ action: "finish_card", setup: "seti_card" })).status, 409);
    assert.equal(wrong.updates.length, 0);
  }
});

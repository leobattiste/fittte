import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { createClientSubs, subFeePercent } from "../lib/client-subs";

type S = Record<string, unknown>;
const ID = "fd2ab04b-9a70-4973-82f5-5e411effd337", PLAN = "e09d2818-b2be-4974-8978-5fbfa2025479";
function setup(o: { row?: S; sub?: S; invoice?: S; session?: S; answer?: string; said?: string; endable?: string; ready?: boolean; user?: string } = {}) {
  const calls: { name: string; args: S }[] = [], asked: { what: string; p: S; on: S }[] = [];
  const row: S = { id: ID, barber_id: "b", client_id: "c", barber_name: "Bob", name: "Two cuts", price_cents: 6000, account: "acct_1", customer: null, subscription: null, status: "pending", ending: false, ...o.row };
  const sub: S = { id: "sub_1", status: "active", customer: "cus_1", livemode: true, cancel_at_period_end: false, cancel_at: null, metadata: { kind: "client_sub", sub_id: ID }, items: { data: [{ current_period_start: 1798761600, current_period_end: 1801440000 }] }, latest_invoice: { id: "in_1", status: "paid", ...o.invoice }, ...o.sub };
  const session: S = { id: "cs_1", client_secret: "sec", status: "open", subscription: null, metadata: { kind: "client_sub", sub_id: ID }, ...o.session };
  const log = (what: string, answer: unknown) => async (...a: unknown[]) => { const on = a[a.length - 1] as S, p = a.slice(0, -1); asked.push({ what, p: (typeof p[0] === "string" ? { id: p[0], ...(p[1] as S) } : p[0]) as S, on }); return answer; };
  const stripe = { checkout: { sessions: { create: log("session", session), retrieve: log("read session", session) } }, products: { create: log("product", { id: "prod_1" }) }, customers: { create: log("customer", { id: "cus_1" }) },
    subscriptions: { retrieve: log("read", sub), update: async (...a: unknown[]) => { const r = await log("update", sub)(...a); Object.assign(sub, a[1]); sub.metadata = { kind: "client_sub", sub_id: ID, ...((a[1] as S).metadata as S) }; return r; }, cancel: async (...a: unknown[]) => { await log("cancel", null)(...a); sub.status = "canceled"; return sub; },
      create: log("subscribe", { ...sub, latest_invoice: { id: "in_1", confirmation_secret: { client_secret: "pi_sec" } } }) },
    invoicePayments: { list: log("payments", { data: [{ payment: { payment_intent: "pi_1" } }] }) }, invoices: { pay: log("pay", {}) }, refunds: { create: log("refund", {}) }, setupIntents: { create: log("setup", { id: "seti_1", client_secret: "seti_sec" }), retrieve: log("read setup", { id: "seti_1", status: "succeeded", customer: "cus_1", payment_method: "pm_1" }) } } as unknown as Stripe;
  const service = createClientSubs({ user: async () => ({ id: o.user ?? "c", email: "c@x.com" }), stripe: () => stripe, secret: () => "s", billing: () => ({ configured: true, livemode: true, publishableKey: "pk" }), terms: async () => ({ ready: o.ready ?? true, platformPaysFees: true }),
    rpc: async (name, args) => { calls.push({ name, args }); const no = name === "server_sub_start" ? o.said : name === "server_sub_endable" ? o.endable : null; if (no) return { data: null, error: { message: no, code: "P0001" } as { message: string } };
      return { data: name === "server_sub_set" ? o.answer ?? "ok" : name === "server_subs_due" ? { done: [], stop: [ID], look: [] } : name === "server_sub_endable" ? null : row, error: null }; } });
  const act = async (body: S) => { const r = await service.act(new Request("https://x", { method: "POST", body: JSON.stringify(body) })); return { status: r.status, body: await r.json() as S }; };
  return { service, act, calls, asked, did: (w: string) => asked.filter((a) => a.what === w), sets: () => calls.filter((c) => c.name === "server_sub_set").map((c) => c.args) };
}
const live = { subscription: "sub_1", customer: "cus_1", status: "active" };
const event = (type: string, object: S, more: S = {}) => ({ type, livemode: true, account: "acct_1", data: { object }, ...more }) as unknown as Stripe.Event;

test("the fee covers Stripe's card and subscription fees, as a percentage", () => {
  assert.equal(subFeePercent(6000), 4.1); // $2.46 of $60: 2.9% + 0.7% + 30¢
  for (const c of [500, 2500, 9999, 100000]) { const real = c * 0.036 + 30; assert.ok(Math.abs(c * subFeePercent(c) / 100 - real) < 6, `${c}`); }
});
test("checkout opens on the barber's account, by card only, and the same one comes back", async () => {
  const x = setup({ sub: { status: "incomplete" } }), r = await x.act({ action: "start", plan: PLAN });
  assert.equal(r.body.clientSecret, "sec"); assert.equal(r.body.stripeAccount, "acct_1");
  const { p, on } = x.did("session")[0], data = p.subscription_data as S;
  assert.equal(p.mode, "subscription"); assert.deepEqual(p.allowed_payment_method_types, ["card"]); assert.equal(data.application_fee_percent, 4.1); assert.deepEqual(data.metadata, { kind: "client_sub", sub_id: ID });
  assert.deepEqual(on, { stripeAccount: "acct_1", idempotencyKey: `sub-web-${ID}` });
  const n = await x.act({ action: "start", plan: PLAN, native: true }); assert.equal(n.body.clientSecret, "pi_sec"); assert.equal(x.did("subscribe")[0].on.idempotencyKey, `sub-native-${ID}`);
});
test("what the database refuses is said, and a barber who can't be paid can't sell", async () => {
  const x = setup({ said: "You already have a subscription with this barber" }), r = await x.act({ action: "start", plan: PLAN }); assert.equal(r.status, 409); assert.equal(r.body.error, "You already have a subscription with this barber");
  const y = setup({ ready: false }); assert.equal((await y.act({ action: "start", plan: PLAN })).status, 409); assert.equal(y.did("session").length, 0);
  assert.equal((await setup().act({ action: "start", plan: "x" })).status, 400);
});
test("a month counts only once its invoice is paid", async () => {
  const paid = setup(); await paid.service.handleEvent(event("invoice.paid", { parent: { subscription_details: { subscription: "sub_1", metadata: { kind: "client_sub", sub_id: ID } } } }));
  assert.equal(paid.sets()[0].p_invoice, "in_1"); assert.equal(paid.sets()[0].p_status, "active"); assert.equal(paid.sets()[0].p_until, new Date(1801440000000).toISOString());
  const open = setup({ invoice: { status: "open" }, sub: { status: "past_due" } }); await open.service.handleEvent(event("customer.subscription.updated", { id: "sub_1", metadata: { kind: "client_sub", sub_id: ID } }));
  assert.equal(open.sets()[0].p_invoice, null); assert.equal(open.sets()[0].p_status, "past_due");
});
test("events from another account, another mode or another product are left alone", async () => {
  const x = setup(), sub = { id: "sub_1", metadata: { kind: "client_sub", sub_id: ID } };
  assert.equal(await x.service.handleEvent(event("customer.subscription.updated", sub, { account: "acct_2" })), true); assert.equal(x.sets().length, 0);
  assert.equal(await x.service.handleEvent(event("customer.subscription.updated", sub, { livemode: false })), false);
  assert.equal(await x.service.handleEvent(event("customer.subscription.updated", sub, { account: undefined })), false);
  assert.equal(await x.service.handleEvent(event("customer.subscription.updated", { id: "sub_1", metadata: { kind: "barber_plan" } })), false);
});
test("a second payment goes back and stops", async () => {
  const x = setup({ answer: "return" }), r = await x.act({ action: "finish", id: ID, subscription: "sub_1" });
  assert.equal(r.status, 409); assert.equal(x.did("refund")[0].p.payment_intent, "pi_1"); assert.equal(x.did("cancel").length, 1);
});
test("a browser can't claim someone else's checkout", async () => {
  const x = setup({ session: { status: "complete", subscription: "sub_9", metadata: { kind: "client_sub", sub_id: "other" } } });
  assert.equal((await x.act({ action: "finish", id: ID, session: "cs_1" })).body.done, false); assert.equal(x.sets().length, 0);
  assert.equal((await setup({ user: "stranger" }).act({ action: "cancel", id: ID })).status, 404);
});
test("a client cancels at the end of the month and can change their mind, unless the barber stopped it", async () => {
  const x = setup({ row: live }); assert.equal((await x.act({ action: "cancel", id: ID })).body.done, true);
  assert.deepEqual(x.did("update")[0].p, { id: "sub_1", cancel_at_period_end: true, metadata: { stopped_by: "client" } }); assert.equal(x.sets()[0].p_by, "client"); assert.equal(x.sets()[0].p_ending, true); assert.equal(x.did("cancel").length, 0);
  const keep = setup({ row: { ...live, ending: true, can_keep: true } }); assert.equal((await keep.act({ action: "keep", id: ID })).body.done, true); assert.equal(keep.did("update")[0].p.cancel_at_period_end, false);
  const no = setup({ row: { ...live, ending: true, can_keep: false } }); assert.equal((await no.act({ action: "keep", id: ID })).status, 409); assert.equal(no.did("update").length, 0);
});
test("only the barber ends it now, with the month refunded first, and not while a visit is coming up", async () => {
  const x = setup({ row: live, user: "b" }); assert.equal((await x.act({ action: "end", id: ID })).body.refunded, true);
  const order = x.asked.map((a) => a.what); assert.ok(order.indexOf("refund") < order.indexOf("cancel")); assert.equal(x.sets()[0].p_status, "ended");
  const coming = setup({ row: live, user: "b", endable: "This subscription is paying for a visit that's coming up. Cancel that visit first." }); assert.equal((await coming.act({ action: "end", id: ID })).status, 409); assert.equal(coming.did("refund").length, 0);
  assert.equal((await setup({ row: live }).act({ action: "end", id: ID })).status, 400); assert.equal((await setup({ row: live, user: "b" }).act({ action: "cancel", id: ID })).status, 400);
});
test("a new card pays the month that failed", async () => {
  const x = setup({ row: { ...live, status: "past_due" }, sub: { status: "past_due" }, invoice: { status: "open" } }); assert.equal((await x.act({ action: "finish_card", id: ID, setup: "seti_1" })).body.done, true);
  assert.equal(x.did("update")[0].p.default_payment_method, "pm_1"); assert.equal(x.did("pay")[0].p.id, "in_1");
});
test("every day, nobody keeps paying for a barber who can't be booked", async () => {
  const x = setup({ row: live }); assert.deepEqual(await x.service.daily(), { subs: 1, subsFailed: 0 }); assert.equal(x.sets()[0].p_by, "us");
});

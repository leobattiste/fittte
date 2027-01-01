import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import type { Service } from "../lib/barbers";
import { createCards } from "../lib/cards";
import { chargeSaved, payWith } from "../lib/direct-charge";
import { cleanDomain, createDomains } from "../lib/domains";
import { createGifts, type Gift } from "../lib/gifts";
import { giftEmail } from "../lib/notification-email";
import { bestDeal, quote, type Deal } from "../lib/offers";

type Args = Record<string, unknown>;
const TRY = "11111111-1111-4111-8111-111111111111", ID = "22222222-2222-4222-8222-222222222222";
const body = async (r: Response): Promise<Args> => ({ status: r.status, ...(await r.json()) as Args });

/* ───────── What it costs ───────── */
const cut = { id: "a", name: "Cut", priceCents: 3500, depositCents: 1000, minutes: 45 } as Service, beard = { id: "b", name: "Beard", priceCents: 1525, depositCents: 0, minutes: 15 } as Service;
const deal = (p: Partial<Deal>): Deal => ({ id: "x", name: "D", kind: "percent", value: 10, serviceIds: [], startsOn: "2026-12-01", endsOn: null, firstVisit: false, ...p });
test("the best offer wins, only inside its days, its services and for who it's for", () => {
  const l = [deal({ name: "ten" }), deal({ name: "new", kind: "amount", value: 1000, firstVisit: true }), deal({ name: "beard", kind: "amount", value: 9900, serviceIds: ["b"] })];
  assert.deepEqual(bestDeal(l, [cut], "2026-12-30", true), { id: "x", name: "new", off: 1000 }); assert.deepEqual(bestDeal(l, [cut], "2026-12-30", false), { id: "x", name: "ten", off: 350 });
  assert.deepEqual(bestDeal(l, [cut, beard], "2026-12-30", true), { id: "x", name: "beard", off: 1525 }); assert.equal(bestDeal([deal({ endsOn: "2026-12-29" }), deal({ startsOn: "2027-01-01" })], [cut], "2026-12-30", true), null);
  assert.equal(bestDeal([deal({})], [beard], "2026-12-30", true)!.off, 153);
});
test("an offer comes off first, a gift card covers the deposit, and tiny deposits aren't charged", () => {
  const day = "2026-12-30", q = (o: Partial<Parameters<typeof quote>[0]> = {}) => quote({ services: [cut], day, isNew: true, ...o });
  assert.deepEqual(q(), { list: 3500, cover: 0, deal: null, price: 3500, gift: 0, deposit: 1000, rest: 2500 });
  assert.deepEqual(q({ deals: [deal({ kind: "amount", value: 3000 })], gift: { balanceCents: 300 } }), { list: 3500, cover: 0, deal: { id: "x", name: "D", off: 3000 }, price: 500, gift: 300, deposit: 200, rest: 0 });
  assert.deepEqual(q({ gift: { balanceCents: 960 } }), { list: 3500, cover: 0, deal: null, price: 3500, gift: 960, deposit: 0, rest: 2540 }); assert.equal(q({ gift: { balanceCents: 9999 } }).rest, 0);
});
test("a subscription covers its services; offers, gift cards and the deposit are about the rest", () => {
  const sub = { serviceIds: [cut.id] }, q = (services: (typeof cut)[], more: Partial<Parameters<typeof quote>[0]> = {}) => quote({ services, day: "2026-12-30", isNew: true, sub, ...more });
  assert.deepEqual(q([cut], { gift: { balanceCents: 5000 }, deals: [deal({})] }), { list: 3500, cover: 3500, deal: null, price: 0, gift: 0, deposit: 0, rest: 0 });
  const both = q([cut, beard], { deals: [deal({})] }); assert.equal(both.cover, 3500); assert.equal(both.deal!.off, 153); assert.equal(both.price, beard.priceCents - 153); assert.equal(both.deposit, beard.depositCents < 50 ? 0 : beard.depositCents);
  assert.equal(q([beard]).cover, 0);
});

/* ───────── Saved cards ───────── */
const card = (id: string, customer = "cus_me", fingerprint = id) => ({ id, customer, card: { brand: "visa", last4: "4242", exp_month: 4, exp_year: 2030, fingerprint } });
function cardsSetup(o: { customer?: string | null; list?: ReturnType<typeof card>[]; gone?: string[] } = {}) {
  let customer = o.customer === undefined ? "cus_me" : o.customer, gone = o.gone ?? []; const calls: [string, ...unknown[]][] = [], list = o.list ?? [card("pm_1"), card("pm_2")];
  const stripe = {
    customers: { create: async (...a: unknown[]) => { calls.push(["create", ...a]); return { id: "cus_new" }; }, retrieve: async () => ({ invoice_settings: { default_payment_method: "pm_2" } }), update: async (...a: unknown[]) => { calls.push(["update", ...a]); }, del: async (id: string) => { calls.push(["del", id]); }, listPaymentMethods: async () => ({ data: list }) },
    paymentMethods: { retrieve: async (id: string) => { const c = [...list, card("pm_theirs", "cus_other")].find((x) => x.id === id); if (!c) throw Object.assign(new Error("x"), { code: "resource_missing" }); return c; }, detach: async (id: string) => { calls.push(["detach", id]); } },
    checkout: { sessions: { create: async (...a: unknown[]) => { calls.push(["session", ...a]); return { client_secret: "cs" }; } } },
  } as unknown as Stripe;
  const s = createCards({ stripe: () => stripe, secret: () => "s", user: async (r) => (r.headers.get("x") ? { id: "me", email: "me@x.com" } : null), billing: () => ({ configured: true, livemode: true, publishableKey: "pk" }),
    rpc: async (n, a) => { if (n === "server_leftovers") { gone = gone.filter((g) => g !== a.p_customer); return { data: { customers: gone }, error: null }; } if (a.p_customer) customer ??= a.p_customer as string; return { data: customer, error: null }; } });
  return { s, calls, ask: (b: object, who = "1") => s.act(new Request("http://x", { method: "POST", headers: who ? { x: who } : {}, body: JSON.stringify(b) })).then(body) };
}
test("only your own cards are listed, removed or charged, and nothing but the last four leaves the server", async () => {
  const s = cardsSetup(), l = await s.ask({ action: "list" });
  assert.deepEqual((l.cards as { id: string }[]).map((c) => c.id), ["pm_2", "pm_1"]); assert.ok(!JSON.stringify(l).includes("fingerprint") && !JSON.stringify(l).includes("cus_"));
  assert.equal((await s.ask({ action: "remove", card: "pm_theirs" })).status, 409); assert.equal((await s.ask({ action: "remove", card: "pm_none" })).status, 409); assert.equal(s.calls.length, 0);
  await s.ask({ action: "remove", card: "pm_1" }); assert.deepEqual(s.calls, [["detach", "pm_1"]]);
  assert.equal(await s.s.owner("me", "pm_theirs"), null); assert.equal(await s.s.owner("me", "pm_1"), "cus_me"); assert.equal((await s.ask({ action: "list" }, "")).status, 401);
});
test("the first card makes a customer once; the same card twice is kept once; there's a limit", async () => {
  const s = cardsSetup({ customer: null, list: [] }); assert.deepEqual((await s.ask({ action: "list" })).cards, []); assert.equal((await s.ask({ action: "add" })).clientSecret, "cs");
  assert.equal((s.calls[0][2] as Args).idempotencyKey, "card-customer-true-me"); assert.equal((s.calls[1][1] as Args).customer, "cus_new"); assert.equal((s.calls[1][1] as Args).mode, "setup");
  const twice = cardsSetup({ list: [card("pm_new", "cus_me", "f"), card("pm_old", "cus_me", "f")] }); await twice.ask({ action: "added" }); assert.deepEqual(twice.calls, [["detach", "pm_old"]]);
  assert.equal((await cardsSetup({ list: Array.from({ length: 8 }, (_, i) => card(`pm_${i}`)) }).ask({ action: "add" })).status, 409);
});
test("a deleted account's cards are deleted at Stripe", async () => { const s = cardsSetup({ gone: ["cus_a", "cus_b"] }); assert.equal(await s.s.daily(), 2); assert.deepEqual(s.calls, [["del", "cus_a"], ["del", "cus_b"]]); });
test("one card customer that can't be deleted doesn't hold up the others", async () => {
  const done: string[] = [], stripe = { customers: { del: async (id: string) => { if (id === "cus_a") throw new Error("down"); done.push(id); } } } as unknown as Stripe;
  const s = createCards({ stripe: () => stripe, secret: () => "s", user: async () => null, billing: () => ({ configured: true, livemode: true, publishableKey: "pk" }), rpc: async () => ({ data: { customers: ["cus_a", "cus_b"] }, error: null }) });
  await assert.rejects(s.daily(), /1 of 2/); assert.deepEqual(done, ["cus_b"]);
});
test("a saved card is copied to the barber's account for one payment, and the same tap can't pay twice", async () => {
  const calls: unknown[][] = [], stripe = { paymentMethods: { create: async (...a: unknown[]) => { calls.push(a); return { id: "pm_copy" }; } }, paymentIntents: { create: async (...a: unknown[]) => { calls.push(a); return { id: "pi", status: "succeeded" }; } } } as unknown as Stripe;
  await chargeSaved(stripe, { account: "acct_b", cents: 1000, name: "Deposit", meta: { kind: "deposit", appointment_id: "a" }, user: "me", passFee: true }, "cus_me", "pm_1", TRY);
  assert.deepEqual(calls[0], [{ customer: "cus_me", payment_method: "pm_1" }, { stripeAccount: "acct_b", idempotencyKey: `copy-deposit-${TRY}` }]);
  const [p, on] = calls[1] as [Stripe.PaymentIntentCreateParams, Args]; assert.equal(p.payment_method, "pm_copy"); assert.equal(p.application_fee_amount, 59); assert.equal(p.customer, undefined); assert.equal(p.automatic_payment_methods!.allow_redirects, "never"); assert.equal(on.stripeAccount, "acct_b");
  assert.equal(payWith({ card: "pm_1" }), null); assert.equal(payWith({ card: "x", attempt: TRY }), null); assert.deepEqual(payWith({}), {}); assert.equal(payWith({ intent: "../x" }), null);
});

/* ───────── Gift cards ───────── */
function giftSetup(row: Partial<Gift> = {}, o: { paid?: string; intent?: Args; said?: string; own?: string | null; mail?: "failed"; due?: boolean } = {}) {
  const g = { id: ID, code: "ABCDEFGHJKLM", buyer_id: "me", barber_id: "b", barber_name: "Kay", buyer_name: "Gina", to_name: "Hank", to_email: "h@x.com", message: "<b>Hi</b>", lang: "en", amount_cents: 5000, balance_cents: 0, refunded_cents: 0, status: "pending", payment_intent: null, account: "acct_b", ...row } as Gift;
  const calls: [string, unknown, unknown?][] = [], mails: string[] = [], reports: unknown[] = []; let sent = false;
  const stripe = { checkout: { sessions: { create: async (a: unknown, b: unknown) => { calls.push(["session", a, b]); return { client_secret: "cs" }; } } }, refunds: { create: async (a: unknown, b: unknown) => { calls.push(["refund", a, b]); } }, paymentMethods: { create: async () => ({ id: "pm_c" }) },
    paymentIntents: { retrieve: async () => ({ id: "pi_1", status: "succeeded", metadata: { kind: "gift", gift_id: ID }, ...o.intent }), create: async () => ({ id: "pi_1", status: "succeeded", client_secret: "pics", ...o.intent }) } } as unknown as Stripe;
  const s = createGifts({ stripe: () => stripe, secret: () => "s", livemode: () => true, publishableKey: () => "pk", terms: async () => ({ ready: true, platformPaysFees: true }), ownCard: async () => (o.own === undefined ? "cus_me" : o.own), report: (e) => reports.push(e), now: () => 0,
    mail: async (x) => { mails.push(x.to_email); return o.mail ?? "sent"; },
    rpc: async (n, a) => { calls.push([n, a]); if (o.said) return { data: null, error: { message: o.said, code: "P0001" } as never }; return { error: null, data: n === "server_gift_paid" ? o.paid ?? "active" : n === "server_gift_email" ? (sent ? null : ((sent = true), g)) : n === "server_gift_email_failed" ? ((sent = false), null) : n === "server_gifts_due" ? { refund: g.status === "refund_due" ? [ID] : [], email: o.due ? [ID] : [] } : n === "server_gift_refunded" ? null : g }; } });
  return { s, calls, mails, reports, named: (n: string) => calls.filter((c) => c[0] === n) };
}
test("a gift card is charged on the barber's account and only its buyer can pay", async () => {
  const s = giftSetup(), r = await body(await s.s.act("me", { action: "pay", id: ID })); assert.equal(r.stripeAccount, "acct_b");
  const p = s.named("session")[0][1] as Stripe.Checkout.SessionCreateParams; assert.equal(p.line_items![0].price_data!.unit_amount, 5000); assert.deepEqual(p.metadata, { gift_id: ID, kind: "gift" }); assert.equal(p.payment_intent_data!.application_fee_amount, 175);
  assert.equal((await giftSetup().s.act("someone", { action: "pay", id: ID })).status, 404); assert.equal((await giftSetup({ status: "active" }).s.act("me", { action: "pay", id: ID })).status, 409);
});
test("a saved card pays, a bank check comes back to confirm, and someone else's card doesn't work", async () => {
  const s = giftSetup(); assert.equal((await body(await s.s.act("me", { action: "pay", id: ID, card: "pm_1", attempt: TRY }))).paid, true); assert.equal(s.named("server_gift_paid").length, 1); assert.deepEqual(s.mails, ["h@x.com"]);
  const ask = giftSetup({}, { intent: { status: "requires_action" } }), r = await body(await ask.s.act("me", { action: "pay", id: ID, card: "pm_1", attempt: TRY })); assert.equal((r.confirm as Args).clientSecret, "pics"); assert.equal(ask.named("server_gift_paid").length, 0);
  assert.equal((await giftSetup({}, { intent: { status: "requires_payment_method" } }).s.act("me", { action: "pay", id: ID, intent: "pi_1" })).status, 402); assert.equal((await giftSetup({}, { intent: { metadata: { kind: "gift", gift_id: "other" } } }).s.act("me", { action: "pay", id: ID, intent: "pi_1" })).status, 400);
  assert.equal((await giftSetup({}, { own: null }).s.act("me", { action: "pay", id: ID, card: "pm_1", attempt: TRY })).status, 409);
});
const event = (type: string, object: object, account: string | undefined = "acct_b") => ({ type, livemode: true, account, data: { object } }) as unknown as Stripe.Event;
test("Stripe's news counts only from the barber's own account; money that has no card goes back", async () => {
  const paid = { metadata: { kind: "gift", gift_id: ID }, payment_status: "paid", payment_intent: "pi_1" }, s = giftSetup(); assert.equal(await s.s.handleEvent(event("checkout.session.completed", paid, "acct_other")), true); assert.equal(s.named("server_gift_paid").length, 0);
  await s.s.handleEvent(event("checkout.session.completed", paid)); assert.equal(s.named("server_gift_paid").length, 1); assert.equal(await s.s.handleEvent(event("checkout.session.completed", { ...paid, metadata: { kind: "deposit" } })), false);
  const late = giftSetup({}, { paid: "return" }); await late.s.handleEvent(event("payment_intent.succeeded", { id: "pi_1", metadata: paid.metadata })); assert.equal((late.named("refund")[0][1] as Args).amount, 5000); assert.equal(late.mails.length, 0); assert.equal(late.reports.length, 1);
  const back = giftSetup({ status: "active", payment_intent: "pi_1" }); await back.s.handleEvent(event("charge.refunded", { payment_intent: "pi_1", refunded: false })); assert.equal(back.named("server_gift_refunded").length, 0); await back.s.handleEvent(event("charge.refunded", { payment_intent: "pi_1", refunded: true })); assert.equal(back.named("server_gift_refunded").length, 1);
});
test("money that came too late is never called paid, whichever way it was paid", async () => {
  for (const how of [{ card: "pm_1", attempt: TRY }, { intent: "pi_1" }, { native: true }]) {
    const s = giftSetup({}, { paid: "return" }), r = await body(await s.s.act("me", { action: "pay", id: ID, ...how }));
    assert.equal(r.status, 409); assert.equal(r.paid, undefined); assert.match(r.error as string, /on its way back/); assert.equal(s.named("refund").length, 1);
  }
});
test("a gift card email that failed is given back for the daily job, and never undoes the payment", async () => {
  const s = giftSetup({}, { mail: "failed", due: true }); assert.equal((await body(await s.s.act("me", { action: "pay", id: ID, card: "pm_1", attempt: TRY }))).paid, true);
  assert.equal(s.named("server_gift_email_failed").length, 1); assert.equal(s.reports.length, 1);
  assert.deepEqual(await s.s.daily(), { gifts: 1, giftsFailed: 1 }); assert.equal(s.mails.length, 2); assert.equal(s.named("server_gift_email_failed").length, 2);
});
test("a refund sends back only what's left, and is retried daily", async () => {
  const s = giftSetup({ status: "refund_due", payment_intent: "pi_1", balance_cents: 1500 }); assert.equal((await s.s.act("b", { action: "refund", id: ID })).status, 200);
  assert.equal((s.named("refund")[0][1] as Args).amount, 1500); assert.deepEqual(s.named("refund")[0][2], { stripeAccount: "acct_b", idempotencyKey: "gift-refund-pi_1-0" }); assert.deepEqual(await s.s.daily(), { gifts: 1, giftsFailed: 0 }); assert.equal(s.named("refund").length, 2);
  const no = await body(await giftSetup({}, { said: "There's nothing left on this gift card" }).s.act("b", { action: "refund", id: ID })); assert.equal(no.status, 409); assert.equal(no.error, "There's nothing left on this gift card");
});
test("the email carries the code and link, and nothing typed by the buyer runs as code", () => {
  const m = giftEmail({ code: "ABCDEFGHJKLM", barber_name: "Kay", buyer_name: "Gina", to_name: "Hank", message: "<img src=x>", amount_cents: 5000, lang: "en" });
  assert.match(m.text, /ABCD-EFGH-JKLM/); assert.match(m.text, /gift-card#ABCDEFGHJKLM/); assert.ok(!m.html.includes("<img src=x>")); assert.match(m.html, /&lt;img src=x&gt;/); assert.equal((m.html.match(/<img /g) ?? []).length, 1); assert.match(m.subject, /Gina sent you a \$50 gift card for Kay/);
});

/* ───────── A barber's own address ───────── */
test("only addresses someone can own", () => {
  assert.equal(cleanDomain(" https://www.KayCuts.com/book?x=1 "), "kaycuts.com"); assert.equal(cleanDomain("book.kay.co.uk"), "book.kay.co.uk");
  for (const x of ["kay", "fittte.com", "a.fittte.com", "x.vercel.app", "haircutte.com", "frechcut.com", "-a.com", "a-.com", "a..com", "1.2.3.4", "localhost", "a b.com", "kay.com@evil", "x.test", 5, null, ""]) assert.equal(cleanDomain(x), x === "kay.com@evil" ? null : null, String(x));
});
function domainSetup(o: { on?: boolean; domain?: string | null; verified?: boolean; bad?: boolean; add?: number; missing?: boolean } = {}) {
  let domain = o.domain ?? null, live = false, missing = o.missing ?? false; const calls: string[] = [];
  const s = createDomains({ on: () => o.on ?? true, secret: () => "s", rpc: async (n, a) => { if (n === "server_domain") return { data: { username: "kay", domain, live }, error: null }; if (n === "server_domain_set") domain = a.p_domain as string | null; if (n === "server_domain_state") live = a.p_live as boolean; return { data: null, error: null }; },
    vercel: async (m, p, b) => { calls.push(`${m} ${p.replace(/prj_\w+/, "P")}${b ? ` ${(b as { name: string }).name}` : ""}`); if (missing && m === "GET" && !p.includes("/config")) return { status: 404, body: {} }; if (m === "POST" && /domains$/.test(p)) { missing = false; return { status: o.add ?? 200, body: { apexName: "kay.com", error: { code: "domain_taken" } } }; }
      if (p.includes("/config")) return { status: 200, body: { misconfigured: o.bad ?? false, recommendedIPv4: [{ rank: 1, value: ["216.1.2.3"] }], recommendedCNAME: [{ rank: 1, value: "abc.vercel-dns-016.com." }] } };
      return { status: 200, body: { apexName: "kay.com", verified: o.verified ?? true, verification: [{ type: "TXT", domain: "_vercel.kay.com", value: "vc=1" }] } }; } });
  return { act: (b: Args) => s.act("me", b).then(body), calls, now: () => domain };
}
test("an address is added with www, and shows what's still to paste until it works", async () => {
  const s = domainSetup({ bad: true, verified: false }), r = await s.act({ action: "add", domain: "www.kay.com" });
  assert.deepEqual([r.domain, r.live], ["kay.com", false]); assert.deepEqual(r.lines, [{ type: "TXT", name: "_vercel", value: "vc=1" }, { type: "A", name: "@", value: "216.1.2.3" }, { type: "CNAME", name: "www", value: "abc.vercel-dns-016.com" }]); assert.ok(s.calls.includes("POST /v10/projects/P/domains www.kay.com"));
  assert.equal((await domainSetup({ domain: "kay.com" }).act({ action: "check" })).live, true); const sub = await domainSetup({ domain: "book.kay.com", bad: true }).act({ action: "check" }); assert.deepEqual(sub.lines, [{ type: "CNAME", name: "book", value: "abc.vercel-dns-016.com" }]);
});
test("an address that was saved but never reached Vercel is added when it's typed again", async () => {
  const s = domainSetup({ domain: "kay.com", missing: true }), r = await s.act({ action: "add", domain: "kay.com" });
  assert.equal(r.live, true); assert.ok(s.calls.includes("POST /v10/projects/P/domains kay.com")); assert.ok(!s.calls.some((c) => c.startsWith("DELETE")));
  const there = domainSetup({ domain: "kay.com" }); await there.act({ action: "add", domain: "kay.com" }); assert.ok(!there.calls.some((c) => /domains kay\.com$/.test(c)));
});
test("off without a token, let go when refused or removed", async () => {
  const off = domainSetup({ on: false }); assert.equal((await off.act({ action: "add", domain: "kay.com" })).on, false); assert.equal(off.calls.length, 0);
  assert.equal((await domainSetup().act({ action: "test" })).works, true); assert.equal((await off.act({ action: "test" })).on, false);
  const no = domainSetup({ add: 409 }); assert.equal((await no.act({ action: "add", domain: "kay.com" })).status, 409); assert.equal(no.now(), null);
  const out = domainSetup({ domain: "kay.com" }); await out.act({ action: "remove" }); assert.equal(out.now(), null); assert.deepEqual(out.calls, ["DELETE /v9/projects/P/domains/www.kay.com", "DELETE /v9/projects/P/domains/kay.com"]);
});

import "server-only";
import type Stripe from "stripe";
import * as Sentry from "@sentry/nextjs";
import { registerApplePay } from "@/lib/deposits";
import { cardFee, explain, fail, idOf } from "@/lib/direct-charge";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { getChargeReadiness } from "@/lib/stripe-connect";

/*
 * Subscriptions a barber sells to clients. Stripe keeps them on the barber's own account and charges the card every month, so the money
 * lands in the barber's balance like a deposit. Our database copies what Stripe says and counts the visits. We keep nothing.
 */
export interface ClientSub {
  id: string; barber_id: string | null; client_id: string | null; barber_name: string; name: string; price_cents: number; account: string; customer: string | null; subscription: string | null;
  status: "pending" | "active" | "past_due" | "ended"; ending: boolean; can_keep?: boolean;
}
export interface ClientSubDeps {
  user: (req: Request) => Promise<{ id: string; email?: string } | null>;
  stripe: () => Stripe;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  secret: () => string;
  terms: (account: string) => Promise<{ ready: boolean; platformPaysFees: boolean }>;
  billing: () => { configured: boolean; livemode: boolean | null; publishableKey: string | null };
  wallets?: (account: string) => Promise<void>;
  report?: (error: unknown, extra: Record<string, unknown>) => void;
}
const KIND = "client_sub", CARD = "client_sub_card", UUID = /^[0-9a-f-]{36}$/i;
/** Sentences the database wrote for people; anything else is a fault. */
class Said extends Error {}
const iso = (s: number | null | undefined) => (s ? new Date(s * 1000).toISOString() : null);

/**
 * Stripe's card fee plus 0.7% for running subscriptions, passed on like the card fee on a deposit. Stripe only takes a percentage here,
 * so the 30¢ becomes part of it.
 */
export const subFeePercent = (cents: number) => Math.round(((cardFee(cents) + cents * 0.007) / cents) * 10000) / 100;
const STATUS: Record<string, ClientSub["status"]> = { active: "active", trialing: "active", past_due: "past_due", unpaid: "past_due", paused: "past_due", canceled: "ended", incomplete_expired: "ended" };

export function createClientSubs(d: ClientSubDeps) {
  const rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const { data, error } = await d.rpc(name, { p_secret: d.secret(), ...args });
    if (error) throw (error as { code?: string }).code === "P0001" && error.message ? new Said(error.message) : new Error(`Subscriptions: ${name} failed`);
    return data as T;
  };
  const load = (id: string) => rpc<ClientSub | null>("server_sub", { p_id: id });
  const on = (s: Pick<ClientSub, "account">, idempotencyKey?: string) => ({ stripeAccount: s.account, ...(idempotencyKey ? { idempotencyKey } : {}) });
  const read = (s: ClientSub, id: string) => d.stripe().subscriptions.retrieve(id, { expand: ["latest_invoice"] }, on(s));
  const mine = (s: ClientSub, metadata: Stripe.Metadata | null | undefined, kind = KIND) => metadata?.kind === kind && metadata.sub_id === s.id;

  /** Gives back a month that was paid. Safe to repeat. */
  const refund = async (s: ClientSub, invoice: string) => {
    const { data } = await d.stripe().invoicePayments.list({ invoice, status: "paid", limit: 1 }, on(s)), intent = idOf(data[0]?.payment.payment_intent);
    if (!intent) throw new Error("No payment to refund on that invoice");
    await d.stripe().refunds.create({ payment_intent: intent, refund_application_fee: false, metadata: { kind: KIND, sub_id: s.id } }, on(s, `sub-refund-${intent}`))
      .catch((e: { code?: string }) => { if (e.code !== "charge_already_refunded") throw e; });
  };
  const cancelNow = (s: ClientSub, id: string) => d.stripe().subscriptions.cancel(id, {}, on(s)).catch((e: { code?: string }) => { if (e.code !== "resource_missing") throw e; });
  const paidInvoice = (sub: Stripe.Subscription) => { const i = sub.latest_invoice; return i && typeof i !== "string" && i.status === "paid" && i.id ? i.id : null; };

  /** Copies a subscription from Stripe, always read fresh, because its messages can arrive out of order. */
  const sync = async (s: ClientSub, id: string) => {
    const sub = await read(s, id);
    if (!mine(s, sub.metadata) || sub.livemode !== d.billing().livemode) throw new Error("That subscription isn't this one");
    const item = sub.items.data[0], invoice = paidInvoice(sub), ending = sub.cancel_at_period_end || Boolean(sub.cancel_at);
    const answer = await rpc<"ok" | "return">("server_sub_set", {
      p_id: s.id, p_subscription: sub.id, p_customer: idOf(sub.customer), p_status: STATUS[sub.status] ?? "pending", p_ending: ending, p_live: sub.livemode,
      p_invoice: invoice, p_from: iso(item?.current_period_start), p_until: iso(item?.current_period_end), p_by: (ending && sub.metadata.stopped_by) || null,
    });
    if (answer === "return") {
      // Paid twice, or an account went away meanwhile. The money goes back before the subscription does, so a failure here is tried again.
      if (invoice) await refund(s, invoice);
      if (sub.status !== "canceled") await cancelNow(s, sub.id);
      d.report?.(new Error("Returned a subscription that couldn't start"), { sub: s.id, subscription: sub.id });
    }
    return { answer, sub };
  };
  const started = async (s: ClientSub, id: string) => {
    const r = await sync(s, id);
    if (r.answer === "return") return fail("This subscription couldn't start. Your money is on its way back to your card.", 409);
    return json({ done: r.sub.status === "active" });
  };
  const newCard = async (s: ClientSub, setup: Stripe.SetupIntent) => {
    const card = idOf(setup.payment_method); if (setup.status !== "succeeded" || !card || !s.subscription || idOf(setup.customer) !== s.customer) return false;
    const client = d.stripe(), sub = await client.subscriptions.update(s.subscription, { default_payment_method: card, expand: ["latest_invoice"] }, on(s, `sub-card-${setup.id}`)), bill = sub.latest_invoice;
    // A month that failed is tried again with the new card.
    if (["past_due", "unpaid"].includes(sub.status) && bill && typeof bill !== "string" && bill.status === "open") await client.invoices.pay(bill.id!, { payment_method: card }, on(s, `sub-invoice-${setup.id}`)).catch(() => null);
    await sync(s, s.subscription);
    return true;
  };
  const stop = async (s: ClientSub, by: "client" | "barber" | "us") => {
    // Who stopped it travels with the subscription, so Stripe's own message about it says the same.
    await d.stripe().subscriptions.update(s.subscription!, { cancel_at_period_end: true, metadata: { stopped_by: by } }, on(s));
    await sync(s, s.subscription!);
  };

  const start = async (user: { id: string; email?: string }, plan: string, native: boolean, key: string): Promise<Response> => {
    const s = await rpc<ClientSub>("server_sub_start", { p_user: user.id, p_plan: plan }), terms = await d.terms(s.account);
    if (!terms.ready) return fail("This barber isn't offering that subscription right now", 409);
    const client = d.stripe(), meta = { kind: KIND, sub_id: s.id }, name = `${s.name}: ${s.barber_name}`.slice(0, 200);
    const fee = terms.platformPaysFees ? { application_fee_percent: subFeePercent(s.price_cents) } : {}, show = { id: s.id, publishableKey: key, stripeAccount: s.account };
    if (native) {
      // The same one every time it's opened, so closing the sheet and coming back can't start two.
      const product = await client.products.create({ name, metadata: meta }, on(s, `sub-product-${s.id}`));
      const customer = await client.customers.create({ email: user.email, metadata: meta }, on(s, `sub-customer-${s.id}`));
      const made = await client.subscriptions.create({
        customer: customer.id, items: [{ price_data: { currency: "usd", unit_amount: s.price_cents, recurring: { interval: "month" }, product: product.id } }], payment_behavior: "default_incomplete",
        payment_settings: { payment_method_types: ["card"], save_default_payment_method: "on_subscription" }, description: name, metadata: meta, ...fee, expand: ["latest_invoice.confirmation_secret"],
      }, on(s, `sub-native-${s.id}`));
      const now = await read(s, made.id), bill = made.latest_invoice;
      if (now.status === "active") return started(s, made.id);
      const secret = bill && typeof bill !== "string" ? bill.confirmation_secret?.client_secret : null;
      return secret && now.status === "incomplete" ? json({ ...show, clientSecret: secret, subscription: made.id }) : fail("We couldn't open checkout. Try again shortly.", 503);
    }
    await d.wallets?.(s.account).catch((e) => d.report?.(e, { account: s.account }));
    const made = await client.checkout.sessions.create({
      mode: "subscription", line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: s.price_cents, recurring: { interval: "month" }, product_data: { name } } }],
      allowed_payment_method_types: ["card"], subscription_data: { metadata: meta, description: name, ...fee }, metadata: meta, client_reference_id: user.id, customer_email: user.email, ui_mode: "embedded_page", redirect_on_completion: "never",
    }, on(s, `sub-web-${s.id}`));
    const now = await client.checkout.sessions.retrieve(made.id, {}, on(s)), id = idOf(now.subscription);
    if (now.status === "complete" && id) return started(s, id);
    return now.status === "open" && made.client_secret ? json({ ...show, clientSecret: made.client_secret, session: made.id }) : fail("We couldn't open checkout. Try again shortly.", 503);
  };

  return {
    async act(req: Request): Promise<Response> {
      const user = await d.user(req); if (!user) return fail("Sign in again.", 401);
      const billing = d.billing(), key = billing.publishableKey; if (!billing.configured || !key) return fail("Payments aren't open yet.", 503);
      const b = (await req.json().catch(() => ({}))) as Record<string, unknown>, wrong = () => fail("Something went wrong. Try again.");
      try {
        if (b.action === "start") return typeof b.plan === "string" && UUID.test(b.plan) ? await start(user, b.plan, b.native === true, key) : wrong();
        const s = typeof b.id === "string" && UUID.test(b.id) ? await load(b.id) : null, client = s?.client_id === user.id, barber = s?.barber_id === user.id;
        if (!s || (!client && !barber)) return fail("We couldn't find that subscription.", 404);
        // Checkout just closed as finished. Stripe also tells our server; whoever comes first saves it.
        if (client && b.action === "finish") {
          let id = typeof b.subscription === "string" && /^sub_\w+$/.test(b.subscription) ? b.subscription : null;
          if (typeof b.session === "string" && /^cs_\w+$/.test(b.session)) { const c = await d.stripe().checkout.sessions.retrieve(b.session, {}, on(s)); id = mine(s, c.metadata) && c.status === "complete" ? idOf(c.subscription) : null; }
          return id ? await started(s, id) : json({ done: false });
        }
        if (client && b.action === "receipts") {
          if (!s.subscription) return json({ receipts: [] });
          const list = await d.stripe().invoices.list({ subscription: s.subscription, limit: 24 }, on(s));
          return json({ receipts: list.data.filter((i) => i.status === "paid" && i.amount_paid > 0).map((i) => ({ id: i.id, at: iso(i.created), cents: i.amount_paid, url: i.invoice_pdf ?? null })) });
        }
        if (!s.subscription || s.status === "pending" || s.status === "ended") return fail("This subscription has ended.", 409);
        if (client && b.action === "cancel") { if (!s.ending) await stop(s, "client"); return json({ done: true }); }
        if (client && b.action === "keep") {
          if (!s.ending) return json({ done: true });
          if (!s.can_keep) return fail("This subscription can't be continued. You can subscribe again once it ends, if the barber still offers it.", 409);
          await d.stripe().subscriptions.update(s.subscription, { cancel_at_period_end: false, metadata: { stopped_by: "" } }, on(s));
          await sync(s, s.subscription); return json({ done: true });
        }
        if (client && b.action === "card") {
          const meta = { kind: CARD, sub_id: s.id }, show = { id: s.id, publishableKey: key, stripeAccount: s.account };
          if (b.native === true) {
            const setup = await d.stripe().setupIntents.create({ customer: s.customer!, usage: "off_session", allowed_payment_method_types: ["card"], metadata: meta }, on(s));
            return setup.client_secret ? json({ ...show, clientSecret: setup.client_secret, setup: setup.id }) : fail("We couldn't open checkout. Try again shortly.", 503);
          }
          const c = await d.stripe().checkout.sessions.create({ mode: "setup", currency: "usd", customer: s.customer!, allowed_payment_method_types: ["card"], metadata: meta, client_reference_id: user.id, ui_mode: "embedded_page", redirect_on_completion: "never" }, on(s));
          return c.client_secret ? json({ ...show, clientSecret: c.client_secret, session: c.id }) : fail("We couldn't open checkout. Try again shortly.", 503);
        }
        if (client && b.action === "finish_card") {
          let id = typeof b.setup === "string" && /^seti_\w+$/.test(b.setup) ? b.setup : null;
          if (typeof b.session === "string" && /^cs_\w+$/.test(b.session)) { const c = await d.stripe().checkout.sessions.retrieve(b.session, {}, on(s)); id = mine(s, c.metadata, CARD) ? idOf(c.setup_intent) : null; }
          return json({ done: id ? await newCard(s, await d.stripe().setupIntents.retrieve(id, {}, on(s))) : false });
        }
        if (barber && b.action === "stop") { if (!s.ending) await stop(s, "barber"); return json({ done: true }); }
        if (barber && b.action === "end") {
          await rpc("server_sub_endable", { p_id: s.id });
          const invoice = s.status === "active" ? paidInvoice(await read(s, s.subscription)) : null;
          if (invoice) await refund(s, invoice);
          await cancelNow(s, s.subscription); await sync(s, s.subscription);
          return json({ done: true, refunded: Boolean(invoice) });
        }
        return wrong();
      } catch (e) {
        if (e instanceof Said) return fail(e.message, 409);
        if (!(e as { type?: string }).type?.startsWith("Stripe")) throw e;
        const x = explain(e); if (x.status === 500) d.report?.(e, { action: b.action }); return fail(x.message, x.status);
      }
    },

    async handleEvent(event: Stripe.Event): Promise<boolean> {
      if (!event.account || event.livemode !== d.billing().livemode) return false;
      const owned = async (m: Stripe.Metadata) => { const s = UUID.test(m.sub_id ?? "") ? await load(m.sub_id) : null; return s?.account === event.account ? s : null; };
      if (event.type === "checkout.session.completed") {
        const c = event.data.object as Stripe.Checkout.Session, m = c.metadata; if (m?.kind !== KIND && m?.kind !== CARD) return false;
        const s = await owned(m), id = idOf(m.kind === KIND ? c.subscription : c.setup_intent); if (!s || !id) return true;
        if (m.kind === KIND) await sync(s, id); else await newCard(s, await d.stripe().setupIntents.retrieve(id, {}, on(s)));
        return true;
      }
      if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        const sub = event.data.object as Stripe.Subscription; if (sub.metadata?.kind !== KIND) return false;
        const s = await owned(sub.metadata); if (s) await sync(s, sub.id);
        return true;
      }
      if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
        const of = (event.data.object as Stripe.Invoice).parent?.subscription_details; if (of?.metadata?.kind !== KIND) return false;
        const s = await owned(of.metadata), id = idOf(of.subscription); if (s && id) await sync(s, id);
        return true;
      }
      return false;
    },

    /** Once a day: nobody keeps paying for a barber who can't be booked, and a month Stripe's message missed still counts. */
    async daily() {
      if (!d.billing().configured) return { subs: 0, subsFailed: 0 };
      const due = await rpc<{ done: string[]; stop: string[]; look: string[] }>("server_subs_due", {}); let failed = 0;
      const each = async (ids: string[], run: (s: ClientSub, id: string) => Promise<unknown>) => { for (const id of ids) try { const s = await load(id); if (s?.subscription) await run(s, s.subscription); } catch (e) { failed++; d.report?.(e, { sub: id }); } };
      await each(due.done, async (s, id) => { await cancelNow(s, id); await sync(s, id); });
      await each(due.stop, (s) => stop(s, "us"));
      await each(due.look, sync);
      return { subs: due.done.length + due.stop.length + due.look.length, subsFailed: failed };
    },
  };
}
const service = createClientSubs({
  user: userFrom, stripe, rpc: (n, a) => db().rpc(n, a), secret: () => SECRET,
  terms: async (account) => { const r = await getChargeReadiness(account); return { ready: r.chargesEnabled, platformPaysFees: r.platformPaysFees }; },
  billing: () => { const b = billingConfiguration(); return { configured: b.configured, livemode: b.configured ? paymentMode().livemode : b.livemode, publishableKey: b.publishableKey }; },
  wallets: (account) => registerApplePay(stripe(), account), report: (error, extra) => Sentry.captureException(error, { tags: { area: "subscriptions" }, extra }),
});
export async function subAction(req: Request): Promise<Response> {
  try { return await service.act(req); }
  catch (e) { Sentry.captureException(e, { tags: { area: "subscriptions" } }); return fail("Something went wrong on our side. Try again in a moment.", 503); }
}
export const handleSubEvent = service.handleEvent;
export const subsDaily = service.daily;

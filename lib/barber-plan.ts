import "server-only";
import type Stripe from "stripe";
import { isEvery, PLANS, TRIAL_DAYS, type Every } from "@/lib/plans";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { NAME, SITE } from "@/lib/site";

const KIND = "barber_plan", CARD = "barber_plan_card";
const RUNNING = ["trialing", "active", "past_due"];

export interface PlanDeps {
  user: (req: Request) => Promise<{ id: string; email?: string } | null>;
  billing: () => { configured: boolean; livemode: boolean | null; publishableKey: string | null };
  stripe: () => Stripe;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  secret: () => string;
}
interface State { page: string; ready: boolean; waived: boolean; attempt: string; session: string | null; customer: string | null; subscription: string | null; status: string; every: Every | null; cancels: boolean; trial_used: boolean; checkout_token: string | null }
interface Due { user: string; subscription: string; gone: boolean; removed: boolean }
const fail = (error: string, status = 400) => json({ error }, status);
const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);
const iso = (s: number | null | undefined) => (s ? new Date(s * 1000).toISOString() : null);
const holdMessage = "Finish or cancel the membership checkout you already started.";
/** One product in Stripe for both prices, made the first time someone starts a plan. */
const PRODUCT = "frechcut_barber_plan";
const priceOf = (every: Every) => ({ currency: "usd", unit_amount: PLANS[every].cents, recurring: { interval: every }, product: PRODUCT });

/**
 * The web membership has a seven-day trial for eligible barbers. Stripe keeps the subscription; our
 * database keeps a copy that decides whether the page is public. The copy is made from Stripe, never from what the browser says:
 * right after checkout, when Stripe calls us, when the barber changes something, and every day for renewals.
 */
export function createBarberPlan(d: PlanDeps) {
  const rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const { data, error } = await d.rpc(name, { p_secret: d.secret(), ...args });
    if (error) throw new Error(`Couldn't save the plan (${name})`);
    return data as T;
  };
  const state = (user: string, more: Record<string, unknown> = {}) => rpc<State | null>("server_barber_plan", { p_user: user, ...more });

  /** Copies a subscription from Stripe. Only one of our plans, for the person it was opened for. */
  const copy = async (user: string, sub: Stripe.Subscription) => {
    if (sub.metadata.kind !== KIND || sub.metadata.user_id !== user || sub.livemode !== d.billing().livemode) throw new Error("That subscription isn't this barber's plan");
    const item = sub.items.data[0], every = item?.price.recurring?.interval;
    return rpc<{ kept: boolean; live?: boolean }>("server_barber_plan_set", {
      p_user: user, p_customer: idOf(sub.customer), p_subscription: sub.id, p_status: sub.status, p_every: isEvery(every) ? every : null, p_renews: iso(sub.cancel_at ?? item?.current_period_end), p_trial_end: iso(sub.trial_end),
      p_cancels: sub.cancel_at_period_end || Boolean(sub.cancel_at), p_live: sub.livemode,
      p_price_cents: item?.price.unit_amount ?? null,
    });
  };
  let made = false;
  const product = async () => {
    if (made) return;
    await d.stripe().products.create({ id: PRODUCT, name: `${NAME} for barbers`, description: "Your page, bookings, website and Studio. No commission." })
      .catch((e: { code?: string }) => { if (e.code !== "resource_already_exists") throw e; });
    made = true;
  };
  const sync = async (user: string, id: string) => copy(user, await d.stripe().subscriptions.retrieve(id));

  /** A finished checkout: a new plan, or a new card for the plan they have. */
  const finish = async (user: string, session: Stripe.Checkout.Session) => {
    if (session.metadata?.user_id !== user || session.status !== "complete" || session.livemode !== d.billing().livemode) return false;
    if (session.metadata.kind === KIND) { const id = idOf(session.subscription); if (id) await sync(user, id); return Boolean(id); }
    if (session.metadata.kind !== CARD) return false;
    const s = await state(user), setup = idOf(session.setup_intent);
    if (!s?.subscription || !setup || idOf(session.customer) !== s.customer) return false;
    return updateCard(user, s.subscription, await d.stripe().setupIntents.retrieve(setup));
  };

  const updateCard = async (user: string, subscription: string, setup: Stripe.SetupIntent) => {
    const card = idOf(setup.payment_method);
    if (setup.status !== "succeeded" || !card) return false;
    const client = d.stripe();
    const sub = await client.subscriptions.update(subscription, { default_payment_method: card, expand: ["latest_invoice"] }, { idempotencyKey: `plan-card-${setup.id}` });
    // A renewal that failed is tried again with the new card.
    const bill = sub.latest_invoice;
    if (sub.status === "past_due" && bill && typeof bill !== "string" && bill.status === "open") {
      await client.invoices.pay(bill.id!, { payment_method: card }, { idempotencyKey: `plan-invoice-${setup.id}` }).catch(() => null);
    }
    await sync(user, subscription);
    return true;
  };

  const checkout = async (user: { id: string; email?: string }, s: State, every: Every, key: string, hosted: boolean) => {
    const sessions = d.stripe().checkout.sessions;
    const show = (session: Stripe.Checkout.Session) => hosted
      ? json({ url: session.url, session: session.id })
      : json({ clientSecret: session.client_secret, publishableKey: key, session: session.id });
    if (s.session) {
      const old = await sessions.retrieve(s.session);
      if (old.metadata?.user_id !== user.id || old.livemode !== d.billing().livemode) return fail("We couldn't confirm this checkout. Contact support.", 409);
      if (old.status === "complete") { await finish(user.id, old); return json({ done: true }); }
      if (old.status === "open" && old.metadata.kind === KIND && old.metadata.every === every &&
          old.metadata.cents === String(PLANS[every].cents) && (hosted ? old.ui_mode === "hosted" && old.url : old.client_secret)) return show(old);
      if (old.status === "open") await sessions.expire(old.id);
      s = (await state(user.id, { p_attempt: s.attempt, p_session: s.session, p_expired: true }))!;
    }
    await product();
    const meta = { kind: KIND, user_id: user.id, every, cents: String(PLANS[every].cents) };
    const made = await sessions.create({
      mode: "subscription", line_items: [{ quantity: 1, price_data: priceOf(every) }],
      subscription_data: { metadata: meta, description: `${NAME} for barbers`, ...(s.trial_used ? {} : { trial_period_days: TRIAL_DAYS }) }, payment_method_collection: "always",
      metadata: meta, client_reference_id: user.id, ...(s.customer ? { customer: s.customer } : { customer_email: user.email }),
      ...(hosted ? { ui_mode: "hosted", integration_identifier: "haircutte-mobile-membership-tphqrgud", success_url: `${SITE}/dashboard/plan`, cancel_url: `${SITE}/dashboard/plan` }
        : { ui_mode: "embedded_page", integration_identifier: "haircutte-web-membership-nqvyxpat", redirect_on_completion: "never" }),
    }, { idempotencyKey: hosted ? `barber-plan-hosted-${s.attempt}-${every}` : `barber-plan-${s.attempt}-${every}` });
    const kept = await state(user.id, { p_attempt: s.attempt, p_session: made.id });
    if (kept?.session !== made.id) {
      await sessions.expire(made.id).catch(() => null);
      return fail("Your checkout changed. Open it again.", 409);
    }
    if (!(hosted ? made.url : made.client_secret)) return fail("Your checkout changed. Open it again.", 409);
    return show(made);
  };

  const clearCheckout = async (user: string, s: State, cancel: boolean) => {
    if (!s.session) return true;
    const client = d.stripe().checkout.sessions, session = await client.retrieve(s.session);
    if (session.metadata?.user_id !== user || session.metadata.kind !== KIND || session.livemode !== d.billing().livemode) return false;
    if (session.status === "complete") { await finish(user, session); return false; }
    if (session.status === "open") {
      if (!cancel) return false;
      // A simultaneous payment can complete first. An unsuccessful expiration leaves access to its webhook.
      await client.expire(session.id);
    }
    await state(user, { p_attempt: s.attempt, p_session: s.session, p_expired: true });
    if (s.checkout_token) await rpc("server_barber_plan_checkout", { p_user: user, p_provider: "stripe", p_action: "release", p_token: s.checkout_token });
    return true;
  };

  return {
    async clearBeforeApple(user: string) {
      const s = await state(user);
      return !s?.session || clearCheckout(user, s, false);
    },

    async act(req: Request): Promise<Response> {
      const user = await d.user(req); if (!user) return fail("Sign in first", 401);
      const billing = d.billing();
      if (!billing.configured || billing.livemode === null || !billing.publishableKey) return fail("Payments aren't set up yet.", 503);
      const body = (await req.json().catch(() => ({}))) as { action?: unknown; every?: unknown; session?: unknown; native?: unknown; setup?: unknown };
      const s = await state(user.id);
      if (!s) return fail("Start your application first.", 409);
      const client = d.stripe(), runs = RUNNING.includes(s.status);

      if (body.action === "start") {
        if (s.waived || runs) return json({ done: true });
        if (s.page === "removed") return fail("Your barber page was taken down. Contact us to get it back.", 409);
        if (s.page === "draft" && !s.ready) return fail("Finish every step first. Then you can publish.", 409);
        if (!isEvery(body.every)) return fail("Pick monthly or yearly.");
        const held = await rpc<{ outcome: string }>("server_barber_plan_checkout", { p_user: user.id, p_provider: "stripe", p_action: "start" });
        if (held.outcome === "active") return json({ done: true });
        if (held.outcome !== "ok") return fail(held.outcome === "busy" ? holdMessage : "Finish every step first. Then you can publish.", 409);
        return checkout(user, s, body.every, billing.publishableKey, body.native === true);
      }
      if (body.action === "cancel_checkout") {
        if (!s.session || s.session !== body.session) return json({ done: false });
        return json({ done: await clearCheckout(user.id, s, true) });
      }
      // Checkout just closed as finished. Stripe also tells our server; whoever comes first saves it.
      if (body.action === "finish") {
        if (typeof body.session !== "string" || !body.session.startsWith("cs_")) return fail("Something went wrong. Try again.");
        return json({ done: await finish(user.id, await client.checkout.sessions.retrieve(body.session)) });
      }
      if (!s.subscription || !s.customer) return fail("You don't have a plan yet.", 409);
      if (body.action === "refresh") { await sync(user.id, s.subscription); return json({ done: true }); }
      if (body.action === "receipts") {
        const list = await client.invoices.list({ customer: s.customer, limit: 24 });
        return json({ receipts: list.data.filter((i) => i.status === "paid" && i.amount_paid > 0).map((i) => ({ id: i.id, at: iso(i.created), cents: i.amount_paid, url: i.invoice_pdf ?? null })) });
      }
      if (!runs) return fail("Your plan has ended. Start it again.", 409);
      if (body.action === "cancel" || body.action === "resume") {
        await client.subscriptions.update(s.subscription, { cancel_at_period_end: body.action === "cancel" });
        await sync(user.id, s.subscription); return json({ done: true });
      }
      if (body.action === "switch") {
        if (!isEvery(body.every)) return fail("Pick monthly or yearly.");
        const sub = await client.subscriptions.retrieve(s.subscription), item = sub.items.data[0];
        if (item.price.recurring?.interval !== body.every) {
          // Nothing is owed during the free days. After them, what's left of the old price is taken off the new one.
          await client.subscriptions.update(s.subscription, { items: [{ id: item.id, price_data: priceOf(body.every) }], metadata: { ...sub.metadata, every: body.every },
            proration_behavior: sub.status === "trialing" ? "none" : "always_invoice", ...(sub.status === "trialing" ? {} : { payment_behavior: "error_if_incomplete" as const }) });
        }
        await sync(user.id, s.subscription); return json({ done: true });
      }
      if (body.action === "card") {
        const meta = { kind: CARD, user_id: user.id };
        if (body.native === true) {
          const setup = await client.setupIntents.create({ customer: s.customer, usage: "off_session", allowed_payment_method_types: ["card"], metadata: { ...meta, subscription: s.subscription } });
          if (!setup.client_secret) return fail("We couldn't open checkout. Try again shortly.", 503);
          return json({ clientSecret: setup.client_secret, publishableKey: billing.publishableKey, setup: setup.id });
        }
        const made = await client.checkout.sessions.create({ mode: "setup", currency: "usd", customer: s.customer, metadata: meta, client_reference_id: user.id, ui_mode: "embedded_page", redirect_on_completion: "never" });
        if (!made.client_secret) return fail("We couldn't open checkout. Try again shortly.", 503);
        return json({ clientSecret: made.client_secret, publishableKey: billing.publishableKey, session: made.id });
      }
      if (body.action === "finish_card") {
        if (typeof body.setup !== "string" || !/^seti_\w+$/.test(body.setup)) return fail("Something went wrong. Try again.");
        const setup = await client.setupIntents.retrieve(body.setup);
        if (setup.livemode !== billing.livemode || idOf(setup.customer) !== s.customer || setup.metadata?.kind !== CARD
          || setup.metadata.user_id !== user.id || setup.metadata.subscription !== s.subscription) return fail("We couldn't confirm this checkout. Contact support.", 409);
        return json({ done: await updateCard(user.id, s.subscription, setup) });
      }
      return fail("Something went wrong. Try again.");
    },

    async handleEvent(event: Stripe.Event): Promise<boolean> {
      if (event.account || event.livemode !== d.billing().livemode) return false;
      if (event.type === "checkout.session.completed") {
        const s = event.data.object as Stripe.Checkout.Session;
        if ((s.metadata?.kind !== KIND && s.metadata?.kind !== CARD) || !s.metadata.user_id) return false;
        await finish(s.metadata.user_id, s);
        return true;
      }
      // Fetched fresh: these can arrive out of order.
      if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        const sub = event.data.object as Stripe.Subscription;
        if (sub.metadata.kind !== KIND || !sub.metadata.user_id) return false;
        await sync(sub.metadata.user_id, sub.id);
        return true;
      }
      return false;
    },

    /** Once a day: renewals and late cards, and no more charges for a barber who left or was taken down. */
    async daily() {
      if (!d.billing().configured) return { plans: 0, failed: 0 };
      const due = await rpc<Due[]>("server_plans_due", {}), client = d.stripe(); let failed = 0;
      for (const p of due) {
        try {
          if (p.gone) { await client.subscriptions.cancel(p.subscription).catch((e: { code?: string }) => { if (e.code !== "resource_missing") throw e; }); await rpc("server_plan_forget", { p_user: p.user }); continue; }
          if (p.removed) await client.subscriptions.update(p.subscription, { cancel_at_period_end: true });
          await sync(p.user, p.subscription);
        } catch (e) { failed++; console.error("plan not updated", p.subscription, (e as Error).message); }
      }
      return { plans: due.length, failed };
    },
  };
}
const service = createBarberPlan({
  user: userFrom, stripe, rpc: (n, a) => db().rpc(n, a), secret: () => SECRET,
  billing: () => { const b = billingConfiguration(); return { configured: b.configured, livemode: b.configured ? paymentMode().livemode : b.livemode, publishableKey: b.publishableKey }; },
});
export const planAction = service.act;
export const clearCheckoutBeforeApple = service.clearBeforeApple;
export const handlePlanEvent = service.handleEvent;
export const planDaily = service.daily;

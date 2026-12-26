import "server-only";
import type Stripe from "stripe";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { NAME } from "@/lib/site";

/** One-time application fee, in cents. Due at the last step, once everything is filled in, so the page goes live right after. */
export const BARBER_FEE_CENTS = 5000;
const KIND = "barber_fee";

export interface FeeDeps {
  user: (req: Request) => Promise<{ id: string; email?: string } | null>;
  billing: () => { configured: boolean; livemode: boolean | null; publishableKey: string | null };
  stripe: () => Stripe;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  secret: () => string;
}
type State = { status: string; ready: boolean; paid: boolean; attempt: string; session: string | null; missing: string[] };
const fail = (error: string, status = 400) => json({ error }, status);

export function createBarberFee(d: FeeDeps) {
  const state = async (user: string, attempt?: string, session?: string, expired = false) => {
    const { data, error } = await d.rpc("server_barber_fee", { p_secret: d.secret(), p_user: user, p_attempt: attempt ?? null, p_session: session ?? null, p_expired: expired });
    if (error) throw new Error("Couldn't check the application fee");
    return data as State | null;
  };
  return {
    async pay(req: Request): Promise<Response> {
      const user = await d.user(req); if (!user) return fail("Sign in first", 401);
      const billing = d.billing();
      if (!billing.configured || billing.livemode === null || !billing.publishableKey) return fail("Payments aren't set up yet.", 503);
      let s = await state(user.id);
      if (!s) return fail("Start your application first.", 409);
      if (s.paid) return json({ paid: true });
      if (!s.ready) return fail("Finish every step first. Then you can pay and publish.", 409);
      const sessions = d.stripe().checkout.sessions;
      if (s.session) {
        const old = await sessions.retrieve(s.session);
        if (old.livemode !== billing.livemode || old.metadata?.user_id !== user.id || old.metadata?.kind !== KIND || old.amount_total !== BARBER_FEE_CENTS) return fail("We couldn't confirm this checkout. Contact support.", 409);
        if (old.payment_status === "paid" || old.status === "complete") return json({ confirming: true });
        if (old.status === "open" && old.client_secret) return json({ clientSecret: old.client_secret, publishableKey: billing.publishableKey });
        s = (await state(user.id, s.attempt, s.session, true))!;
        if (s.paid) return json({ paid: true });
      }
      const meta = { kind: KIND, user_id: user.id };
      const made = await sessions.create({
        mode: "payment", line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: BARBER_FEE_CENTS, product_data: { name: `${NAME} application fee`, description: "One-time. No commission on your appointments." } } }],
        metadata: meta, payment_intent_data: { metadata: meta, description: `${NAME} application fee` }, client_reference_id: user.id, customer_email: user.email ?? undefined,
        ui_mode: "embedded_page", redirect_on_completion: "never",
      }, { idempotencyKey: `barber-fee-${s.attempt}` });
      const kept = await state(user.id, s.attempt, made.id);
      if (kept?.session !== made.id || !made.client_secret) return fail("Your checkout changed. Open it again.", 409);
      return json({ clientSecret: made.client_secret, publishableKey: billing.publishableKey });
    },

    async handleEvent(event: Stripe.Event): Promise<boolean> {
      if (event.account || event.livemode !== d.billing().livemode) return false;
      if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.metadata?.kind !== KIND || !s.metadata.user_id) return false;
        if (s.payment_status !== "paid") return true;
        if (s.amount_total !== BARBER_FEE_CENTS || s.currency !== "usd") { console.error("barber fee amount mismatch", s.id); return true; }
        const { error } = await d.rpc("server_barber_fee_paid", { p_secret: d.secret(), p_user: s.metadata.user_id, p_session: s.id, p_live: event.livemode, p_amount: s.amount_total });
        if (error) throw new Error("Couldn't record the application fee");
        return true;
      }
      // Refunding the fee in full, or losing it to a chargeback, takes the barber's page down.
      if (event.type === "charge.refunded" || event.type === "charge.dispute.closed") {
        const o = event.data.object as Stripe.Charge | Stripe.Dispute, pi = typeof o.payment_intent === "string" ? o.payment_intent : o.payment_intent?.id;
        if (!pi) return false;
        const intent = await d.stripe().paymentIntents.retrieve(pi);
        if (intent.metadata?.kind !== KIND || !intent.metadata.user_id) return false;
        if (event.type === "charge.refunded" ? !(o as Stripe.Charge).refunded : (o as Stripe.Dispute).status !== "lost") return true;
        const found = await d.stripe().checkout.sessions.list({ payment_intent: pi, limit: 1 });
        const session = found.data[0];
        if (!session || session.metadata?.user_id !== intent.metadata.user_id) throw new Error("Couldn't match the refunded application fee");
        const { error } = await d.rpc("server_barber_fee_reversed", { p_secret: d.secret(), p_user: intent.metadata.user_id, p_session: session.id });
        if (error) throw new Error("Couldn't record the refunded application fee");
        return true;
      }
      return false;
    },
  };
}
const service = createBarberFee({
  user: userFrom, stripe, rpc: (n, a) => db().rpc(n, a), secret: () => SECRET,
  billing: () => { const b = billingConfiguration(); return { configured: b.configured, livemode: b.configured ? paymentMode().livemode : b.livemode, publishableKey: b.publishableKey }; },
});
export const payFee = service.pay;
export const handleFeeEvent = service.handleEvent;

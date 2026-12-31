import "server-only";
import type Stripe from "stripe";
import { explain, fail, idOf } from "@/lib/direct-charge";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";

/** What the pages show of a saved card. The number stays at Stripe. */
export interface SavedCard { id: string; brand: string; last4: string; month: number; year: number; first: boolean }
const KIND = "saved_card", MOST = 8;

export interface CardDeps {
  user: (req: Request) => Promise<{ id: string; email?: string } | null>;
  stripe: () => Stripe;
  billing: () => { configured: boolean; livemode: boolean; publishableKey: string | null };
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  secret: () => string;
}
/**
 * Cards people save to pay deposits and gift cards faster. Stripe keeps them under a customer on our own account; our database only
 * knows which customer is whose. Nothing is charged on our account: paying makes a one-time copy on the barber's (lib/direct-charge.ts).
 */
export function createCards(d: CardDeps) {
  const customerOf = async (user: string, made?: string) => {
    const { data, error } = await d.rpc("server_card_customer", { p_secret: d.secret(), p_user: user, p_live: d.billing().livemode, ...(made ? { p_customer: made } : {}) });
    if (error) throw new Error("Couldn't load the saved cards");
    return (data as string | null) ?? null;
  };
  const list = async (customer: string): Promise<SavedCard[]> => {
    const [c, l] = await Promise.all([d.stripe().customers.retrieve(customer), d.stripe().customers.listPaymentMethods(customer, { type: "card", limit: 20 })]);
    const chosen = c.deleted ? null : idOf(c.invoice_settings?.default_payment_method), first = l.data.some((p) => p.id === chosen) ? chosen : l.data[0]?.id;
    return l.data.filter((p) => p.card).map((p) => ({ id: p.id, brand: p.card!.display_brand ?? p.card!.brand, last4: p.card!.last4, month: p.card!.exp_month, year: p.card!.exp_year, first: p.id === first })).sort((a, b) => Number(b.first) - Number(a.first));
  };
  /** The customer, only if the card is one of theirs. */
  const owner = async (user: string, card: string) => {
    const customer = await customerOf(user); if (!customer) return null;
    const p = await d.stripe().paymentMethods.retrieve(card).catch((e: { code?: string }) => { if (e.code === "resource_missing") return null; throw e; });
    return p && idOf(p.customer) === customer ? customer : null;
  };
  return {
    owner,
    async act(req: Request): Promise<Response> {
      const user = await d.user(req); if (!user) return fail("Sign in first", 401);
      const billing = d.billing(); if (!billing.configured || !billing.publishableKey) return fail("Payments aren't set up yet.", 503);
      const { action, card, native } = (await req.json().catch(() => ({}))) as { action?: unknown; card?: unknown; native?: unknown }, client = d.stripe();
      const show = async (customer: string | null) => json({ cards: customer ? await list(customer) : [] });
      try {
        let customer = await customerOf(user.id);
        if (action === "list") return await show(customer);
        if (action === "add") {
          if (customer && (await list(customer)).length >= MOST) return fail("You have 8 cards saved. Remove one first.", 409);
          if (!customer) customer = await customerOf(user.id, (await client.customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `card-customer-${billing.livemode}-${user.id}` })).id);
          if (!customer) return fail("Something went wrong on our side. Try again in a moment.", 503);
          if (native === true) {
            const setup = await client.setupIntents.create({ customer, usage: "on_session", allowed_payment_method_types: ["card"], metadata: { kind: KIND, user_id: user.id } });
            return setup.client_secret ? json({ clientSecret: setup.client_secret, publishableKey: billing.publishableKey }) : fail("We couldn't open checkout. Try again shortly.", 503);
          }
          const s = await client.checkout.sessions.create({ mode: "setup", currency: "usd", customer, allowed_payment_method_types: ["card"], metadata: { kind: KIND, user_id: user.id }, client_reference_id: user.id, ui_mode: "embedded_page", redirect_on_completion: "never" });
          return s.client_secret ? json({ clientSecret: s.client_secret, publishableKey: billing.publishableKey }) : fail("We couldn't open checkout. Try again shortly.", 503);
        }
        if (!customer) return fail("That card isn't saved anymore. Use another one.", 409);
        if (action === "added") {
          // Saving the same card again replaces the old copy. Stripe lists the newest first.
          const seen = new Set<string>(), l = (await client.customers.listPaymentMethods(customer, { type: "card", limit: 20 })).data;
          for (const p of l) { const f = p.card?.fingerprint; if (!f) continue; if (seen.has(f)) await client.paymentMethods.detach(p.id); seen.add(f); }
          return await show(customer);
        }
        if (typeof card !== "string" || !/^pm_\w+$/.test(card) || !(await owner(user.id, card))) return fail("That card isn't saved anymore. Use another one.", 409);
        if (action === "remove") { await client.paymentMethods.detach(card); return await show(customer); }
        if (action === "first") { await client.customers.update(customer, { invoice_settings: { default_payment_method: card } }); return await show(customer); }
        return fail("Something went wrong. Try again.");
      } catch (e) { const x = explain(e); return fail(x.message, x.status); }
    },
    /** Once a day: an account that was deleted takes its saved cards with it. */
    async daily(): Promise<number> {
      const billing = d.billing(); if (!billing.configured) return 0;
      const ask = async (gone?: string) => { const { data, error } = await d.rpc("server_leftovers", { p_secret: d.secret(), p_live: billing.livemode, ...(gone ? { p_customer: gone } : {}) }); if (error) throw new Error("Couldn't load what's left behind"); return (data as { customers: string[] }).customers; };
      const all = await ask(), failed: unknown[] = [];
      for (const c of all) try { await d.stripe().customers.del(c).catch((e: { code?: string }) => { if (e.code !== "resource_missing") throw e; }); await ask(c); } catch (e) { failed.push(e); }
      if (failed.length) throw new AggregateError(failed, `${failed.length} of ${all.length} deleted accounts still have cards at Stripe`);
      return all.length;
    },
  };
}
const service = createCards({
  user: userFrom, stripe, rpc: (n, a) => db().rpc(n, a), secret: () => SECRET,
  billing: () => { const b = billingConfiguration(); return { configured: b.configured, livemode: b.configured && paymentMode().livemode, publishableKey: b.publishableKey }; },
});
export const cardAction = service.act;
export const cardOwner = service.owner;
export const cardsDaily = service.daily;

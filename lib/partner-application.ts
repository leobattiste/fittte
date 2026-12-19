import "server-only";
import type Stripe from "stripe";
import { billingConfiguration, db, json, paymentMode, SECRET, stripe, userFrom } from "@/lib/server";
import { connectErrorResponse, connectResponse, connectService } from "@/lib/stripe-connect";

/** One-time fee to become a partner, in cents. */
export const PARTNER_FEE_CENTS = 3900;
const fail = (error: string, status = 400) => json({ error }, status);

async function application(userId: string) {
  const { data } = await db().rpc("server_partner_application", { p_secret: SECRET, p_user: userId });
  return (data ?? null) as {
    identity_status?: string; identity_session?: string | null; identity_livemode?: boolean | null;
    fee_paid_at?: string | null; fee_livemode?: boolean | null; started_at?: string | null; submitted_at?: string | null;
    problems?: string[]; approved?: boolean;
  } | null;
}

async function setIdentity(user: string, session: string, status: string, livemode: boolean, error: string | null = null) {
  const r = await db().rpc("server_set_identity", { p_secret: SECRET, p_user: user, p_session: session, p_status: status, p_error: error, p_livemode: livemode });
  if (r.error) throw new Error("Couldn't record ID check");
}

/** Optional ID check (Stripe Identity: government ID plus a matching selfie). Open to applicants and partners, from the application or Settings. */
export async function startIdentity(req: Request) {
  const user = await userFrom(req); if (!user) return fail("Sign in first", 401);
  const billing = billingConfiguration();
  if (!billing.configured || billing.livemode === null) return fail("ID checks aren't set up yet.", 503);
  const livemode = billing.livemode;
  const app = await application(user.id);
  // Approved partners from before applications were saved may have no application row yet.
  const approved = app?.approved ?? Boolean((await db().rpc("is_student", { uid: user.id })).data);
  if (!app?.started_at && !approved) return fail("Start your partner application first.", 403);
  const sameMode = app?.identity_livemode === livemode || app?.identity_livemode == null;
  if (app?.identity_status === "verified" && sameMode) return json({ verified: true });
  if (app?.identity_session && app.identity_status === "pending" && sameMode) {
    try {
      const old = await stripe().identity.verificationSessions.retrieve(app.identity_session);
      if (old.status === "verified") { await setIdentity(user.id, old.id, "verified", livemode); return json({ verified: true }); }
      if (old.status === "processing") return json({ processing: true });
      if (old.status === "requires_input" && old.client_secret) return json({ clientSecret: old.client_secret, publishableKey: billing.publishableKey });
    } catch { /* session from another environment or gone: start a new one */ }
  }
  const s = await stripe().identity.verificationSessions.create({
    type: "document",
    options: { document: { require_matching_selfie: true, require_live_capture: true, allowed_types: ["driving_license", "id_card", "passport"] } },
    metadata: { user_id: user.id, kind: "partner_identity" },
    client_reference_id: user.id,
  }, { idempotencyKey: `partner-identity-${user.id}-${Date.now()}` });
  await setIdentity(user.id, s.id, "pending", livemode);
  // Opened in Stripe's modal over fittte (stripe.verifyIdentity), not a redirect.
  return json({ clientSecret: s.client_secret, publishableKey: billing.publishableKey });
}

/** Application fee: payable once every required section is complete and payouts are connected. Paying it submits the application. */
export async function payFee(req: Request) {
  const user = await userFrom(req); if (!user) return fail("Sign in first", 401);
  const billing = billingConfiguration();
  if (!billing.configured || billing.livemode === null) return fail("Payments aren't set up yet.", 503);
  const app = await application(user.id);
  if (!app?.started_at) return fail("Start your partner application first.", 409);
  if (app.problems?.length) return fail("Finish every required section before paying the application fee.", 409);
  if (app.fee_paid_at && app.fee_livemode === billing.livemode) return json({ paid: true, submitted: Boolean(app.submitted_at) });
  let payouts;
  try { payouts = await connectService.applicationPayoutStatus(req); } catch { return fail("We couldn't check your payout account. Try again.", 502); }
  if (!payouts.connected || !payouts.complete) return fail("Connect your payout account before paying the application fee.", 409);
  const live = billing.livemode;
  const reserve = async (attempt?: string, session?: string, expired = false) => {
    const { data, error } = await db().rpc("server_fee_checkout", {
      p_secret: SECRET, p_user: user.id, p_live: live,
      p_attempt: attempt ?? null, p_session: session ?? null, p_expired: expired,
    });
    if (error || !data) throw new Error("Could not confirm checkout state");
    return data as { attempt: string; session?: string; paid?: boolean; submitted?: boolean };
  };
  let state = await reserve();
  if (state.paid) return json({ paid: true, submitted: !!state.submitted });
  const checkout = stripe().checkout.sessions;
  if (state.session) {
    const current = await checkout.retrieve(state.session);
    if (current.livemode !== live || current.metadata?.user_id !== user.id || current.metadata?.kind !== "partner_fee" ||
        current.amount_total !== PARTNER_FEE_CENTS || current.currency !== "usd") return fail("Unable to confirm this checkout. Contact support.",409);
    if (current.payment_status === "paid" || current.status === "complete") return json({ confirming: true });
    if (current.status === "open" && current.client_secret) return connectResponse({ clientSecret:current.client_secret, publishableKey:billing.publishableKey });
    if (current.status !== "expired") return fail("We’re checking your previous payment. Try again shortly.",409);
    state = await reserve(state.attempt, state.session, true);
    if (state.paid) return json({ paid: true, submitted: !!state.submitted });
    if (state.session) return fail("Your checkout changed. Please reopen it.",409);
  }
  const s = await checkout.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: PARTNER_FEE_CENTS, product_data: { name: "fittte partner application fee", description: "One-time. No booking fees or commissions." } } }],
    metadata: { kind: "partner_fee", user_id: user.id },
    payment_intent_data: { metadata: { kind: "partner_fee", user_id: user.id }, description: "fittte partner application fee" },
    client_reference_id: user.id,
    customer_email: user.email ?? undefined,
    ui_mode: "embedded_page",
    redirect_on_completion: "never",
  }, { idempotencyKey: "partner-fee-" + state.attempt });
  const saved = await reserve(state.attempt, s.id);
  if (saved.paid) return json({paid:true, submitted:!!saved.submitted});
  if (saved.session !== s.id || !s.client_secret) return fail("Please reopen the application fee checkout.",409);
  return connectResponse({ clientSecret: s.client_secret, publishableKey: billing.publishableKey });
}

/** Payout step status for the application (connected and nothing Stripe currently needs). */
export async function payoutStatus(req: Request) {
  const user = await userFrom(req); if (!user) return fail("Sign in first", 401);
  try { return connectResponse(await connectService.applicationPayoutStatus(req)); }
  catch (error) { return connectErrorResponse(error); }
}

const REASONS: Record<string, string> = {
  document_expired: "Your ID has expired.", document_unverified_other: "We couldn't verify that ID.",
  document_type_not_supported: "That type of ID isn't supported.", selfie_face_mismatch: "Your selfie didn't match your ID photo.",
  selfie_unverified_other: "We couldn't verify your selfie.", consent_declined: "You declined the ID check.", under_supported_age: "Partners must be 18 or older.",
};

/** Webhook: ID check results and fee payments. Returns true when the event was ours. */
export async function handlePartnerEvent(event: Stripe.Event): Promise<boolean> {
  if (event.account || event.livemode !== paymentMode().livemode) return false;
  if (event.type.startsWith("identity.verification_session.")) {
    const s = event.data.object as Stripe.Identity.VerificationSession;
    const user = s.metadata?.user_id; if (!user || s.metadata?.kind !== "partner_identity") return true;
    const mode = event.livemode;
    if (event.type === "identity.verification_session.verified") await setIdentity(user, s.id, "verified", mode);
    else if (event.type === "identity.verification_session.requires_input") {
      const code = s.last_error?.code ?? "";
      await setIdentity(user, s.id, code === "consent_declined" || !s.last_error ? "pending" : "failed", mode, REASONS[code] ?? (s.last_error ? "We couldn't verify your ID." : null));
    } else if (event.type === "identity.verification_session.canceled") await setIdentity(user, s.id, "none", mode);
    return true;
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.metadata?.kind !== "partner_fee" || !s.metadata.user_id) return false;
    if (s.payment_status !== "paid") return true;
    // Only the exact fee counts; anything else is recorded nowhere and needs a look in Stripe.
    if (s.amount_total !== PARTNER_FEE_CENTS || s.currency !== "usd") { console.error("partner fee amount mismatch", s.id); return true; }
    const r = await db().rpc("server_mark_partner_fee", { p_secret: SECRET, p_user: s.metadata.user_id, p_session: s.id, p_livemode: event.livemode, p_amount: s.amount_total });
    if (r.error) throw new Error("Couldn't record partner fee");
    return true;
  }
  // A fully refunded application fee, or a chargeback the platform lost, takes the partner off Partners.
  if (event.type === "charge.refunded" || event.type === "charge.dispute.closed") {
    const charge = event.type === "charge.refunded"
      ? event.data.object as Stripe.Charge
      : await stripe().charges.retrieve(String((event.data.object as Stripe.Dispute).charge));
    if (event.type === "charge.dispute.closed" && (event.data.object as Stripe.Dispute).status !== "lost") return true;
    if (event.type === "charge.refunded" && charge.amount_refunded < charge.amount) return true;
    const user = await feeOwner(charge);
    if (!user) return false;
    const payment = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
    if (!payment) throw new Error("Missing application fee payment reference");
    const sessions = await stripe().checkout.sessions.list({ payment_intent: payment, limit: 1 });
    const original = sessions.data[0];
    if (!original || original.metadata?.kind !== "partner_fee" || original.metadata.user_id !== user || original.livemode !== event.livemode) throw new Error("Unable to match application fee reversal");
    const r = await db().rpc("server_reverse_fee_session", { p_secret: SECRET, p_user: user, p_live: event.livemode, p_session: original.id });
    if (r.error) throw new Error("Couldn't record the refunded partner fee");
    return true;
  }
  return false;
}

/** The user an application-fee charge belongs to, from the charge or its PaymentIntent metadata. */
async function feeOwner(charge: Stripe.Charge): Promise<string | null> {
  if (charge.metadata?.kind === "partner_fee" && charge.metadata.user_id) return charge.metadata.user_id;
  const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  if (!pi) return null;
  const intent = await stripe().paymentIntents.retrieve(pi);
  return intent.metadata?.kind === "partner_fee" && intent.metadata.user_id ? intent.metadata.user_id : null;
}

import type Stripe from "stripe";
import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { billingConfiguration, db, json, origin, SECRET, stripe, userFrom } from "@/lib/server";

export class ConnectError extends Error {
  constructor(message: string, public readonly status = 503) { super(message); }
}

interface Configuration {
  configured: boolean;
  livemode: boolean | null;
  error: string | null;
  publishableKey: string | null;
}
interface Mapping { account: string | null; enabled?: boolean; legacy?: boolean }

/** New accounts only. Stripe locks responsibilities at creation. */
export const ACCOUNT_CONFIG = {
  dashboard: "none" as const,
  responsibilities: { fees_collector: "application" as const, losses_collector: "application" as const },
};
interface Database {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
}
interface Dependencies {
  configuration: () => Configuration;
  database: () => Database;
  client: () => Stripe;
  user: (req: Request) => Promise<{ id: string; email?: string } | null>;
  secret: () => string;
  origin: (req: Request) => string;
  /** Error monitoring for problems a person can't fix by retrying. */
  report?: (error: Error, extra: Record<string, unknown>) => void;
}
interface Context { user: { id: string; email?: string }; config: Configuration & { livemode: boolean }; database: Database; client: Stripe }
export interface ChargeReadiness {
  accountId: string;
  livemode: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsDue: boolean;
  status: "restricted" | "pending" | "ready";
  /** Stripe bills its processing fees to fittte (fees_collector: application) rather than to the partner. */
  platformPaysFees: boolean;
}
interface Snapshot extends ChargeReadiness { excludedFields: string[]; closed: boolean; platformManaged: boolean; account: Stripe.Account }

const SERVICE_DESCRIPTION = "In-person fitness companionship and workout accountability booked through Fittte";
const missingResource = (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "resource_missing");
const sumUsd = (items: { amount: number; currency: string }[]) => items.filter((item) => item.currency === "usd").reduce((sum, item) => sum + item.amount, 0);
const availableBank = (account: Stripe.Account) => account.external_accounts?.data.find((item): item is Stripe.BankAccount =>
  item.object === "bank_account" && item.currency === "usd" && item.status !== "errored" && item.status !== "verification_failed");

function recentVerification(req: Request, userId: string) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return false;
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    const now = Math.floor(Date.now() / 1000);
    return claims.sub === userId && Array.isArray(claims.amr) &&
      claims.amr.some(({ method, timestamp }: { method: string; timestamp: number }) =>
        ["otp", "totp", "mfa/totp"].includes(method) && Number.isInteger(timestamp) && timestamp <= now + 30 && timestamp >= now - 900);
  } catch { return false; }
}

/** Injectable service keeps authentication, ownership, and Stripe account scoping in one place. */
export function createConnectService(deps: Dependencies) {
  const configured = () => {
    const config = deps.configuration();
    if (!config.configured || config.livemode === null || !deps.secret()) throw new ConnectError("Payouts are not configured yet. Please try again later.");
    return { ...config, livemode: config.livemode };
  };
  const context = async (req: Request): Promise<Context> => {
    const user = await deps.user(req);
    if (!user) throw new ConnectError("Sign in first", 401);
    const config = configured();
    const database = deps.database();
    // Approved partners (is_student is the legacy name) and people with a partner application in progress
    // can set up payouts; connecting payouts is a step of the application.
    const { data: partner, error } = await database.rpc("is_student", { uid: user.id });
    if (error) throw new ConnectError("We couldn't check your partner status. Try again.");
    if (!partner) {
      const { data: app, error: appError } = await database.rpc("server_partner_application", { p_secret: deps.secret(), p_user: user.id });
      if (appError) throw new ConnectError("We couldn't check your partner application. Try again.");
      if (!(app as { started_at?: string | null } | null)?.started_at) throw new ConnectError("Start your partner application first", 403);
    }
    return { user, config, database, client: deps.client() };
  };
  const snapshot = async (accountId: string, client: Stripe, expectedMode: boolean): Promise<Snapshot> => {
    // Readiness comes only from Accounts v2: the merchant card_payments capability must be active.
    const accountV2 = await client.v2.core.accounts.retrieve(accountId, { include: ["defaults", "configuration.merchant", "requirements"] });
    if (accountV2.livemode !== expectedMode) throw new ConnectError("This payout account belongs to a different payment environment.", 409);
    // Read bank and payout details from v1.
    const account = await client.accounts.retrieve(accountId);
    if (account.deleted) throw new ConnectError("This payout account is no longer available.", 409);
    const livemode = accountV2.livemode;
    const cardStatus = accountV2.configuration?.merchant?.capabilities?.card_payments?.status;
    const chargesEnabled = !accountV2.closed && cardStatus === "active";
    const deadline = accountV2.requirements?.summary?.minimum_deadline?.status;
    const entries = accountV2.requirements?.entries ?? [];
    const due = entries.filter(entry => ["currently_due", "past_due"].includes(entry.minimum_deadline?.status ?? ""));
    // Legacy accounts also requested customer tax. Ignore only the unrelated shipping field.
    const requirementsDue = due.length ? due.some(entry => {
      const impacts = entry.impact?.restricts_capabilities;
      return entry.description !== "configuration.customer.shipping.address.country" ||
        !impacts?.length || impacts.some(item => item.configuration !== "customer" || item.capability !== "automatic_indirect_tax");
    }) : deadline === "currently_due" || deadline === "past_due";
    // Hide only verified prefilled values. If Stripe asks for a correction, let the partner edit it.
    const excludedFields: string[] = [];
    const profile = accountV2.defaults?.profile;
    const prefilled = (field: string, matches: boolean) => {
      if (!matches || entries.some(entry => !entry.description || entry.description === field || field.startsWith(entry.description + "."))) return;
      excludedFields.push(field);
    };
    if (account.business_type === "individual") {
      prefilled("identity.entity_type", true);
      prefilled("configuration.merchant.mcc", accountV2.configuration?.merchant?.mcc === "7999");
      prefilled("defaults.profile.product_description", profile?.product_description === SERVICE_DESCRIPTION);
      prefilled("defaults.profile.business_url", /^https:\/\/(?:www\.)?fittte\.com\/@[a-z0-9_-]+$/i.test(profile?.business_url ?? ""));
    }
    const payoutsEnabled = !accountV2.closed && account.payouts_enabled && Boolean(availableBank(account));
    const restricted = cardStatus === "restricted" || Boolean(accountV2.closed);
    return {
      excludedFields, closed: Boolean(accountV2.closed),
      platformManaged: accountV2.defaults?.responsibilities?.requirements_collector === "application",
      accountId, account, livemode, chargesEnabled, payoutsEnabled, requirementsDue,
      platformPaysFees: accountV2.defaults?.responsibilities?.fees_collector === "application",
      status: restricted ? "restricted" : chargesEnabled && payoutsEnabled && !requirementsDue ? "ready" : "pending",
    };
  };
  const mapping = async (ctx: Context): Promise<Mapping | null> => {
    const { data, error } = await ctx.database.rpc("server_payout_account", {
      p_secret: deps.secret(), p_user: ctx.user.id, p_livemode: ctx.config.livemode,
    });
    if (error) throw new ConnectError("We couldn't load your payout account. Try again.");
    return data as Mapping | null;
  };
  const ownedAccount = async (ctx: Context): Promise<Snapshot | null> => {
    const row = await mapping(ctx);
    if (!row?.account) return null;
    try {
      const result = await snapshot(row.account, ctx.client, ctx.config.livemode);
      // Refresh cached readiness after returning from onboarding, even before its webhook.
      await persist(ctx, result.accountId, result.chargesEnabled);
      if (result.closed) throw new ConnectError("This payout account is closed. Contact Fittte support.", 410);
      return result;
    } catch (error) {
      // Only the unscoped legacy mapping may legitimately belong to another mode.
      if (row.legacy && (missingResource(error) || (error instanceof ConnectError && error.status === 409))) return null;
      throw error;
    }
  };
  const persist = async (ctx: Context, accountId: string, enabled: boolean) => {
    const { error } = await ctx.database.rpc("server_set_payout_account", {
      p_secret: deps.secret(), p_user: ctx.user.id, p_account: accountId, p_enabled: enabled, p_livemode: ctx.config.livemode,
    });
    if (error) {
      // The Stripe account exists but isn't linked to the member yet. Stripe only reuses it for retries within 24 hours,
      // so report it with the IDs needed to link it by hand.
      deps.report?.(new Error("Payout account created but not saved"), { account: accountId, user: ctx.user.id, livemode: ctx.config.livemode, reason: (error as { message?: string }).message });
      throw new ConnectError("We couldn't save your payout account. Try again to continue setup.");
    }
  };
  const requireAccount = async (ctx: Context) => {
    const account = await ownedAccount(ctx);
    if (!account) throw new ConnectError("Set up your payout account first.", 409);
    return account;
  };

  return {
    async getChargeReadiness(accountId: string): Promise<ChargeReadiness> {
      const config = configured();
      const result = await snapshot(accountId, deps.client(), config.livemode);
      return { accountId: result.accountId, livemode: result.livemode, chargesEnabled: result.chargesEnabled, payoutsEnabled: result.payoutsEnabled, requirementsDue: result.requirementsDue, status: result.status, platformPaysFees: result.platformPaysFees };
    },
    /** Refresh only an existing immutable mapping; webhook metadata never establishes ownership. */
    async syncKnownPayoutAccount(accountId: string): Promise<void> {
      const config = configured();
      const database = deps.database();
      const { data: owner, error: lookupError } = await database.rpc("server_payout_owner", {
        p_secret: deps.secret(), p_account: accountId, p_livemode: config.livemode,
      });
      if (lookupError) throw new ConnectError("We couldn't load the payout account owner. Try again.");
      if (!owner) return;
      const readiness = await snapshot(accountId, deps.client(), config.livemode);
      const { error } = await database.rpc("server_update_account_status", {
        p_secret: deps.secret(), p_account: accountId, p_livemode: config.livemode, p_enabled: readiness.chargesEnabled,
      });
      if (error) throw new ConnectError("We couldn't update payout account readiness. Try again.");
    },
    /** Payout step of the partner application: connected, and Stripe has everything it currently needs. */
    async applicationPayoutStatus(req: Request): Promise<{ connected: boolean; complete: boolean; platformManaged: boolean; chargesEnabled: boolean }> {
      const ctx = await context(req);
      const account = await ownedAccount(ctx);
      if (!account) return { connected: false, platformManaged: true, complete: false, chargesEnabled: false };
      return { connected: true, platformManaged: account.platformManaged, complete: Boolean(availableBank(account.account)) && !account.requirementsDue && account.status !== "restricted", chargesEnabled: account.chargesEnabled };
    },
    /** Create the partner's connected account if needed. Onboarding itself happens in the embedded component. */
    async onboarding(req: Request) {
      const ctx = await context(req);
      if (new URL(req.url).searchParams.get("view") === "deposit" && !recentVerification(req, ctx.user.id)) {
        throw new ConnectError("Confirm your email to continue.", 428);
      }
      const existing = await ownedAccount(ctx);
      if (existing) {
        return { connected: true, enabled: existing.chargesEnabled };
      }
      const account = await ctx.client.v2.core.accounts.create({
        contact_email: ctx.user.email,
        dashboard: ACCOUNT_CONFIG.dashboard,
        identity: { country: "US", entity_type: "individual" },
        configuration: {
          merchant: { mcc: "7999", capabilities: { card_payments: { requested: true } } },
          customer: {},
        },
        defaults: {
          currency: "usd",
          locales: ["en-US"],
          responsibilities: ACCOUNT_CONFIG.responsibilities,
          profile: { product_description: SERVICE_DESCRIPTION, business_url: new URL(`/@${encodeURIComponent(ctx.user.id)}`, deps.origin(req)).href },
        },
        metadata: { fittte_user: ctx.user.id },
      }, { idempotencyKey: `fittte-connect-v2-none-${ctx.config.livemode ? "live" : "sandbox"}-${ctx.user.id}` }).catch((error: unknown) => {
        const e = error as {type?:string; requestId?:string; code?:string; message?:string; raw?:{code?:string;type?:string;param?:string}};
        if (e.type !== "StripeInvalidRequestError") throw error;
        const safe = (s?:string) => s && /^[a-zA-Z0-9_.[\]-]{1,100}$/.test(s) ? s : undefined;
        const ref = safe(e.requestId);
        const reason = (e.message ?? "").match(/liability|responsibilit(?:y|ies)|acknowledge|identity verification|business_url|product_description|mcc|profile|dashboard|losses_collector|fees_collector|merchant|restricted|not enabled|not supported/gi);
        console.error("Payout account creation rejected", {ref, code:safe(e.code ?? e.raw?.code), type:safe(e.raw?.type), param:safe(e.raw?.param), reason});
        throw new ConnectError("We couldn’t create your payout account. Contact Fittte support" + (ref ? " with reference " + ref : "") + ".",502);
      });
      if (account.livemode !== ctx.config.livemode) throw new ConnectError("Stripe returned an account from a different payment environment.", 409);
      // Ownership is saved before the client can open onboarding for it.
      await persist(ctx, account.id, false);
      return { connected: true, enabled: false };
    },
    async refresh(req: Request) {
      const ctx = await context(req);
      const account = await ownedAccount(ctx);
      if (!account) return { enabled: false, payoutsEnabled: false, connected: false, requirementsDue: false, status: "not_connected", livemode: ctx.config.livemode };
      return { enabled: account.chargesEnabled, payoutsEnabled: account.payoutsEnabled, connected: true, requirementsDue: account.requirementsDue, status: account.status, livemode: account.livemode };
    },
    async summary(req: Request) {
      const ctx = await context(req);
      const account = await ownedAccount(ctx);
      if (!account) return {
        configured: true, connected: false, platformManaged: true, livemode: ctx.config.livemode, chargesEnabled: false, payoutsEnabled: false,
        requirementsDue: false, status: "not_connected", currency: "usd", balance: { availableCents: 0, pendingCents: 0 }, payoutSchedule: { interval: "daily" }, payouts: [],
      };
      const scope = { stripeAccount: account.accountId };
      const [balance, payouts, settings] = await Promise.all([
        ctx.client.balance.retrieve({}, scope),
        ctx.client.payouts.list({ limit: 20 }, scope),
        ctx.client.balanceSettings.retrieve({}, scope),
      ]);
      if (balance.livemode !== ctx.config.livemode) throw new ConnectError("This balance belongs to a different payment environment.", 409);
      const bank = availableBank(account.account);
      return {
        configured: true, connected: true, platformManaged: account.platformManaged, livemode: account.livemode, chargesEnabled: account.chargesEnabled,
        payoutsEnabled: account.payoutsEnabled, requirementsDue: account.requirementsDue, status: account.status, currency: "usd",
        balance: { availableCents: sumUsd(balance.available), pendingCents: sumUsd(balance.pending) },
        payoutSchedule: { interval: settings.payments.payouts?.schedule?.interval ?? "daily" },
        payouts: payouts.data.filter((payout) => payout.currency === "usd" && payout.livemode === ctx.config.livemode).map((payout) => ({
          id: payout.id, amountCents: payout.amount, currency: payout.currency, status: payout.status, arrivalDate: payout.arrival_date, createdAt: payout.created,
        })),
        ...(bank ? { bank: { bankName: bank.bank_name ?? "Bank account", last4: bank.last4 } } : {}),
      };
    },
    async directDeposit(req: Request) {
      const ctx = await context(req);
      const snapshot = await requireAccount(ctx);
      const a = snapshot.account;
      const eligible = snapshot.platformManaged && a.country === "US" && a.business_type === "individual" &&
        !a.details_submitted && a.external_accounts?.data.length === 0 && !a.tos_acceptance?.date;
      if (!eligible) {
        if (req.method === "GET") return { custom: false };
        throw new ConnectError("Your payout details changed. Reopen setup to continue.", 409);
      }
      if (!recentVerification(req, ctx.user.id)) throw new ConnectError("Confirm your email to continue.", 428);
      if (!ctx.config.publishableKey || !ctx.user.email) throw new ConnectError("Sign in again to continue.", 401);
      const due = [...(a.requirements?.currently_due ?? []), ...(a.requirements?.past_due ?? [])];
      const support = due.includes("business_profile.support_phone");
      const ssn = due.includes("individual.ssn_last_4") || due.includes("individual.id_number");
      if (req.method === "GET") return { custom: true, key: ctx.config.publishableKey, email: ctx.user.email, support, ssn };
      const body = await req.json().catch(() => null);
      if (!body || body.accepted !== true || typeof body.identity !== "string" || !/^ct_[a-zA-Z0-9]{8,100}$/.test(body.identity)
        || typeof body.bank !== "string" || !/^btok_[a-zA-Z0-9]{8,100}$/.test(body.bank)
        || Object.keys(body).some(k => !["identity","bank","accepted","support"].includes(k))
        || (support && (typeof body.support !== "string" || !/^\+1\d{10}$/.test(body.support)))) {
        throw new ConnectError("Check your information and confirm the agreement.", 400);
      }
      // The v1 token endpoint maps updates onto the existing v2 account. Never accept an account ID from the browser.
      try {
        await ctx.client.accounts.update(snapshot.accountId, {
          account_token: body.identity, external_account: body.bank,
          ...(support ? { business_profile: { support_phone: body.support } } : {}),
        }, { idempotencyKey: "deposit-" + snapshot.accountId + "-" + body.bank });
      } catch (err) {
        const error = err as { type?: string; param?: string };
        if (error.type === "StripeInvalidRequestError" || error.type === "StripeCardError") {
          throw new ConnectError(error.param?.includes("external_account") ? "Check your bank details or continue with secure verification." : "We couldn't verify these details. Check them or continue with secure verification.", 422);
        }
        throw new ConnectError("We couldn't confirm your submission. Reopen setup to check its status.", 503);
      }
      const updated = await requireAccount(ctx);
      return { complete: Boolean(availableBank(updated.account)) && !updated.requirementsDue && updated.status !== "restricted" };
    },
    async accountSession(req: Request) {
      const ctx = await context(req);
      if (!ctx.config.publishableKey) throw new ConnectError("Payout tools are not configured yet.");
      const account = await requireAccount(ctx);
      const destination = new URL(req.url).searchParams.get("destination");
      // userFrom has already authenticated this exact bearer token with Supabase.
      if (account.platformManaged && !recentVerification(req, ctx.user.id)) {
        throw new ConnectError("Confirm your email to open payout tools.", 428);
      }
      const form = account.platformManaged
        ? { enabled: true, features: { external_account_collection: true, disable_stripe_user_authentication: true } }
        : { enabled: true };
      const payoutForm = { enabled: true, features: { ...("features" in form ? form.features : {}), standard_payouts: true, edit_payout_schedule: true } };
      const paymentForm = { enabled: true, features: { refund_management: true, dispute_management: true, capture_payments: false } };
      const direct = destination && ["notification_banner","account_management","payouts","payments","balances","documents"].includes(destination)
        ? { [destination]: destination === "payouts" ? payoutForm : destination === "payments" ? paymentForm : destination === "documents" ? { enabled: true } : form } : null;
      const setup = new URL(req.url).searchParams.get("view") === "onboarding" || account.requirementsDue || !account.chargesEnabled || !availableBank(account.account);
      const session = await ctx.client.accountSessions.create({
        account: account.accountId,
        components: direct ?? (setup ? { account_onboarding: form } : {
          account_onboarding: form,
          notification_banner: form,
          account_management: form,
          payments: paymentForm,
          payouts: payoutForm,
        }),
      }, { idempotencyKey: `fittte-account-session-${randomUUID()}` }).catch((error: unknown) => {
        const e = error as { type?: string; requestId?: string; param?: string; message?: string };
        if (e?.type !== "StripeInvalidRequestError") throw error;
        const ref = /^req_[A-Za-z0-9]+$/.test(e.requestId ?? "") ? e.requestId : undefined;
        const param = /^components[\w.[\]]+$/.test(e.param ?? "") ? e.param : undefined;
        // Record only recognized configuration terms, never raw Stripe messages or session secrets.
        const terms = e.message?.match(/external_account_collection|account_onboarding|account_management|notification_banner|platform profile|platform controls|connect settings|dashboard|authentication|permissions|branding|responsibilities|not enabled|not supported|not allowed|must enable|restricted|live mode|test mode|risk management|losses|requirements|contact support/gi);
        console.error("Stripe account session rejected", { ref, param, terms });
        throw new ConnectError("Stripe couldn't open the payout form. Contact Fittte support" + (ref ? " with reference " + ref : "") + ".", 502);
      });
      return { clientSecret: session.client_secret, publishableKey: ctx.config.publishableKey, onboarding: !direct && setup, excludedFields: !direct && setup ? account.excludedFields : [] };
    },
  };
}

const service = createConnectService({
  configuration: billingConfiguration,
  database: () => ({ rpc: (name, args) => db().rpc(name, args) }),
  client: stripe, user: userFrom, secret: () => SECRET, origin,
  report: (error, extra) => Sentry.captureException(error, { tags: { area: "stripe-connect" }, extra }),
});
export const getChargeReadiness = service.getChargeReadiness;
export const syncKnownPayoutAccount = service.syncKnownPayoutAccount;
export const connectService = service;

/** Deliberately omit Stripe/SQL exception details, which may contain sensitive account information. */
export function connectErrorResponse(error: unknown) {
  const known = error instanceof ConnectError;
  if (!known) {
    const e = error as { code?: string; requestId?: string; type?: string };
    const safe = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_]{1,80}$/.test(value) ? value : undefined;
    console.error("Stripe Connect request failed", { code: safe(e?.code), type: safe(e?.type), requestId: safe(e?.requestId) });
  }
  const response = json({ error: known ? error.message : "We couldn't load your payout account. Try again." }, known ? error.status : 503);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
export function connectResponse(body: unknown) {
  const response = json(body);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

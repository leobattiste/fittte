import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AppStoreServerAPIClient, AutoRenewStatus, Environment, InAppOwnershipType, OfferDiscountType, SignedDataVerifier,
  Status, Type, VerificationException, VerificationStatus, type JWSRenewalInfoDecodedPayload, type JWSTransactionDecodedPayload,
} from "@apple/app-store-server-library";
import { clearCheckoutBeforeApple } from "@/lib/barber-plan";
import { APP_STORE_PRODUCTS } from "@/lib/plans";
import { db, json, SECRET, userFrom } from "@/lib/server";

const bundle = "app.fittteonios.dqqdcm";
const appAppleId = 6851305653;
const liveEnvironments = [Environment.PRODUCTION, Environment.SANDBOX] as const;
type AppStore = typeof liveEnvironments[number];
const appStore = (value: string): value is AppStore => value === Environment.PRODUCTION || value === Environment.SANDBOX;
const purchasePeriod = (id?: string) => id === APP_STORE_PRODUCTS.month ? "month" : id === APP_STORE_PRODUCTS.year ? "year" : null;
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const transactionId = /^\d{1,32}$/;
const temporary = "We couldn't verify your Apple membership. Try again shortly.";
const wrongAccount = "This purchase doesn't belong to your Haircutte account.";
const holdMessage = "Finish or cancel the membership checkout you already started.";
const unavailable = "App Store memberships are currently unavailable.";

export class ApplePlanError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
const invalid = () => new ApplePlanError("We couldn't confirm this Apple purchase.", 400);
const retry = () => new ApplePlanError(temporary, 503);
const credentials = () => ({
  key: process.env.APP_STORE_IAP_KEY?.trim().replace(/\\n/g, "\n"),
  keyId: process.env.APP_STORE_IAP_KEY_ID?.trim(),
  issuer: process.env.APP_STORE_IAP_ISSUER_ID?.trim(),
});
function allowed(environment: AppStore, user: string) {
  return environment === Environment.PRODUCTION ||
    (process.env.APP_STORE_SANDBOX_USER_IDS ?? "").split(",").some((id) => id.trim().toLowerCase() === user.toLowerCase());
}
function requireStore() {
  const { key, keyId, issuer } = credentials();
  if (!key || !keyId || !issuer) throw new ApplePlanError(unavailable, 503);
  return { key, keyId, issuer };
}

const verifiers = new Map<AppStore, SignedDataVerifier>();
function verifier(environment: AppStore) {
  let instance = verifiers.get(environment);
  if (!instance) {
    // Apple PKI trust anchors distributed at https://www.apple.com/certificateauthority/.
    const roots = [
      readFileSync(join(process.cwd(), "lib/apple-certificates/AppleRootCA-G2.cer")),
      readFileSync(join(process.cwd(), "lib/apple-certificates/AppleRootCA-G3.cer")),
    ];
    instance = new SignedDataVerifier(roots, true, environment, bundle, appAppleId);
    verifiers.set(environment, instance);
  }
  return instance;
}
function verifierError(error: unknown) {
  if (!(error instanceof VerificationException) || error.status === VerificationStatus.RETRYABLE_VERIFICATION_FAILURE) return retry();
  return invalid();
}
async function verifyForStore<T>(decode: (v: SignedDataVerifier) => Promise<T>) {
  let liveFailure: unknown;
  try { return { environment: Environment.PRODUCTION as AppStore, value: await decode(verifier(Environment.PRODUCTION)) }; }
  catch (e) { liveFailure = e; }
  // Continue only for an Apple-signed payload for another environment or a sandbox notification without a public app ID.
  if (!(liveFailure instanceof VerificationException) ||
      ![VerificationStatus.INVALID_ENVIRONMENT, VerificationStatus.INVALID_APP_IDENTIFIER].includes(liveFailure.status)) {
    throw verifierError(liveFailure);
  }
  try { return { environment: Environment.SANDBOX as AppStore, value: await decode(verifier(Environment.SANDBOX)) }; }
  catch (e) { throw verifierError(e); }
}

const iso = (ms?: number) => typeof ms === "number" && ms >= 1e12 && ms < 1e14 ? new Date(ms).toISOString() : null;
const appleState = (n: unknown): n is Status => n === Status.ACTIVE || n === Status.EXPIRED ||
  n === Status.BILLING_RETRY || n === Status.BILLING_GRACE_PERIOD || n === Status.REVOKED;
const ownerOf = (tx: JWSTransactionDecodedPayload) => tx.appAccountToken?.toLowerCase() ?? "";

export function appleMembershipRecord(tx: JWSTransactionDecodedPayload, renewal: JWSRenewalInfoDecodedPayload | null,
  status: unknown, environment: AppStore, user: string, original: string) {
  const every = purchasePeriod(tx.productId), expires = iso(tx.expiresDate),
    signed = iso(Math.max(tx.signedDate ?? 0, renewal?.signedDate ?? 0));
  if (!every || !expires || !signed || !appleState(status) || tx.type !== Type.AUTO_RENEWABLE_SUBSCRIPTION ||
      tx.inAppOwnershipType !== InAppOwnershipType.PURCHASED || tx.environment !== environment ||
      tx.originalTransactionId !== original || ownerOf(tx) !== user.toLowerCase() ||
      (renewal && renewal.originalTransactionId !== original)) throw invalid();

  const isRevoked = status === Status.REVOKED || tx.revocationDate != null;
  const freeTrial = tx.offerDiscountType === OfferDiscountType.FREE_TRIAL;
  const autoRenews = renewal?.autoRenewStatus === AutoRenewStatus.ON;
  const renewsAtSamePeriod = autoRenews && renewal?.autoRenewProductId === tx.productId && renewal.renewalPrice != null;
  const price = renewsAtSamePeriod ? renewal.renewalPrice : freeTrial ? undefined : tx.price;
  const currency = renewsAtSamePeriod ? renewal.currency : tx.currency;
  return {
    p_user: user, p_environment: environment, p_original: original,
    p_every: every, p_state: isRevoked ? Status.REVOKED : status, p_expires: expires,
    p_access_until: isRevoked ? iso(tx.revocationDate) ?? expires :
      status === Status.BILLING_GRACE_PERIOD ? iso(renewal?.gracePeriodExpiresDate) ?? expires : expires,
    p_auto_renews: autoRenews && !isRevoked, p_free_trial: freeTrial && !isRevoked,
    p_price_milli: Number.isInteger(price) && price != null && price >= 0 && price <= 2_147_483_647 ? price : null,
    p_currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null, p_signed: signed,
  };
}

async function rpc<T>(name: string, params: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(name, { p_secret: SECRET, ...params });
  if (error) throw retry();
  return data as T;
}
async function synchronize(environment: AppStore, user: string, original: string) {
  const { key, keyId, issuer } = requireStore();
  const api = new AppStoreServerAPIClient(key, keyId, issuer, bundle, environment);
  const response = await api.getAllSubscriptionStatuses(original);
  if (response.environment !== environment || response.bundleId !== bundle ||
    (response.appAppleId != null && response.appAppleId !== appAppleId)) throw retry();
  const row = response.data?.flatMap((group) => group.lastTransactions ?? []).find((item) => item.originalTransactionId === original);
  if (!row?.signedTransactionInfo) throw retry();

  const v = verifier(environment);
  const [tx, renewal] = await Promise.all([
    v.verifyAndDecodeTransaction(row.signedTransactionInfo),
    row.signedRenewalInfo ? v.verifyAndDecodeRenewalInfo(row.signedRenewalInfo) : null,
  ]);
  if (ownerOf(tx) !== user.toLowerCase()) throw new ApplePlanError(wrongAccount, 409);
  const record = appleMembershipRecord(tx, renewal, row.status, environment, user, original);
  return rpc<{ kept: boolean }>("server_apple_barber_plan_set", record);
}

const signedString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 32 && value.length <= 64_000 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value);

async function confirm(user: string, payload: unknown) {
  if (!signedString(payload)) throw invalid();
  const { environment, value: tx } = await verifyForStore((v) => v.verifyAndDecodeTransaction(payload));
  if (ownerOf(tx) !== user.toLowerCase()) throw new ApplePlanError(wrongAccount, 409);
  if (!allowed(environment, user)) throw new ApplePlanError(unavailable, 403);
  if (!purchasePeriod(tx.productId) || !tx.transactionId || !tx.originalTransactionId ||
      !transactionId.test(tx.transactionId) || !transactionId.test(tx.originalTransactionId)) throw invalid();
  const saved = await synchronize(environment, user, tx.originalTransactionId);
  if (!saved.kept) throw new ApplePlanError("Start your barber application first.", 409);
  return json({ id: tx.transactionId });
}

export async function applePlanAction(req: Request) {
  const user = await userFrom(req);
  if (!user) return json({ error: "Sign in to continue." }, 401);
  const body = (await req.json().catch(() => null)) as { action?: unknown; token?: unknown; signedTransaction?: unknown; environment?: unknown } | null;
  if (body?.action === "availability") {
    const { key, keyId, issuer } = credentials();
    const eligible = body.environment !== Environment.SANDBOX || allowed(Environment.SANDBOX, user.id);
    return json({ enabled: Boolean(key && keyId && issuer && SECRET && eligible) });
  }
  requireStore();
  if (body?.action === "confirm") return confirm(user.id, body.signedTransaction);
  if (body?.action === "release" || body?.action === "pending") {
    if (typeof body.token !== "string" || !uuid.test(body.token)) throw invalid();
    await rpc("server_barber_plan_checkout", { p_user: user.id, p_provider: "apple", p_action: body.action, p_token: body.token });
    return json({ ok: true });
  }
  if (body?.action !== "start") throw invalid();
  if (!await clearCheckoutBeforeApple(user.id)) throw new ApplePlanError(holdMessage, 409);
  const gate = await rpc<{ outcome: string; token?: string }>("server_barber_plan_checkout", { p_user: user.id, p_provider: "apple", p_action: "start" });
  if (gate.outcome === "active") return json({ done: true });
  if (gate.outcome === "draft") throw new ApplePlanError("Finish every step first. Then you can publish.", 409);
  if (gate.outcome !== "ok" || !gate.token) throw new ApplePlanError(gate.outcome === "busy" ? holdMessage : unavailable, 409);
  return json({ token: gate.token });
}

export async function applePlanNotification(req: Request) {
  const body = (await req.json().catch(() => null)) as { signedPayload?: unknown } | null;
  const payload = body?.signedPayload;
  if (!signedString(payload)) throw invalid();
  const { environment, value } = await verifyForStore((v) => v.verifyAndDecodeNotification(payload));
  const signedTransaction = value.data?.signedTransactionInfo;
  if (!signedTransaction) return new Response(null, { status: 204 }); // Includes Apple's TEST notification.
  const tx = await verifier(environment).verifyAndDecodeTransaction(signedTransaction).catch((e) => { throw verifierError(e); });
  const user = ownerOf(tx), original = tx.originalTransactionId ?? "";
  if (uuid.test(user) && transactionId.test(original) && purchasePeriod(tx.productId) && allowed(environment, user)) {
    await synchronize(environment, user, original);
  }
  return new Response(null, { status: 204 });
}

export async function applePlanDaily() {
  const { key, keyId, issuer } = credentials();
  if (!key || !keyId || !issuer) return { applePlans: 0, applePlansFailed: 0 };
  const due = await rpc<{ environment: string; user_id: string; original_id: string }[]>("server_apple_barber_plans_due", {});
  let failed = 0;
  for (let i = 0; i < due.length; i += 5) {
    const results = await Promise.allSettled(due.slice(i, i + 5).map(async (p) => {
      if (appStore(p.environment) && allowed(p.environment, p.user_id)) await synchronize(p.environment, p.user_id, p.original_id);
    }));
    failed += results.filter((r) => r.status === "rejected").length;
  }
  return { applePlans: due.length, applePlansFailed: failed };
}

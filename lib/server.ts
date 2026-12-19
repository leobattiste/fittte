import "server-only";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { createHash, randomBytes } from "node:crypto";

/*
 * Server helpers for API routes. The Supabase client uses the server-only secret key
 * (SUPABASE_SERVICE_ROLE_KEY) when set, so privileged database functions can be closed
 * to the public roles; it falls back to the public key until that variable exists.
 * Privileged functions additionally require SERVER_SECRET.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const SECRET = process.env.SERVER_SECRET ?? "";

export function db() {
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The signed-in user behind the request's Bearer token, or null. */
export async function userFrom(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

/**
 * Stripe keys are picked by mode, so a stray test key can never be used live (or the reverse):
 * live mode takes the first sk_live_/rk_live_ key, sandbox the first test key.
 */
const pickKey = (values: (string | undefined)[], live: boolean, prefixes: string[]) =>
  values.find((v) => v && prefixes.some((p) => v.startsWith(`${p}_${live ? "live" : "test"}_`))) ?? "";
const wantLive = () => process.env.STRIPE_MODE === "live";
const stripeSecretKey = () => pickKey([process.env.STRIPE_SECRET_KEY, process.env.FULL_ACCESS_KEY, process.env.FITTTE_STRIPE_SECRET_KEY, process.env.STRIPE_SANDBOX_SECRET], wantLive(), ["sk", "rk"])
  || process.env.STRIPE_SECRET_KEY || process.env.FITTTE_STRIPE_SECRET_KEY || "";
const publishableCandidates = () => [process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, process.env.STRIPE_PUBLISHABLE_KEY, process.env.NEXT_PUBLIC_FITTTE_STRIPE_PUBLISHABLE_KEY,
  process.env.FITTTE_STRIPE_PUBLISHABLE_KEY, process.env.STRIPE_SANDBOX_PUBLISHABLE_KEY];
/** The matching publishable key; if only mismatched ones exist, return one so the mode check fails closed. */
const stripePublishableKey = () => pickKey(publishableCandidates(), wantLive(), ["pk"]) || publishableCandidates().find(Boolean) || null;

export function billingConfiguration() {
  const key = stripeSecretKey();
  const mode = process.env.STRIPE_MODE;
  const publishableKey = stripePublishableKey();
  const livemode = mode === "live" ? true : mode === "sandbox" ? false : null;
  const keyMode = /^(sk|rk)_live_/.test(key) ? true : /^(sk|rk|rkcs)_test_/.test(key) ? false : null;
  let error: string | null = null;
  if (livemode === null) error = "Stripe mode must be explicitly configured.";
  else if (keyMode === null) error = "A Stripe server key is required.";
  else if (keyMode !== livemode) error = "Stripe key and mode do not match.";
  else if (!SECRET) error = "Payment recording is not configured.";
  else if (publishableKey && !publishableKey.startsWith(livemode ? "pk_live_" : "pk_test_")) error = "Stripe publishable key and mode do not match.";
  return { configured: error === null, livemode, error, publishableKey };
}

/** Server-side Stripe use (e.g. registering webhooks) needs only a secret key that matches the mode. */
export function serverKeyMode(): { ok: boolean; livemode: boolean | null; error: string | null } {
  const mode = process.env.STRIPE_MODE;
  const livemode = mode === "live" ? true : mode === "sandbox" ? false : null;
  const key = stripeSecretKey();
  const keyLive = /^(sk|rk)_live_/.test(key) ? true : /^(sk|rk|rkcs)_test_/.test(key) ? false : null;
  if (livemode === null) return { ok: false, livemode, error: "Stripe mode must be explicitly configured." };
  if (keyLive !== livemode) return { ok: false, livemode, error: "Stripe key and mode do not match." };
  if (!SECRET) return { ok: false, livemode, error: "Payment recording is not configured." };
  return { ok: true, livemode, error: null };
}

export function paymentMode(): { livemode: boolean; mode: "sandbox" | "live" } {
  // Server-side mode needs only a matching secret key; browser flows also check billingConfiguration().
  const keys = serverKeyMode();
  if (!keys.ok || keys.livemode === null) throw new Error(keys.error ?? "Stripe is not configured.");
  return { livemode: keys.livemode, mode: keys.livemode ? "live" : "sandbox" };
}

export const stripeConfigured = billingConfiguration().configured;
const integrationSuffix = Array.from(randomBytes(8), (n) => String.fromCharCode(97 + n % 26)).join("");
const integrationIdentifier = process.env.STRIPE_INTEGRATION_IDENTIFIER ?? `fittte-checkout-${integrationSuffix}`;
export function stripeIntegrationIdentifier(requestId?: string) {
  // A retry on another server instance must produce identical Stripe parameters.
  if (requestId && !process.env.STRIPE_INTEGRATION_IDENTIFIER) {
    const suffix = Array.from(createHash("sha256").update(requestId).digest().subarray(0, 8), (n) => String.fromCharCode(97 + n % 26)).join("");
    return `fittte-checkout-${suffix}`;
  }
  return integrationIdentifier;
}
let client: Stripe | null = null;
export function stripe() {
  paymentMode();
  if (!client) client = new Stripe(stripeSecretKey(), { apiVersion: "2026-11-18.endive", maxNetworkRetries: 2 });
  return client;
}

export function origin(req: Request) {
  // Preview deployments use their stable branch URL so Stripe return URLs come back to the same preview.
  const preview = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined;
  const configured = process.env.NEXT_PUBLIC_SITE_URL || preview;
  const site = new URL(configured ?? req.url);
  if (!configured && process.env.NODE_ENV === "production") throw new Error("Site URL is not configured.");
  if (site.protocol !== "https:" && !(site.protocol === "http:" && ["localhost", "127.0.0.1"].includes(site.hostname))) throw new Error("Site URL must use HTTPS.");
  return site.origin;
}

export const json = (body: unknown, status = 200) => Response.json(body, { status });


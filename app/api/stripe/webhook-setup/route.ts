import type Stripe from "stripe";
import { SITE } from "@/lib/site";
import { billingConfiguration, db, json, SECRET, serverKeyMode, stripe } from "@/lib/server";

/*
 * Registers this deployment's Stripe event destinations (platform, connected accounts, v2 thin) and stores their
 * signing secrets server-side. The response never contains a secret.
 * - Preview (sandbox keys): behind Vercel Authentication; Stripe gets in with VERCEL_AUTOMATION_BYPASS_SECRET.
 * - Production (live keys): only answers on the protected *.vercel.app deployment URL (Vercel Authentication),
 *   never on the public custom domain. Stripe sends events to NEXT_PUBLIC_SITE_URL.
 * Thin destinations are pinged so delivery and signature checks can be confirmed.
 */
const API_VERSION = "2026-11-18.endive";
// These names are how a destination already in Stripe is found again. Change one and a second copy is made.
const DESTINATIONS: { name: string; payload: "snapshot" | "thin"; from: string[]; events: string[] }[] = [
  { name: "fittte platform", payload: "snapshot", from: ["@self"], events: [
    "checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed",
    "customer.subscription.updated", "customer.subscription.deleted", "charge.refunded", "charge.dispute.closed"] },
  { name: "fittte connected accounts", payload: "snapshot", from: ["@accounts"], events: [
    "checkout.session.completed", "checkout.session.async_payment_succeeded", "payment_intent.succeeded",
    "charge.refunded", "charge.dispute.created", "charge.dispute.closed", "payout.failed", "account.updated",
    "customer.subscription.updated", "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed"] },
  { name: "fittte accounts v2", payload: "thin", from: ["@accounts"], events: [
    "v2.core.account.updated", "v2.core.account[requirements].updated",
    "v2.core.account[configuration.merchant].capability_status_updated", "v2.core.account[configuration.customer].capability_status_updated"] },
];

export async function GET(req: Request) {
  const keys = serverKeyMode();
  if (!keys.ok || keys.livemode === null) return json({ error: keys.error ?? "Stripe is not configured." }, 503);
  const livemode = keys.livemode;
  const production = process.env.VERCEL_ENV === "production";
  const reqHost = new URL(req.url).host;
  if (production && reqHost !== process.env.VERCEL_URL) return json({ error: "Not found." }, 404);
  if (!production && livemode) return json({ error: "Previews use sandbox keys only." }, 403);
  let host: string, url: string;
  if (production) {
    const site = SITE;
    if (!site?.startsWith("https://")) return json({ error: "Set NEXT_PUBLIC_SITE_URL to the live https address." }, 409);
    host = new URL(site).host; url = `https://${host}/api/stripe/webhook`;
  } else {
    const branch = process.env.VERCEL_BRANCH_URL, bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!branch) return json({ error: "This only runs on a Vercel deployment." }, 400);
    if (!bypass) return json({ error: "Turn on \"Protection Bypass for Automation\" in Vercel with the environment-variable option, then redeploy." }, 409);
    host = branch; url = `https://${branch}/api/stripe/webhook?x-vercel-protection-bypass=${encodeURIComponent(bypass)}`;
  }
  const client = stripe();
  const { data: known, error } = await db().rpc("server_webhook_destinations", { p_secret: SECRET, p_host: host, p_livemode: livemode });
  if (error) return json({ error: "Couldn't read saved destinations." }, 500);
  const existing = new Map(((known ?? []) as { id: string; name: string }[]).map((d) => [d.name, d.id]));

  const results: { name: string; id: string; status: "created" | "existing"; ping: string }[] = [];
  for (const d of DESTINATIONS) {
    let id = existing.get(d.name);
    let status: "created" | "existing" = "existing";
    if (!id) {
      const created = await client.v2.core.eventDestinations.create({
        name: d.name, type: "webhook_endpoint", event_payload: d.payload, events_from: d.from, enabled_events: d.events,
        ...(d.payload === "snapshot" ? { snapshot_api_version: API_VERSION } : {}),
        webhook_endpoint: { url }, include: ["webhook_endpoint.signing_secret"],
        description: `${livemode ? "Live" : "Sandbox"} ${host}`,
      } as Stripe.V2.Core.EventDestinationCreateParams, { idempotencyKey: `hb-dest-${livemode ? "live" : "test"}-${host}-${d.name}` });
      const signing = created.webhook_endpoint?.signing_secret;
      if (!signing) return json({ error: `Stripe didn't return a signing secret for ${d.name}.` }, 502);
      const save = await db().rpc("server_save_webhook_secret", { p_secret: SECRET, p_destination: created.id, p_name: d.name, p_host: host, p_signing_secret: signing, p_livemode: livemode });
      if (save.error) return json({ error: "Couldn't save the signing secret." }, 500);
      id = created.id; status = "created";
    }
    else {
      // Keep existing destinations subscribed to the current event list.
      try {
        const updated = await client.v2.core.eventDestinations.update(id, {
          enabled_events: d.events,
          ...(production ? { webhook_endpoint: { url }, include: ["webhook_endpoint.url"] } : {}),
        });
        if (production && updated.webhook_endpoint?.url !== url) return json({ error: `Stripe didn't confirm the delivery URL for ${d.name}.` }, 502);
      }
      catch (e) { return json({ error: `Couldn't update ${d.name}: ${(e as Error).message.slice(0, 160)}` }, 502); }
    }
    let ping = "sent";
    try { await client.v2.core.eventDestinations.ping(id); } catch (e) { ping = `failed: ${(e as Error).message.slice(0, 120)}`; }
    results.push({ name: d.name, id, status, ping });
  }
  const events = await db().rpc("server_recent_events", { p_secret: SECRET });
  const platform = await client.accounts.retrieveCurrent().catch(() => null);
  return json({ livemode, publishableKeyReady: billingConfiguration().configured, platformAccount: platform?.id ?? null, webhook: `https://${host}/api/stripe/webhook`, destinations: results, recentEvents: events.data ?? [] });
}

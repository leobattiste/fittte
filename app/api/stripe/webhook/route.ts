import * as Sentry from "@sentry/nextjs";
import { db, paymentMode, SECRET, serverKeyMode, stripe } from "@/lib/server";
import { syncKnownPayoutAccount } from "@/lib/stripe-connect";
import { createPaymentWebhook, dispatchPaymentEvent, dispatchThinEvent, isThinPayload, type Incoming } from "@/lib/payment-webhook";
import { handlePlanEvent } from "@/lib/barber-plan";
import { handleDepositEvent } from "@/lib/deposits";
import { handleGiftEvent } from "@/lib/gifts";
import { handleSubEvent } from "@/lib/client-subs";

/*
 * One endpoint for three Stripe event destinations, each with its own signing secret:
 * - STRIPE_WEBHOOK_SECRET: platform snapshot events (the barber's plan)
 * - STRIPE_CONNECT_WEBHOOK_SECRET: connected-account snapshot events (deposits, gift cards, clients' subscriptions, refunds, disputes, payouts)
 * - STRIPE_THIN_WEBHOOK_SECRET: v2 thin events for connected accounts
 * With `stripe listen`, one CLI secret covers all three; set it as STRIPE_WEBHOOK_SECRET.
 */
const envSecrets = () => [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET, process.env.STRIPE_THIN_WEBHOOK_SECRET]
  .filter((s): s is string => Boolean(s));
/** Secrets of destinations this deployment registered itself (see /api/stripe/webhook-setup), for the current mode. */
async function sandboxSecrets(): Promise<string[]> {
  const { data, error } = await db().rpc("server_webhook_secrets", { p_secret: SECRET, p_livemode: paymentMode().livemode });
  return error ? [] : ((data ?? []) as string[]);
}

async function verify(body: string, signature: string): Promise<Incoming> {
  const thin = isThinPayload(body);
  for (const secret of [...envSecrets(), ...(await sandboxSecrets())]) {
    try {
      if (thin) {
        const n = await stripe().parseEventNotificationAsync(body, signature, secret);
        const related = (n as { related_object?: { id?: string } | null }).related_object;
        return { kind: "thin", id: n.id, type: n.type, livemode: n.livemode, relatedId: related?.id ?? null };
      }
      return { kind: "snapshot", event: await stripe().webhooks.constructEventAsync(body, signature, secret) };
    } catch { /* try the next destination's secret */ }
  }
  throw new Error("Invalid webhook signature");
}

export const POST = createPaymentWebhook({
  configured: () => serverKeyMode().ok,
  report: (error, context) => Sentry.captureException(error, { tags: { area: "stripe-webhook", stripe_event_type: context.type }, extra: { event: context.event } }),
  verify,
  seen: async (id) => {
    const { data, error } = await db().rpc("server_event_processed", { p_secret: SECRET, p_event: id });
    if (error) throw new Error("Couldn't check the event");
    return Boolean(data);
  },
  done: async (id, type) => {
    const { error } = await db().rpc("server_event_done", { p_secret: SECRET, p_event: id, p_type: type });
    if (error) throw new Error("Couldn't record the event");
  },
  handle: async (incoming) => {
    const livemode = paymentMode().livemode;
    if (incoming.kind === "thin") return dispatchThinEvent(incoming, livemode, { account: syncKnownPayoutAccount });
    const event = incoming.event;
    if (await handlePlanEvent(event) || await handleDepositEvent(event) || await handleGiftEvent(event) || await handleSubEvent(event)) return;
    return dispatchPaymentEvent(event, livemode, { account: syncKnownPayoutAccount });
  },
});

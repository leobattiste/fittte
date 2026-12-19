import type Stripe from "stripe";
import { PaymentError } from "./payment-validation";

/** A verified webhook delivery: a v1 snapshot event, or a v2 thin event notification. */
export type Incoming =
  | { kind: "snapshot"; event: Stripe.Event }
  | { kind: "thin"; id: string; type: string; livemode: boolean; relatedId: string | null };

export const incomingId = (i: Incoming) => i.kind === "snapshot" ? i.event.id : i.id;
export const incomingType = (i: Incoming) => i.kind === "snapshot" ? i.event.type : i.type;

/** Thin event notifications are JSON objects with `object: "v2.core.event"`. */
export const isThinPayload = (body: string) => {
  try { return (JSON.parse(body) as { object?: unknown }).object === "v2.core.event"; } catch { return false; }
};

interface EventHandlers {
  /** Refresh our cached readiness for a connected account we already know. */
  account(accountId: string): Promise<unknown>;
}

const THIN_ACCOUNT_EVENTS = [
  "v2.core.account.updated",
  "v2.core.account[requirements].updated",
  "v2.core.account[configuration.merchant].capability_status_updated",
  "v2.core.account[configuration.customer].capability_status_updated",
  "v2.core.account[configuration.recipient].capability_status_updated",
];
export const isThinAccountEvent = (type: string) => THIN_ACCOUNT_EVENTS.includes(type)
  || /^v2\.core\.account\[configuration\.[a-z_]+\]\.capability_status_updated$/.test(type);

/** v2 account events: refetch the account (the notification carries only its ID). */
export async function dispatchThinEvent(n: Extract<Incoming, { kind: "thin" }>, livemode: boolean, handlers: EventHandlers) {
  if (n.livemode !== livemode) throw new PaymentError("Webhook environment does not match", 409);
  if (!isThinAccountEvent(n.type)) return;
  if (!n.relatedId?.startsWith("acct_")) throw new PaymentError("Webhook account does not match", 409);
  await handlers.account(n.relatedId);
}

/** Booking and partner events are handled before this. Account and payout events refresh readiness. */
export async function dispatchPaymentEvent(event: Stripe.Event, livemode: boolean, handlers: EventHandlers) {
  if (event.livemode !== livemode) throw new PaymentError("Webhook environment does not match", 409);
  if (event.type === "account.updated") {
    const account = event.data.object as Stripe.Account;
    if (!account.id.startsWith("acct_") || (event.account && event.account !== account.id)) throw new PaymentError("Webhook account does not match", 409);
    await handlers.account(account.id);
  } else if (event.type === "payout.failed" && event.account) {
    // The partner sees why in the embedded notification banner; refresh our cached status now.
    await handlers.account(event.account);
  }
}

interface WebhookDependencies {
  /** Sends unexpected failures to error monitoring (Stripe retries the event). */
  report?: (error: unknown, context: { event: string; type: string }) => void;
  configured(): boolean;
  verify(body: string, signature: string): Promise<Incoming>;
  handle(incoming: Incoming): Promise<void>;
  /** Idempotency: skip deliveries that were already handled. */
  seen?(id: string): Promise<boolean>;
  done?(id: string, type: string): Promise<void>;
}

/** Keep verification failure separate from persistence failure so Stripe retries the latter. Fails closed without a secret. */
export function createPaymentWebhook(deps: WebhookDependencies) {
  return async (req: Request) => {
    if (!deps.configured()) return Response.json({ error: "Payments are not configured" }, { status: 503 });
    let incoming: Incoming;
    try {
      const signature = req.headers.get("stripe-signature");
      if (!signature) return Response.json({ error: "Invalid webhook signature" }, { status: 400 });
      incoming = await deps.verify(await req.text(), signature);
    } catch {
      return Response.json({ error: "Invalid webhook signature" }, { status: 400 });
    }
    try {
      const id = incomingId(incoming);
      if (deps.seen && await deps.seen(id)) return Response.json({ received: true, duplicate: true });
      await deps.handle(incoming);
      await deps.done?.(id, incomingType(incoming));
      return Response.json({ received: true });
    } catch (error) {
      const status = error instanceof PaymentError ? error.status : 500;
      if (status >= 500) deps.report?.(error, { event: incomingId(incoming), type: incomingType(incoming) });
      return Response.json({ error: status >= 500 ? "Payment update could not be saved" : "Webhook does not match this checkout" }, { status });
    }
  };
}

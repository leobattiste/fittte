import * as Sentry from "@sentry/nextjs";
import { planAction } from "@/lib/barber-plan";

/** Everything a barber does with their plan: start, finish, cancel, resume, switch, card, receipts, refresh. */
export async function POST(req: Request) {
  try { const r = await planAction(req); r.headers.set("Cache-Control", "no-store"); return r; }
  catch (e) {
    const card = (e as { type?: string }).type === "StripeCardError";
    if (!card) Sentry.captureException(e, { tags: { area: "barber-plan" } });
    return Response.json({ error: card ? "Your card was declined. Try another card." : "We couldn't update your plan. Try again shortly." }, { status: card ? 402 : 503, headers: { "Cache-Control": "no-store" } });
  }
}

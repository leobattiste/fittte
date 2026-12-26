import * as Sentry from "@sentry/nextjs";
import { payFee } from "@/lib/barber-fee";

export async function POST(req: Request) {
  try { const r = await payFee(req); r.headers.set("Cache-Control", "no-store"); return r; }
  catch (e) { Sentry.captureException(e, { tags: { area: "barber-fee" } }); return Response.json({ error: "We couldn't open checkout. Try again shortly." }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}

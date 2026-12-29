import * as Sentry from "@sentry/nextjs";
import { ApplePlanError, applePlanAction } from "@/lib/apple-barber-plan";
import { json } from "@/lib/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const response = await applePlanAction(req);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof ApplePlanError) return json({ error: error.message }, error.status);
    Sentry.captureMessage("App Store membership reconciliation failed", { level: "error", tags: { area: "apple-plan" } });
    return json({ error: "We couldn't verify your Apple membership. Try again shortly." }, 503);
  }
}

import * as Sentry from "@sentry/nextjs";
import { ApplePlanError, applePlanNotification } from "@/lib/apple-barber-plan";
import { json } from "@/lib/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    return await applePlanNotification(req);
  } catch (error) {
    if (error instanceof ApplePlanError && error.status === 400) return json({ error: "Invalid App Store notification." }, 400);
    Sentry.captureMessage("App Store notification couldn't be processed", { level: "error", tags: { area: "apple-plan-webhook" } });
    return json({ error: "App Store notification couldn't be processed." }, 503);
  }
}

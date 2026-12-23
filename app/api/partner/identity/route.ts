import * as Sentry from "@sentry/nextjs";
import { startIdentity } from "@/lib/partner-application";
import { json } from "@/lib/server";

export async function POST(req: Request) {
  try { return await startIdentity(req); }
  catch (e) {
    Sentry.captureException(e, { tags: { area: "identity" } });
    return json({ error: "We couldn't open the ID check. Try again in a moment." }, 503);
  }
}

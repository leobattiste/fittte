import * as Sentry from "@sentry/nextjs";
import { isAppPage } from "@/lib/app-link";
import { db, json, userFrom } from "@/lib/server";

export const runtime = "nodejs";

/**
 * The iPhone app opens payouts, the plan, Studio and the website builder on the website, because Stripe needs a real
 * browser there. This gives the signed-in member a single-use, short-lived ticket so they don't sign in twice.
 * It travels in the address after "#", which browsers never send to a server.
 */
export async function POST(req: Request) {
  const user = await userFrom(req);
  if (!user?.email) return json({ error: "Sign in again to continue." }, 401);
  const { page } = (await req.json().catch(() => ({}))) as { page?: unknown };
  if (!isAppPage(page)) return json({ error: "That page can't be opened from the app." }, 400);
  const { data, error } = await db().auth.admin.generateLink({ type: "magiclink", email: user.email });
  // The ticket must be for the very same account that asked.
  if (error || !data.properties?.hashed_token || data.user?.id !== user.id) {
    Sentry.captureException(error ?? new Error("App ticket mismatch"), { tags: { area: "app-open" } });
    return json({ error: "We couldn't open that page. Try again in a moment." }, 503);
  }
  const res = json({ path: `/app/open#t=${encodeURIComponent(data.properties.hashed_token)}&to=${page}&u=${user.id}` });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

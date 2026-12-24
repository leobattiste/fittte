import * as Sentry from "@sentry/nextjs";
import { appleConfigured, revokeApple } from "@/lib/apple";
import { json, userFrom } from "@/lib/server";

export const runtime = "nodejs";

/** The iPhone app calls this just before deleting an account that uses Sign in with Apple. */
export async function POST(req: Request) {
  const user = await userFrom(req);
  if (!user) return json({ error: "Sign in again to continue." }, 401);
  const { code } = (await req.json().catch(() => ({}))) as { code?: unknown };
  if (typeof code !== "string" || !code || code.length > 1000) return json({ error: "Apple didn't answer. Try again." }, 400);
  const mine = user.identities?.find((i) => i.provider === "apple");
  const appleId = mine?.identity_data?.sub as string | undefined;
  if (!appleId) return json({ error: "This account doesn't use Sign in with Apple." }, 400);
  if (!appleConfigured()) return json({ error: "Not set up yet." }, 503);
  try {
    const r = await revokeApple(code, appleId);
    return r === "done" ? json({ ok: true }) : json({ error: r === "other" ? "That's a different Apple Account." : "Apple couldn't confirm this." }, r === "other" ? 403 : 502);
  } catch (e) {
    Sentry.captureException(e, { tags: { area: "apple-revoke" } });
    return json({ error: "Apple couldn't be reached." }, 502);
  }
}

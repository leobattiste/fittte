import * as Sentry from "@sentry/nextjs";
import { applePlanDaily } from "@/lib/apple-barber-plan";
import { planDaily } from "@/lib/barber-plan";
import { runDaily } from "@/lib/deposits";
import { cardsDaily } from "@/lib/cards";
import { domainsDaily } from "@/lib/domains";
import { giftsDaily } from "@/lib/gifts";
import { json } from "@/lib/server";

/** Vercel Cron, daily at 14:00 UTC: finishes appointments, reminds clients about the next day, sends back deposits that are owed, and keeps barbers' plans up to date, finishes gift card refunds, and clears what deleted accounts left at Stripe and Vercel. Sentry alerts if a run fails or is missed. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Not allowed" }, 401);
  return json(await Sentry.withMonitor("daily-appointments", async () => {
    const appointments = await runDaily();
    const apple = await applePlanDaily().catch(() => ({ applePlans: 0, applePlansFailed: 1 }));
    if (apple.applePlansFailed) Sentry.captureMessage(`${apple.applePlansFailed} App Store memberships weren't refreshed`, "error");
    const plans = await planDaily();
    if (plans.failed) Sentry.captureMessage(`${plans.failed} plans weren't updated`, "error");
    const gifts = await giftsDaily(), rest: Record<string, number> = {};
    for (const [k, f] of [["cards", cardsDaily], ["domains", domainsDaily]] as const) {
      try { rest[k] = await f(); } catch (e) { Sentry.captureException(e, { tags: { area: k } }); }
    }
    return { ...appointments, ...apple, ...plans, ...gifts, ...rest };
  }, { schedule: { type: "crontab", value: "0 14 * * *" }, checkinMargin: 10, maxRuntime: 5, timezone: "Etc/UTC" }));
}

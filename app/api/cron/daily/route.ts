import * as Sentry from "@sentry/nextjs";
import { applePlanDaily } from "@/lib/apple-barber-plan";
import { planDaily } from "@/lib/barber-plan";
import { runDaily } from "@/lib/deposits";
import { cardsDaily } from "@/lib/cards";
import { domainsDaily } from "@/lib/domains";
import { subsDaily } from "@/lib/client-subs";
import { giftsDaily } from "@/lib/gifts";
import { json } from "@/lib/server";

/** Vercel Cron, daily at 14:00 UTC: finishes appointments, reminds clients about the next day, sends back deposits that are owed, and keeps barbers' plans and clients' subscriptions up to date, finishes gift card refunds, and clears what deleted accounts left at Stripe and Vercel. Sentry alerts if a run fails or is missed. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Not allowed" }, 401);
  return json(await Sentry.withMonitor("daily-appointments", async () => {
    // Each job runs even if one before it broke. What broke is reported, and a broken money or appointment job fails the run.
    const broken: unknown[] = [];
    const run = async <T extends object>(area: string, job: () => Promise<T>) => { try { return await job(); } catch (e) { broken.push(e); Sentry.captureException(e, { tags: { area } }); return null; } };
    const appointments = await run("deposits", runDaily);
    const apple = await applePlanDaily().catch(() => ({ applePlans: 0, applePlansFailed: 1 }));
    if (apple.applePlansFailed) Sentry.captureMessage(`${apple.applePlansFailed} App Store memberships weren't refreshed`, "error");
    const plans = await run("plans", planDaily);
    if (plans?.failed) Sentry.captureMessage(`${plans.failed} plans weren't updated`, "error");
    const subs = await run("subscriptions", subsDaily);
    if (subs?.subsFailed) Sentry.captureMessage(`${subs.subsFailed} subscriptions weren't updated`, "error");
    const gifts = await run("gifts", giftsDaily), rest: Record<string, number> = {};
    for (const [k, f] of [["cards", cardsDaily], ["domains", domainsDaily]] as const) {
      try { rest[k] = await f(); } catch (e) { Sentry.captureException(e, { tags: { area: k } }); }
    }
    if (broken.length) throw new AggregateError(broken, `${broken.length} daily jobs failed`);
    return { ...appointments, ...apple, ...plans, ...subs, ...gifts, ...rest };
  }, { schedule: { type: "crontab", value: "0 14 * * *" }, checkinMargin: 10, maxRuntime: 5, timezone: "Etc/UTC" }));
}

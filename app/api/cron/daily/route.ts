import * as Sentry from "@sentry/nextjs";
import { runDaily } from "@/lib/deposits";
import { json } from "@/lib/server";

/** Vercel Cron, daily at 14:00 UTC: finishes appointments, reminds clients about the next day, sends back deposits that are owed. Sentry alerts if a run fails or is missed. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Not allowed" }, 401);
  return json(await Sentry.withMonitor("daily-appointments", runDaily, { schedule: { type: "crontab", value: "0 14 * * *" }, checkinMargin: 10, maxRuntime: 5, timezone: "Etc/UTC" }));
}

import * as Sentry from "@sentry/nextjs";
import { chargeDueSeries, closeOldBookings } from "@/lib/booking-payments";
import { json } from "@/lib/server";

/** Vercel Cron, daily at 14:00 UTC: charges weekly sessions, completes paid sessions 48h after they end, expires stale requests. Vercel sends `Authorization: Bearer $CRON_SECRET`. Sentry Crons alerts if a run fails or is missed. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "Not allowed" }, 401);
  const result = await Sentry.withMonitor("weekly-bookings", async () => {
    // Run both jobs even if one fails, then report the failure so the monitor turns red.
    const [charges, closed] = await Promise.allSettled([chargeDueSeries(), closeOldBookings()]);
    if (charges.status === "rejected") throw charges.reason;
    if (closed.status === "rejected") throw closed.reason;
    return { ...charges.value, ...closed.value };
  }, {
    schedule: { type: "crontab", value: "0 14 * * *" }, checkinMargin: 10, maxRuntime: 5, timezone: "Etc/UTC",
  });
  if (result.failed) Sentry.logger.warn("Weekly booking charges failed", { failed: result.failed, charged: result.charged });
  return json(result);
}

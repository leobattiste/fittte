import { timingSafeEqual } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { db, json, SECRET } from "@/lib/server";
import { composeNotificationEmail, notificationHtml, type EmailNotice } from "@/lib/notification-email";

export const runtime = "nodejs";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Called by the database (pg_net) when a notification is created. Sends it by email once, through Resend. */
export async function POST(req: Request) {
  const given = req.headers.get("x-fittte-secret") ?? "";
  if (!SECRET || !same(given, SECRET)) return json({ error: "Not allowed" }, 401);
  const key = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM;
  if (!key || !from) return json({ skipped: "email not configured" });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, 400);
  const { data, error } = await db().rpc("server_claim_notification_email", { p_secret: SECRET, p_id: id });
  if (error) return json({ error: "Couldn't load the notification" }, 500);
  if (!data) return json({ skipped: "already sent" });
  const n = data as EmailNotice & { to: string | null };
  const mail = composeNotificationEmail(n);
  if (!n.to || !mail) return json({ skipped: "nothing to send" });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `notification-${id}` },
    body: JSON.stringify({ from, to: [n.to], subject: mail.subject, text: `${mail.text}\n\n${mail.link}`, html: notificationHtml(n.name, mail.text, mail.link) }),
  });
  if (!res.ok) {
    Sentry.captureMessage("Notification email failed", { level: "warning", extra: { status: res.status, kind: n.kind } });
    return json({ error: "Email provider error" }, 502);
  }
  return json({ sent: true });
}

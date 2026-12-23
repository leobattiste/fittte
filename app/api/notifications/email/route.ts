import { timingSafeEqual } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { db, json, SECRET } from "@/lib/server";
import { pushConfigured, sendPush, type Device } from "@/lib/push";
import { composeNotificationEmail, notificationHtml, type EmailNotice } from "@/lib/notification-email";

export const runtime = "nodejs";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Sends the notification to the member's iPhones, once. Never holds up the email. */
async function push(id: string) {
  if (!pushConfigured()) return;
  try {
    const { data, error } = await db().rpc("server_claim_notification_push", { p_secret: SECRET, p_id: id });
    if (error) throw new Error("Couldn't load the notification for push");
    const n = data as (EmailNotice & { devices: Device[] }) | null;
    if (!n?.devices?.length) return;
    const text = n.kind === "follow" ? { title: `${n.actor || "Someone"} started following you` } : (() => { const m = composeNotificationEmail(n); return m && { title: m.subject, ...(n.kind === "booking" ? { body: m.text } : {}) }; })();
    if (!text) return;
    const [status, , booking] = n.kind === "booking" ? (n.body ?? "").split("|") : [];
    const result = await sendPush(n.devices, { ...text, id, thread: n.thread_id ?? n.kind,
      data: { kind: n.kind, ...(n.thread_id ? { threadId: n.thread_id } : {}), ...(booking ? { bookingId: booking, status } : {}) } });
    if (result.gone.length) await db().rpc("server_forget_push_devices", { p_secret: SECRET, p_tokens: result.gone });
  } catch (e) { Sentry.captureException(e, { tags: { area: "push" } }); }
}

/** Called by the database (pg_net) when a notification is created. Sends it to the member's phones and, once, by email through Resend. */
export async function POST(req: Request) {
  const given = req.headers.get("x-fittte-secret") ?? "";
  if (!SECRET || !same(given, SECRET)) return json({ error: "Not allowed" }, 401);
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, 400);
  const pushed = push(id);
  const answer = await email(id);
  await pushed;
  return answer;
}

async function email(id: string) {
  const key = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM;
  if (!key || !from) return json({ skipped: "email not configured" });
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

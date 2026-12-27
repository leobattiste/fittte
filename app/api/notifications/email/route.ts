import { timingSafeEqual } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { db, json, SECRET } from "@/lib/server";
import { pushConfigured, sendPush, type Device } from "@/lib/push";
import { isLang, translate, type Lang } from "@/lib/i18n";
import { composeNotificationEmail, notificationHtml, readBody, type EmailNotice } from "@/lib/notification-email";
import { signNote } from "@/lib/sealed";
import { SITE } from "@/lib/site";
import { refreshPass } from "@/lib/wallet";
import { sendWebPush, type Browser } from "@/lib/web-push";

export const runtime = "nodejs";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Sends the notification to the member's iPhones and browsers, once, and refreshes the appointment's Wallet pass. Never holds up the email. */
async function push(id: string) {
  try {
    const { data, error } = await db().rpc("server_claim_notification_push", { p_secret: SECRET, p_id: id });
    if (error) throw new Error("Couldn't load the notification for push");
    const n = data as (EmailNotice & { user_id: string; devices: Device[]; web: Browser[] }) | null;
    if (!n) return;
    const b = n.kind === "booking" ? readBody(n.body) : null, booking = b?.id && /^[0-9a-f-]{36}$/.test(b.id) ? b.id : null;
    const wallet = booking ? refreshPass(booking).catch((e) => { Sentry.captureException(e, { tags: { area: "wallet" } }); }) : null;
    const m = n.devices?.length || n.web?.length ? composeNotificationEmail(n) : null, text = m && { title: m.subject, ...(n.kind === "booking" ? { body: m.text } : {}) };
    if (m && text) {
      const lang: Lang = isLang(n.lang) ? n.lang : "en", asks = b?.event === "requested" && booking, words = { accept: translate(lang, "Accept"), decline: translate(lang, "Decline") };
      const [phones, gone] = await Promise.all([
        pushConfigured() && n.devices?.length ? sendPush(n.devices, { ...text, id, thread: n.thread_id ?? n.kind, ...(asks ? { category: "request" } : {}),
          data: { kind: n.kind, ...(n.thread_id ? { threadId: n.thread_id } : {}), ...(b ? { event: b.event, appointmentId: b.id } : {}) } }) : null,
        sendWebPush(n.web ?? [], { ...text, id, path: m.link.slice(SITE.length), lang, ...(asks ? { note: signNote("answer", [n.user_id, asks], 60 * 48), ...words } : {}) }),
      ]);
      if (phones?.gone.length) await db().rpc("server_forget_push_devices", { p_secret: SECRET, p_tokens: phones.gone });
      if (gone.length) await db().rpc("server_forget_web_push", { p_secret: SECRET, p_endpoints: gone });
    }
    await wallet;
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
    body: JSON.stringify({ from, to: [n.to], subject: mail.subject, text: `${mail.text}\n\n${mail.link}`, html: notificationHtml(n.name, mail.text, mail.link, isLang(n.lang) ? n.lang : "en") }),
  });
  if (!res.ok) {
    Sentry.captureMessage("Notification email failed", { level: "warning", extra: { status: res.status, kind: n.kind } });
    return json({ error: "Email provider error" }, 502);
  }
  return json({ sent: true });
}

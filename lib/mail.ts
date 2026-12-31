import "server-only";

import { NAME } from "@/lib/site";

/** Resend verifies the sending domain. Handle legacy sender configuration during the cutover. */
export function mailAddress(configured = process.env.RESEND_FROM) {
  const address = configured?.match(/[^\s<>"]+@[^\s<>"]+/)?.[0];
  return address && /@haircutte\.com$/i.test(address) ? address : "notifications@haircutte.com";
}

/** One email through Resend. The key makes sure a retry never sends it twice. */
export async function sendMail(m: { to: string; subject: string; text: string; html: string; key: string }): Promise<"off" | "sent" | "failed"> {
  const key = process.env.RESEND_API_KEY, from = `${NAME} <${mailAddress()}>`;
  if (!key) return "off";
  try {
    const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": m.key }, body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }), signal: AbortSignal.timeout(10000) });
    return res.ok ? "sent" : "failed";
  } catch { return "failed"; }
}

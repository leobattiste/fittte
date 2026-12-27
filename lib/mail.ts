import "server-only";

/** One email through Resend. The key makes sure a retry never sends it twice. */
export async function sendMail(m: { to: string; subject: string; text: string; html: string; key: string }): Promise<"off" | "sent" | "failed"> {
  const key = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM;
  if (!key || !from) return "off";
  const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": m.key }, body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }) });
  return res.ok ? "sent" : "failed";
}

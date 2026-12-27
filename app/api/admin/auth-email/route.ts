import apple from "@/supabase/auth-apple-config.json";
import authEmail from "@/supabase/auth-email-config.json";
import { json } from "@/lib/server";

/*
 * Applies supabase/auth-email-config.json (sign-in and security email subjects and bodies) to Supabase Auth,
 * turns on Sign in with Apple for the iPhone app and the website (auth-apple-config.json: their two IDs, no secret),
 * sets the sender name to "Haircutte", and the sender address to AUTH_EMAIL_FROM when that's set (a verified Resend domain).
 * Uses SUPABASE_ACCESS_TOKEN from the deployment; never returns it or SMTP credentials.
 * Production: only answers on the protected *.vercel.app deployment URL (Vercel Authentication), not the public domain.
 */
const PROJECT = "rizfgfptsdeihozgwgee";

export async function GET(req: Request) {
  if (new URL(req.url).host !== process.env.VERCEL_URL) return json({ error: "Not found." }, 404);
  // Supabase personal access tokens start with sbp_; prefer whichever variable holds one.
  const candidates = [process.env.SECRET_TOKEN, process.env.SUPABASE_ACCESS_TOKEN].filter((t): t is string => Boolean(t?.trim()));
  const token = candidates.find((t) => t.startsWith("sbp_")) ?? candidates[0];
  if (!token) return json({ error: "No Supabase access token is set for this deployment." }, 503);
  const endpoint = `https://api.supabase.com/v1/projects/${PROJECT}/config/auth`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const from = process.env.AUTH_EMAIL_FROM?.trim();
  const payload: Record<string, unknown> = { ...authEmail, ...apple, smtp_sender_name: "Haircutte", ...(from ? { smtp_admin_email: from } : {}) };

  const patch = await fetch(endpoint, { method: "PATCH", headers, body: JSON.stringify(payload) });
  if (!patch.ok) return json({ error: `Supabase rejected the update (${patch.status}).` }, 502);
  let current: Record<string, unknown> = {};
  let mismatched: string[] = [];
  for (let i = 0; i < 5; i++) {
    const res = await fetch(endpoint, { headers });
    if (!res.ok) return json({ error: `Couldn't read Auth settings back (${res.status}).` }, 502);
    current = await res.json();
    mismatched = Object.keys(payload).filter((k) => current[k] !== payload[k]);
    if (!mismatched.length) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return json({
    apple: current.external_apple_enabled ?? null,
    applied: Object.keys(payload).length, mismatched,
    senderName: current.smtp_sender_name ?? null, senderAddress: current.smtp_admin_email ?? null, smtpHost: current.smtp_host ?? null,
    subjects: Object.fromEntries(Object.entries(current).filter(([k]) => k.startsWith("mailer_subjects_"))),
  });
}

import { createHmac } from "node:crypto";
import { db, SECRET } from "@/lib/server";

export const runtime = "nodejs";

const reply = (body: object, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
const failed = () => reply({ error: "We couldn't save your email. Please try again." }, 503);

export async function POST(req: Request) {
  if (!SECRET || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return failed();
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply({ error: "Enter a valid email address." }, 400);
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin && origin !== process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "")) return reply({ error: "Please submit the form from fittte." }, 403);
  if (Number(req.headers.get("content-length") || 0) > 2048) return reply({ error: "Enter a valid email address." }, 400);
  let email = "";
  try {
    const raw = await req.text();
    if (raw.length <= 2048) {
      const body = JSON.parse(raw);
      if (typeof body?.email === "string") email = body.email.trim().toLowerCase();
    }
  } catch { /* Invalid JSON still counts as an attempt. */ }
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) email = "";
  // Vercel supplies this header; do not trust arbitrary forwarded headers off Vercel.
  const ip = process.env.VERCEL === "1" ? req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : null;
  const bucket = createHmac("sha256", SECRET).update("launch-waitlist:" + (ip || "unknown")).digest("hex");
  try {
    const { data, error } = await db().rpc("submit_launch_waitlist", { p_secret: SECRET, p_email: email, p_bucket: bucket });
    if (error) return failed();
    if (data === "limited") return reply({ error: "Too many attempts. Please try again in 15 minutes." }, 429, { "Retry-After": "900" });
    if (data === "invalid") return reply({ error: "Enter a valid email address." }, 400);
    if (data !== "ok") return failed();
    return reply({ ok: true, message: "You're on the list. We'll email you when booking opens." });
  } catch {
    return failed();
  }
}

import { db, json, userFrom } from "@/lib/server";
import { addCertificate, requestFile, walletStatus } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const admin = async (req: Request) => { const u = await userFrom(req); if (!u) return false; const { data } = await db().from("profiles").select("is_admin, suspended_at").eq("id", u.id).maybeSingle(); return Boolean(data?.is_admin && !data.suspended_at); };
/** Sets up Apple Wallet. The private key never leaves the server; only Apple's request file and the certificate it gives back do. */
export async function GET(req: Request) { return (await admin(req)) ? json(await walletStatus()) : json({ error: "Admins only" }, 403); }
export async function POST(req: Request) {
  if (!(await admin(req))) return json({ error: "Admins only" }, 403);
  const { action, file } = (await req.json().catch(() => ({}))) as { action?: string; file?: string };
  try {
    if (action === "request") return json({ file: await requestFile() });
    if (action === "certificate" && typeof file === "string" && file.length < 20000) { await addCertificate(Buffer.from(file, "base64")); return json(await walletStatus()); }
  } catch (e) { return json({ error: (e as Error).message }, 400); }
  return json({ error: "Unknown action" }, 400);
}

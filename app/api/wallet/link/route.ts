import { signNote } from "@/lib/sealed";
import { json, userFrom } from "@/lib/server";
import { appointmentFor, canHavePass, walletReady } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whether Wallet is set up, so the button only shows when it works. */
export async function GET() { return json({ ready: await walletReady() }); }

/** A link to the pass that works for ten minutes, for the client of that appointment. The phone opens it without our sign-in. */
export async function POST(req: Request) {
  const user = await userFrom(req); if (!user) return json({ error: "Sign in again to continue." }, 401);
  const { id } = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Appointment not found" }, 400);
  const a = await appointmentFor(id);
  if (!a || a.clientId !== user.id) return json({ error: "Appointment not found" }, 404);
  if (!canHavePass(a) || !(await walletReady())) return json({ error: "This appointment can't go in Wallet right now." }, 409);
  return json({ path: `/api/wallet/pass/${a.id}?t=${encodeURIComponent(signNote("pass", [a.id], 10))}` });
}

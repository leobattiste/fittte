import { readNote } from "@/lib/sealed";
import { json } from "@/lib/server";
import { appointmentFor, buildPass, canHavePass } from "@/lib/wallet";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (readNote("pass", new URL(req.url).searchParams.get("t"))?.[0] !== id) return json({ error: "This link has expired" }, 403);
  const a = await appointmentFor(id); if (!a || !canHavePass(a)) return json({ error: "Appointment not found" }, 404);
  return new Response(new Uint8Array(await buildPass(a)), { headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": 'attachment; filename="appointment.pkpass"', "Cache-Control": "no-store" } });
}

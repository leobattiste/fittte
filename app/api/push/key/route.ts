import { json } from "@/lib/server";
import { pushKeys } from "@/lib/web-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The public half of the key a browser needs to ask for notifications. */
export async function GET() {
  try { return json({ key: (await pushKeys()).public }); } catch { return json({ error: "Notifications aren't available right now." }, 503); }
}

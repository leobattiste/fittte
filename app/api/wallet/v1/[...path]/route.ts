import { matches } from "@/lib/sealed";
import { db, SECRET } from "@/lib/server";
import { appointmentFor, buildPass, passPassword, walletStatus } from "@/lib/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
 * What Apple Wallet asks for by itself, at the addresses Apple fixed: a phone says it holds a pass (or doesn't anymore), asks which
 * of its passes changed, and fetches the newest one. Each pass has its own password, which only its phone and this server know.
 */
const none = (status: number) => new Response(null, { status });
const ID = /^[0-9a-f-]{36}$/i, DEVICE = /^[A-Za-z0-9_-]{8,128}$/;
const allowed = (req: Request, id: string) => ID.test(id) && matches(req.headers.get("authorization") ?? "", `ApplePass ${passPassword(id)}`);
type Ctx = { params: Promise<{ path: string[] }> };

/** devices/{device}/registrations/{passType}/{id} */
async function device(req: Request, ctx: Ctx, on: boolean) {
  const [a, dev, b, , id, more] = (await ctx.params).path;
  if (a !== "devices" || b !== "registrations" || !id || more || !DEVICE.test(dev)) return none(404);
  if (!allowed(req, id)) return none(401);
  const token = on ? ((await req.json().catch(() => ({}))) as { pushToken?: unknown }).pushToken : "";
  if (on && (typeof token !== "string" || !/^[0-9a-f]{32,200}$/i.test(token))) return none(400);
  const { data, error } = await db().rpc("server_wallet_device", { p_secret: SECRET, p_id: id, p_device: dev, p_token: token, p_on: on });
  return none(error ? 500 : on && data ? 201 : 200);
}
export async function POST(req: Request, ctx: Ctx) {
  if ((await ctx.params).path[0] === "log") return none(200);
  return device(req, ctx, true);
}
export const DELETE = (req: Request, ctx: Ctx) => device(req, ctx, false);
export async function GET(req: Request, ctx: Ctx) {
  const [a, x, b, , more] = (await ctx.params).path;
  if (a === "devices" && b === "registrations" && !more && DEVICE.test(x)) {
    const since = new URL(req.url).searchParams.get("passesUpdatedSince"), at = since && !Number.isNaN(Date.parse(since)) ? since : null;
    const { data, error } = await db().rpc("server_wallet_changed", { p_secret: SECRET, p_device: x, p_since: at });
    const r = data as { ids: string[] | null; last: string } | null;
    return error ? none(500) : r?.ids?.length ? Response.json({ serialNumbers: r.ids, lastUpdated: r.last }) : none(204);
  }
  if (a === "passes" && b && !(await ctx.params).path[3]) {
    if (!allowed(req, b)) return none(401);
    const s = await walletStatus(); if (s.state !== "ready" || s.passType !== x) return none(404);
    const v = await appointmentFor(b); if (!v) return none(404);
    const seen = Date.parse(req.headers.get("if-modified-since") ?? ""), changed = Math.floor(Date.parse(v.updatedAt) / 1000) * 1000;
    if (seen >= changed) return none(304);
    return new Response(new Uint8Array(await buildPass(v)), { headers: { "Content-Type": "application/vnd.apple.pkpass", "Last-Modified": new Date(changed).toUTCString() } });
  }
  return none(404);
}

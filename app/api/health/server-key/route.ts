import { NextResponse } from "next/server";
import { db, usingServerKey } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Reports whether API routes reach the database with the server-only key. Never returns the key. */
export async function GET() {
  const serverKey = await usingServerKey();
  const { data, error } = await db().rpc("server_key_probe");
  return NextResponse.json({ serverKey, database: !error && data === true }, { headers: { "Cache-Control": "no-store" } });
}

import { timingSafeEqual } from "node:crypto";
import { db, json, SECRET } from "@/lib/server";

export const runtime = "nodejs";

/** One-time cleanup: permanently deletes the old fundraising buckets and their files. Server secret only. */
const BUCKETS = ["campaign-photos", "fellow-photos", "campaign-docs"];
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function listAll(bucket: string, prefix = ""): Promise<string[]> {
  const { data, error } = await db().storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw new Error(`list ${bucket}: ${error.message}`);
  const paths: string[] = [];
  for (const item of data ?? []) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id) paths.push(path);
    else paths.push(...(await listAll(bucket, path)));
  }
  return paths;
}

export async function POST(req: Request) {
  const given = req.headers.get("x-fittte-secret") ?? "";
  if (!SECRET || !same(given, SECRET)) return json({ error: "Not allowed" }, 401);
  const result: Record<string, string> = {};
  for (const bucket of BUCKETS) {
    try {
      const paths = await listAll(bucket);
      if (paths.length) {
        const { error } = await db().storage.from(bucket).remove(paths);
        if (error) throw new Error(`remove: ${error.message}`);
      }
      const { error } = await db().storage.deleteBucket(bucket);
      result[bucket] = error ? `files removed (${paths.length}); bucket: ${error.message}` : `deleted (${paths.length} files)`;
    } catch (e) {
      result[bucket] = e instanceof Error ? e.message : "failed";
    }
  }
  return json(result);
}

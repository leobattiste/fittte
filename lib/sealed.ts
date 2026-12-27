import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db, SECRET } from "./server";

/*
 * Keys the server makes for itself (browser notifications) or is given (Apple Wallet). They are kept in the database sealed with
 * SERVER_SECRET, so the database alone can't open them, and nobody has to copy a key by hand.
 */
const lock = () => { if (!SECRET) throw new Error("SERVER_SECRET is not set."); return createHash("sha256").update(`server-keys:${SECRET}`).digest(); };
export function seal(text: string) { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", lock(), iv), body = Buffer.concat([c.update(text, "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64"); }
export function unseal(text: string) { const b = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", lock(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"); }

export interface Kept { public: string; private: string; meta: Record<string, string> }
type Row = { public: string; sealed: string; meta: Record<string, string> } | null;
const open = (r: Row): Kept | null => (r ? { public: r.public, private: r.sealed ? unseal(r.sealed) : "", meta: r.meta ?? {} } : null);
export async function readKey(name: string): Promise<Kept | null> {
  const { data, error } = await db().rpc("server_key", { p_secret: SECRET, p_name: name });
  if (error) throw new Error("Couldn't read a server key"); return open(data as Row);
}
/** Without `replace`, the first key kept under a name wins and is what comes back. */
export async function keepKey(name: string, k: Kept, replace = false): Promise<Kept> {
  const { data, error } = await db().rpc("server_key_keep", { p_secret: SECRET, p_name: name, p_public: k.public, p_sealed: k.private ? seal(k.private) : "", p_meta: k.meta, p_replace: replace });
  if (error) throw new Error("Couldn't keep a server key"); return open(data as Row)!;
}

/** A short signed note that only this server can write: what it's for, who and what it's about, and when it stops working. */
const mac = (s: string) => createHmac("sha256", lock()).update(s).digest("base64url");
export const signNote = (use: string, parts: string[], minutes: number, now = Date.now()) => { const body = [...parts, String(Math.floor(now / 1000) + minutes * 60)].join("."); return `${body}.${mac(`${use}:${body}`)}`; };
export function readNote(use: string, note: unknown, now = Date.now()): string[] | null {
  if (typeof note !== "string" || note.length > 400) return null;
  const at = note.lastIndexOf("."), body = note.slice(0, at), given = Buffer.from(note.slice(at + 1)), want = Buffer.from(mac(`${use}:${body}`));
  if (at < 1 || given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const parts = body.split("."); return Number(parts.pop()) * 1000 > now ? parts : null;
}
/** A password that never runs out, made from what it's for. Apple Wallet sends it back with every request about one pass. */
export const lasting = (use: string, id: string) => mac(`${use}:${id}`);
export const matches = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

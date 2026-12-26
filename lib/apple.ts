import "server-only";
import { createPrivateKey, sign } from "node:crypto";

/*
 * Gives Sign in with Apple back when a member deletes their account, which Apple asks of every app that offers it. Uses a key with
 * Sign in with Apple turned on: APPLE_SIGNIN_KEY and APPLE_SIGNIN_KEY_ID, or the push key (APNS_KEY, APNS_KEY_ID) when that one
 * key does both. APNS_TEAM_ID is the same for either.
 */
const CLIENT = "app.fittteonios.dqqdcm";
const env = () => ({ key: (process.env.APPLE_SIGNIN_KEY || process.env.APNS_KEY || "").replace(/\\n/g, "\n"), id: (process.env.APPLE_SIGNIN_KEY ? process.env.APPLE_SIGNIN_KEY_ID : process.env.APNS_KEY_ID) ?? "", team: process.env.APNS_TEAM_ID ?? "" });
export const appleConfigured = () => { const e = env(); return Boolean(e.key && e.id && e.team); };

function clientSecret(now = Math.floor(Date.now() / 1000)) {
  const e = env(), part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const body = `${part({ alg: "ES256", kid: e.id })}.${part({ iss: e.team, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: CLIENT })}`;
  return `${body}.${sign("sha256", Buffer.from(body), { key: createPrivateKey(e.key), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
const ask = (path: string, form: Record<string, string>) => fetch(`https://appleid.apple.com/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ client_id: CLIENT, client_secret: clientSecret(), ...form }), signal: AbortSignal.timeout(8000) });

/** Swaps Apple's one-time code for a token and revokes it, but only when it's the Apple Account this member joined with. */
export async function revokeApple(code: string, appleId: string): Promise<"done" | "other" | "refused"> {
  const res = await ask("token", { grant_type: "authorization_code", code });
  if (!res.ok) return "refused";
  const t = (await res.json()) as { refresh_token?: string; id_token?: string };
  // Straight from Apple over https, so its contents can be read without checking the signature again.
  const sub = (JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString() || "{}") as { sub?: string }).sub;
  if (!t.refresh_token || !sub) return "refused";
  if (sub !== appleId) return "other";
  return (await ask("revoke", { token: t.refresh_token, token_type_hint: "refresh_token" })).ok ? "done" : "refused";
}

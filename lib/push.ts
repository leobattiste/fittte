import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { connect } from "node:http2";

/*
 * Notifications to the iPhone app, straight to Apple (no third party). Needs an Apple push key in the environment:
 * APNS_KEY (the .p8 file's text), APNS_KEY_ID and APNS_TEAM_ID. Without them pushes are skipped.
 */
const TOPIC = process.env.APNS_TOPIC || "app.fittteonios.dqqdcm";
const env = () => ({ key: (process.env.APNS_KEY ?? "").replace(/\\n/g, "\n"), id: process.env.APNS_KEY_ID ?? "", team: process.env.APNS_TEAM_ID ?? "" });
export const pushConfigured = () => { const e = env(); return Boolean(e.key && e.id && e.team); };

let cached: { jwt: string; at: number } | null = null;
/** Apple asks for one token to be reused for 20 to 60 minutes. */
function token(now = Date.now()) {
  if (cached && now - cached.at < 40 * 60e3) return cached.jwt;
  const e = env(), part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const body = `${part({ alg: "ES256", kid: e.id })}.${part({ iss: e.team, iat: Math.floor(now / 1000) })}`;
  const jwt = `${body}.${sign("sha256", Buffer.from(body), { key: createPrivateKey(e.key), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  cached = { jwt, at: now };
  return jwt;
}

export type Device = { token: string; environment: "production" | "development" };
export type Push = { title: string; body?: string; data: Record<string, string>; thread: string; id: string; /** Which buttons the notification has; the app names them (expo/lib/push.ts). */ category?: string };

/** Sends to every device of one member. Answers the devices Apple says are gone, so they can be forgotten. */
export async function sendPush(devices: Device[], push: Push): Promise<{ sent: number; gone: string[] }> {
  const gone: string[] = []; let sent = 0;
  const payload = JSON.stringify({ aps: { alert: { title: push.title, ...(push.body ? { body: push.body } : {}) }, sound: "default", "thread-id": push.thread, ...(push.category ? { category: push.category } : {}) }, ...push.data });
  for (const environment of ["production", "development"] as const) {
    const list = devices.filter((d) => d.environment === environment);
    if (!list.length) continue;
    const client = connect(environment === "production" ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com");
    client.on("error", () => {});
    try {
      await Promise.all(list.map((d) => new Promise<void>((done) => {
        const req = client.request({ ":method": "POST", ":path": `/3/device/${d.token}`, authorization: `bearer ${token()}`, "apns-topic": TOPIC, "apns-push-type": "alert", "apns-priority": "10", "apns-collapse-id": push.id });
        let status = 0, text = "";
        req.setTimeout(5000, () => { req.close(); done(); });
        req.on("response", (h) => { status = Number(h[":status"]); });
        req.on("data", (c) => { text += c; });
        req.on("error", () => done());
        req.on("end", () => { if (status === 200) sent++; else if (status === 410 || /BadDeviceToken|DeviceTokenNotForTopic/.test(text)) gone.push(d.token); done(); });
        req.end(payload);
      })));
    } finally { client.close(); }
  }
  return { sent, gone };
}

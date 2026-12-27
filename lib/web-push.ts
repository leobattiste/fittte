import "server-only";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { keepKey, readKey, type Kept } from "./sealed";
import { SUPPORT_EMAIL } from "./site";

/* Notifications in the browser. The key pair is made once, on first use, and kept sealed (lib/sealed.ts). */
let keys: Promise<Kept> | null = null;
export function pushKeys() {
  keys ??= (async () => { const old = await readKey("web_push"); if (old) return old; const k = generateVAPIDKeys(); return keepKey("web_push", { public: k.publicKey, private: k.privateKey, meta: {} }); })().catch((e) => { keys = null; throw e; });
  return keys;
}
export type Browser = { endpoint: string; keys: { p256dh: string; auth: string } };
/** The browsers' own delivery services. The database checks the same list. */
const ALLOWED = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)\//;
/** Answers the browsers that are gone, so they can be forgotten. */
export async function sendWebPush(list: Browser[], message: object): Promise<string[]> {
  if (!list.length) return [];
  const k = await pushKeys(), gone: string[] = [];
  await Promise.all(list.filter((b) => ALLOWED.test(b.endpoint)).map((b) => sendNotification(b, JSON.stringify(message), { vapidDetails: { subject: `mailto:${SUPPORT_EMAIL}`, publicKey: k.public, privateKey: k.private }, TTL: 86400, urgency: "high", timeout: 5000 })
    .catch((e: { statusCode?: number }) => { if (e.statusCode === 404 || e.statusCode === 410) gone.push(b.endpoint); })));
  return gone;
}

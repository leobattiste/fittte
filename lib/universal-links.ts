import { APP_LINK_HOSTS } from "./site-domain";

/** The public routes that have an iPhone screen. Keep this file in step with expo/lib/universal-links.ts. */
const settings = [
  "account", "email", "phone", "connected", "preferences", "notifications", "privacy", "blocked", "data",
  "payments", "methods", "gifts", "subscriptions", "transactions", "receipts", "integrations", "calendar", "wallet", "siri",
  "business", "booking", "policies", "listing", "tools", "support", "problem", "idea", "legal", "about",
];
const legal = ["about", "contact", "cookies", "guidelines", "privacy", "safety", "terms"];
const payoutTools = ["payouts", "payments", "account_management", "documents", "balances", "notification_banner"];
const studioTools = ["card", "menu", "flyer", "social", "appointment", "qr", "contact", "sign"];
const native = {
  "/profile": "/profile",
  "/profile/account": "/settings/account",
  "/profile/blocked": "/settings/blocked",
  "/profile/notifications": "/settings/notifications",
  "/profile/password": "/password",
  "/profile/saved": "/saved",
  "/dashboard/plan": "/membership",
  "/dashboard/payouts": "/payouts",
  "/dashboard/website": "/website",
  "/dashboard/studio": "/studio",
  "/dashboard/offers": "/offers",
  "/dashboard/gifts": "/sold-gifts",
  "/dashboard/subscriptions": "/client-plans",
  "/notifications": "/notifications",
  "/legal": "/settings/legal",
  "/help": "/help",
} as const;

export const APPLE_LINK_PATHS = [
  ...Object.keys(native), "/barbers", "/apply", "/@*", "/u/*", "/book/*", "/gift/*",
  "/gift-card", "/appointments", "/bookings", "/messages", "/messages/*", "/dashboard",
  ...settings.map((key) => `/settings/${key}`), ...legal.map((key) => `/legal/${key}`),
  ...payoutTools.map((key) => `/dashboard/payouts/${key}`), ...studioTools.map((key) => `/dashboard/studio/${key}`),
];

const WHO = /^[A-Za-z0-9_-]{1,40}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const query = (p: string, values: Record<string, string | null | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  const encoded = params.toString();
  return encoded ? `${p}?${encoded}` : p;
};

export function appPath(url: URL): string | null {
  if (!["https:", "http:"].includes(url.protocol) || !APP_LINK_HOSTS.some((host) => host === url.hostname)) return null;
  const p = decodeURIComponent(url.pathname).replace(/\/$/, "");
  const q = url.searchParams, getId = (key: string) => UUID.test(q.get(key) ?? "") ? q.get(key) : null;
  if (Object.hasOwn(native, p)) return native[p as keyof typeof native];
  if (p === "/barbers") return q.get("view") === "map" ? "/map" : query("/", { from: "barbers", near: q.get("near") === "1" ? "1" : null });
  if (p === "/apply") return query(p, { step: /^[1-9]$/.test(q.get("step") ?? "") ? q.get("step") : null });
  if (p === "/appointments" || p === "/bookings") return getId("a") ? `/appointment/${getId("a")}` : "/bookings";
  if (p === "/dashboard") {
    const tab = q.get("tab");
    return getId("a") ? `/appointment/${getId("a")}` : query("/appointments", { panel: "dashboard", tab: tab && ["today", "calendar", "setup", "earnings"].includes(tab) ? tab : null });
  }
  if (p === "/gift-card") return query(p, { code: url.hash.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) });
  if (p === "/messages") return p;
  const parts = p.slice(1).split("/");
  const [head, id, detail] = parts;
  if (parts.length === 1 && head.startsWith("@") && WHO.test(head.slice(1))) return `/barber/${head.slice(1)}`;
  if (parts.length === 2 && head.startsWith("@") && id === "photos" && WHO.test(head.slice(1))) return `/photos/${head.slice(1)}`;
  if (parts.length === 3 && head === "u" && detail === "photos" && WHO.test(id)) return `/photos/${id}`;
  if (parts.length === 3 && head === "dashboard" && id === "payouts" && payoutTools.includes(detail)) return query("/payouts/tools", { tool: detail });
  if (parts.length === 3 && head === "dashboard" && id === "studio" && studioTools.includes(detail)) return `/studio/${detail}`;
  if (parts.length !== 2) return null;
  if (head === "book" && WHO.test(id.replace(/^@/, ""))) {
    const ids = (q.get("s") ?? "").split(",").filter((value) => UUID.test(value)).slice(0, 20);
    return query(`/book/${id.replace(/^@/, "")}`, { s: ids.join(","), move: getId("move") });
  }
  if (!WHO.test(id)) return null;
  if (head === "u") return `/barber/${id}`;
  if (head === "gift") return p;
  if (head === "messages") return id === "new" ? (getId("to") ? query("/thread/new", { peer: getId("to"), name: q.get("name")?.slice(0, 80) }) : "/messages") : `/thread/${id}`;
  if (head === "legal" && legal.includes(id) || head === "settings" && settings.includes(id)) return p;
  return null;
}

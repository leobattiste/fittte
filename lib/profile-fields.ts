/** Display text for a link: host and path without the protocol. */
export const linkText = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
/** Only http(s) addresses are ever shown as links. */
export const safeHref = (url: string | undefined) => {
  if (!url) return null;
  try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null; } catch { return null; }
};
/** Usernames that would clash with pages. Kept in sync with profiles_username_not_reserved. */
export const RESERVED_USERNAMES = new Set(["admin", "api", "bookings", "categories", "dashboard", "explore", "feed", "help", "legal", "messages", "notifications", "p", "partners", "posts", "profile", "reset-password", "sentry-tunnel", "service", "sign-in", "students", "u", "welcome", "settings", "about", "s", "search", "barbers", "appointments", "apply", "book", "pay", "for-barbers", "pricing", "support", "haitianbarbers", "barber", "site", "sites", "studio", "app", "plan", "plans", "koupe", "frechcut", "haircutte", "fonts", "monitoring", "gift", "gifts", "offers", "subscribe", "subscription", "subscriptions"]);

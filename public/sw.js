/* Shows notifications and answers the buttons on them. It keeps no pages or data: everything on screen always comes from the network. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* shown as a plain alert below */ }
  e.waitUntil(self.registration.showNotification(m.title || "Haircutte", { body: m.body || "", icon: "/icon192.png", badge: "/icon192.png", tag: m.id, data: m,
    actions: m.note ? [{ action: "accept", title: m.accept }, { action: "decline", title: m.decline }] : [] }));
});

const open = async (path) => {
  const url = new URL(path || "/notifications", self.location.origin);
  if (url.origin !== self.location.origin) return;
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const p of pages) if (new URL(p.url).origin === url.origin && "focus" in p) { await p.focus(); if ("navigate" in p) return p.navigate(url.href).catch(() => self.clients.openWindow(url.href)); }
  return self.clients.openWindow(url.href);
};
self.addEventListener("notificationclick", (e) => {
  const m = e.notification.data || {}; e.notification.close();
  if (!m.note || !["accept", "decline"].includes(e.action)) { e.waitUntil(open(m.path)); return; }
  e.waitUntil((async () => {
    try {
      const r = await fetch("/api/notifications/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note: m.note, accept: e.action === "accept", lang: m.lang }) });
      const a = await r.json(); await self.registration.showNotification(a.text || a.error, { body: m.body || "", icon: "/icon192.png", tag: m.id, data: { path: m.path } });
    } catch { await open(m.path); }
  })());
});

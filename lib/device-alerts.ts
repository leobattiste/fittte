"use client";
import { useCallback, useEffect, useState } from "react";
import { t } from "./i18n";
import { getSupabase } from "./supabase";

/** Notifications on this device, from the browser. `install`: an iPhone only allows them for a site on the Home Screen. */
export type AlertState = "loading" | "unsupported" | "install" | "off" | "blocked" | "on";
const can = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const current = async () => (can() ? (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null : null);
const tell = async (s: PushSubscription) => { const j = s.toJSON(), { error } = await getSupabase()!.rpc("register_web_push", { p_endpoint: s.endpoint, p_p256dh: j.keys?.p256dh ?? "", p_auth: j.keys?.auth ?? "" }); if (error) throw new Error(t("This browser can't get notifications")); };

export async function alertState(): Promise<AlertState> {
  if (!can()) return apple() ? "install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await current()) ? "on" : "off";
}
/** Asks the browser, then tells the server where this browser can be reached. Call it from a tap. */
export async function turnOnAlerts() {
  if ((await Notification.requestPermission()) !== "granted") throw new Error(t("Notifications are blocked. Allow them for this site in your browser settings."));
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" }); await navigator.serviceWorker.ready;
  const res = await fetch("/api/push/key"), { key } = (await res.json().catch(() => ({}))) as { key?: string };
  if (!key) throw new Error(t("Something went wrong. Try again."));
  let s = await reg.pushManager.getSubscription();
  try { s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }); }
  catch { throw new Error(t("This browser can't get notifications")); }
  await tell(s);
}
/** Also before signing out: the next person on this computer must not see these notifications. */
export async function turnOffAlerts() {
  const s = await current().catch(() => null); if (!s) return;
  await getSupabase()?.rpc("forget_web_push", { p_endpoint: s.endpoint }); await s.unsubscribe().catch(() => {});
}
/** Someone signed in on a browser that already allows them: they belong to whoever is signed in now. */
export async function keepAlerts() { const s = await current().catch(() => null); if (s && Notification.permission === "granted") await tell(s).catch(() => {}); }

export function useAlerts() {
  const [state, setState] = useState<AlertState>("loading"), [busy, setBusy] = useState(false);
  const look = useCallback(() => alertState().then(setState).catch(() => setState("unsupported")), []);
  useEffect(() => { void look(); }, [look]);
  const set = async (on: boolean) => { setBusy(true); try { await (on ? turnOnAlerts() : turnOffAlerts()); } finally { setBusy(false); await look(); } };
  return { state, busy, set };
}

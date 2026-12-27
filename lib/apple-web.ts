"use client";
import { useEffect, useState } from "react";
import { t } from "./i18n";
import { getSupabase } from "./supabase";

/*
 * Sign in with Apple in the browser, with Apple's own script and window. Apple knows the website by a Services ID, set in
 * NEXT_PUBLIC_APPLE_WEB_ID; without it the button stays hidden, so nobody meets one that can't work. The iPhone app has its own way.
 */
const ID = process.env.NEXT_PUBLIC_APPLE_WEB_ID ?? "";
const SCRIPT = "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";
interface Answer { authorization?: { id_token?: string } }
interface AppleAuth { init(o: Record<string, unknown>): void; signIn(): Promise<Answer> }
const apple = () => (window as unknown as { AppleID?: { auth: AppleAuth } }).AppleID?.auth;

/** Loaded with the form, not on the tap: browsers only let a window open right after one. */
export function useAppleWeb() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ID) return;
    if (apple()) { setReady(true); return; }
    let tag = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    if (!tag) { tag = document.createElement("script"); tag.src = SCRIPT; tag.async = true; document.head.append(tag); }
    const on = () => setReady(Boolean(apple()));
    tag.addEventListener("load", on);
    return () => tag.removeEventListener("load", on);
  }, []);
  return ready;
}

const hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** Closed by the person, or a second window opened: nothing to say. */
const closed = (e: unknown) => ["popup_closed_by_user", "user_cancelled_authorize", "user_trigger_new_signin_flow"].includes((e as { error?: string } | null)?.error ?? "");

export async function signInWithAppleWeb(): Promise<{ id: string; isNew: boolean } | null> {
  const sorry = () => new Error(t("Apple didn't finish signing you in. Try again.")), auth = apple(), sb = getSupabase();
  if (!auth || !sb) throw sorry();
  // Apple signs the hash and our account service checks it against the original, so an answer can't be used twice.
  const nonce = crypto.randomUUID() + crypto.randomUUID();
  let token: string | undefined;
  try {
    auth.init({ clientId: ID, scope: "name email", redirectURI: `${location.origin}/sign-in`, nonce: await hex(nonce), usePopup: true });
    token = (await auth.signIn()).authorization?.id_token;
  } catch (e) { if (closed(e)) return null; throw sorry(); }
  if (!token) throw sorry();
  const { data, error } = await sb.auth.signInWithIdToken({ provider: "apple", token, nonce });
  if (error?.code === "user_banned") throw new Error(t("This account is suspended."));
  if (error || !data.user) throw sorry();
  return { id: data.user.id, isNew: Date.now() - Date.parse(data.user.created_at) < 60_000 };
}

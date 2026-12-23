"use client";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";

/** Stripe Identity's own modal, opened over fittte. Resolves with an error message, or null when submitted. */
async function verifyIdentityInApp(publishableKey: string, clientSecret: string): Promise<string | null> {
  const { loadStripe } = await import("@stripe/stripe-js/pure");
  const stripe = await loadStripe(publishableKey).catch(() => null);
  if (!stripe) return "Couldn't load the ID check. Try again.";
  const { error } = await stripe.verifyIdentity(clientSecret);
  if (!error) return null;
  return error.code === "session_cancelled" ? "ID check closed. You can continue it anytime." : (error.message ?? "The ID check didn't finish. Try again.");
}

/** Authenticated POST to one of our API routes. Throws the server's message on failure. */
export async function postApi<T = Record<string, unknown>>(path: string): Promise<T> {
  const { data } = await getSupabase()!.auth.getSession();
  const res = await fetch(path, { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Something went wrong. Try again.");
  return body as T;
}

/**
 * Optional photo ID check (Stripe Identity: government ID and a selfie) in Stripe's modal over fittte.
 * Used from the application's Submit tab and from Settings. Results arrive by webhook, so it polls briefly.
 */
export function useIdentityCheck() {
  const { me, refresh, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const status = me.application?.identity ?? "none";

  useEffect(() => {
    if (!checking) return;
    if (status === "verified" || status === "failed") { setChecking(false); return; }
    const t = setInterval(() => { void refresh(); }, 3000);
    const stop = setTimeout(() => { clearInterval(t); setChecking(false); }, 90000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [checking, status, refresh]);

  const start = useCallback(async () => {
    if (!getSupabase()) { showToast("Preview mode: ID checks run on the live site"); return; }
    setBusy(true);
    try {
      const r = await postApi<{ clientSecret?: string; publishableKey?: string; verified?: boolean; processing?: boolean }>("/api/partner/identity");
      if (r.verified) { showToast("Your ID is verified"); await refresh(); return; }
      if (r.processing) { setChecking(true); showToast("Stripe is still checking your ID"); return; }
      if (r.clientSecret && r.publishableKey) {
        const err = await verifyIdentityInApp(r.publishableKey, r.clientSecret);
        if (err) showToast(err); else { setChecking(true); showToast("Submitted. We'll update this when Stripe finishes."); }
      }
      await refresh();
    } catch (e) { showToast((e as Error).message); }
    finally { setBusy(false); }
  }, [refresh, showToast]);

  const label = status === "verified" ? "Verified"
    : checking ? "Checking your ID…"
    : status === "failed" ? `${me.application?.identityError ?? "We couldn't verify your ID."} Try again.`
    : status === "pending" ? "Started. Finish your ID check anytime."
    : "Government ID and a quick selfie. Takes about 2 minutes.";
  const action = status === "verified" ? null : status === "failed" ? "Try again" : status === "pending" ? "Continue" : "Verify ID";
  return { status, busy, checking, start, label, action };
}

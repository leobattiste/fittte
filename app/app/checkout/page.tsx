"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { CheckoutSession } from "@/components/in-app-checkout";
import { t } from "@/lib/i18n";
import { Button, Skeleton } from "@/components/ui";

const CheckoutForm = dynamic(() => import("@/components/in-app-checkout").then((m) => m.CheckoutForm), { ssr: false });

type Bridge = { hbApp?: { token?: string; appointment?: string }; ReactNativeWebView?: { postMessage: (m: string) => void } };
const tell = (type: "paid" | "close") => (window as unknown as Bridge).ReactNativeWebView?.postMessage(JSON.stringify({ type }));

/**
 * Pays a deposit inside the iPhone app. The app shows this page in its own sheet and hands over the member's token
 * before the page loads (never in the address), so an ordinary link can't open anyone's checkout.
 */
export default function AppCheckout() {
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const given = (window as unknown as Bridge).hbApp;
    if (!given?.token || !given.appointment) { setError(t("Open this from the Haitian Barbers app.")); return; }
    setError(null);
    try {
      const res = await fetch("/api/appointments/pay", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${given.token}` }, body: JSON.stringify({ id: given.appointment }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.clientSecret) { setError(t(body.error ?? t("We couldn't open checkout. Try again."))); return; }
      setSession(body as CheckoutSession);
    } catch { setError(t("Check your connection and try again.")); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return (
    <div className="px-4 pt-6" role="alert">
      <h1 className="text-title3 font-semibold">{t("Checkout didn't open")}</h1>
      <p className="mt-1.5 text-subhead text-muted">{error}</p>
      <div className="mt-5 flex gap-2"><Button onClick={() => void load()}>{t("Try again")}</Button><Button variant="tinted" onClick={() => tell("close")}>{t("Close")}</Button></div>
    </div>
  );
  if (!session) return <div className="px-4 pt-4" aria-busy="true" aria-label={t("Loading checkout")}><Skeleton className="h-[420px] rounded-card" /></div>;
  return <div className="px-3 pb-6 pt-2"><h1 className="sr-only">{t("Pay your deposit")}</h1><CheckoutForm session={session} onComplete={() => tell("paid")} /></div>;
}

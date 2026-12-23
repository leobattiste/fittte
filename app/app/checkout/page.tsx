"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { CheckoutSession } from "@/components/in-app-checkout";
import { Button, Skeleton } from "@/components/ui";

const CheckoutForm = dynamic(() => import("@/components/in-app-checkout").then((m) => m.CheckoutForm), { ssr: false });

type Bridge = { fittteApp?: { token?: string; booking?: string }; ReactNativeWebView?: { postMessage: (m: string) => void } };
const tell = (type: "paid" | "close") => (window as unknown as Bridge).ReactNativeWebView?.postMessage(JSON.stringify({ type }));

/**
 * Pays a booking inside the iPhone app. The app shows this page in its own sheet and hands over the member's token
 * before the page loads (never in the address), so an ordinary link can't open anyone's checkout.
 */
export default function AppCheckout() {
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const given = (window as unknown as Bridge).fittteApp;
    if (!given?.token || !given.booking) { setError("Open this from the fittte app."); return; }
    setError(null);
    try {
      const res = await fetch("/api/bookings/pay", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${given.token}` }, body: JSON.stringify({ bookingId: given.booking }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.clientSecret) { setError(body.error ?? "We couldn't open checkout. Try again."); return; }
      setSession(body as CheckoutSession);
    } catch { setError("Check your connection and try again."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return (
    <div className="px-4 pt-6" role="alert">
      <h1 className="text-title3 font-semibold">Checkout didn&apos;t open</h1>
      <p className="mt-1.5 text-subhead text-charcoal-60">{error}</p>
      <div className="mt-5 flex gap-2"><Button onClick={() => void load()}>Try again</Button><Button variant="tinted" onClick={() => tell("close")}>Close</Button></div>
    </div>
  );
  if (!session) return <div className="px-4 pt-4" aria-busy="true" aria-label="Loading checkout"><Skeleton className="h-[420px] rounded-[20px]" /></div>;
  return <div className="px-1 pb-6 pt-2"><h1 className="sr-only">Pay for your booking</h1><CheckoutForm session={session} onComplete={() => tell("paid")} /></div>;
}

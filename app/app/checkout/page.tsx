"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CheckoutSession } from "@/components/in-app-checkout";
import { t } from "@/lib/i18n";
import { cards, type PayFor } from "@/lib/pay";
import { Button, Skeleton } from "@/components/ui";

const PayForm = dynamic(() => import("@/components/in-app-checkout").then((m) => m.PayForm), { ssr: false });
const CheckoutForm = dynamic(() => import("@/components/in-app-checkout").then((m) => m.CheckoutForm), { ssr: false });

/** `gift` and `card` came later: an older app only sends the appointment. */
type Bridge = { hbApp?: { token?: string; appointment?: string; gift?: string; cents?: number; card?: boolean }; ReactNativeWebView?: { postMessage: (m: string) => void } };
const tell = (type: "paid" | "close") => (window as unknown as Bridge).ReactNativeWebView?.postMessage(JSON.stringify({ type }));
const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Pays a deposit or a gift card, or saves a card, inside the iPhone app. The app shows this page in its own sheet and hands over the
 * member's token before the page loads (never in the address), so an ordinary link can't open anyone's checkout.
 */
export default function AppCheckout() {
  const [to, setTo] = useState<PayFor | null>(null), [form, setForm] = useState<CheckoutSession | null>(null), [error, setError] = useState<string | null>(null), token = useRef("");
  const send = useCallback(async <T,>(path: string, body: unknown): Promise<T> => {
    let res: Response;
    try { res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token.current}` }, body: JSON.stringify(body) }); } catch { throw new Error(t("Check your connection and try again.")); }
    const out = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(t(out.error ?? "Something went wrong. Try again."));
    return out;
  }, []);
  const load = useCallback(async () => {
    const given = (window as unknown as Bridge).hbApp, cents = Number(given?.cents) || 0; token.current = given?.token ?? ""; setError(null); setTo(null);
    if (given?.token && given.card) { try { setForm(await cards<CheckoutSession>("add", undefined, send)); } catch (e) { setError((e as Error).message); } }
    else if (given?.token && UUID.test(given.gift ?? "")) setTo({ kind: "gift", id: given.gift!, cents });
    else if (given?.token && given.appointment) setTo({ kind: "deposit", id: given.appointment, cents });
    else setError(t("Open this from the Haircutte app."));
  }, [send]);
  useEffect(() => { void load(); }, [load]);

  if (error) return (
    <div className="px-4 pt-6" role="alert">
      <h1 className="text-title3 font-semibold">{t("Checkout didn't open")}</h1>
      <p className="mt-1.5 text-subhead text-muted">{error}</p>
      <div className="mt-5 flex gap-2"><Button onClick={() => void load()}>{t("Try again")}</Button><Button variant="tinted" onClick={() => tell("close")}>{t("Close")}</Button></div>
    </div>
  );
  if (form) return <div className="px-3 pb-6 pt-2"><h1 className="sr-only">{t("Add a card")}</h1><CheckoutForm session={form} onComplete={() => { void cards("added", undefined, send).catch(() => {}).then(() => tell("paid")); }} /></div>;
  if (!to) return <div className="px-4 pt-4" aria-busy="true" aria-label={t("Loading checkout")}><Skeleton className="h-[420px] rounded-card" /></div>;
  return <div className="px-3 pb-6 pt-2"><h1 className="sr-only">{to.kind === "gift" ? t("Gift card") : t("Pay your deposit")}</h1><PayForm to={to} send={send} onPaid={() => tell("paid")} onStuck={setError} /></div>;
}

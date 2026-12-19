"use client";

import { useEffect, useState } from "react";
import { loadConnectAndInitialize, type StripeConnectInstance } from "@stripe/connect-js/pure";
import { ConnectBalances, ConnectDocuments, ConnectAccountManagement, ConnectAccountOnboarding, ConnectComponentsProvider, ConnectNotificationBanner, ConnectPayments, ConnectPayouts } from "@stripe/react-connect-js";
import { getSupabase } from "@/lib/supabase";
import { requestEmailCode, verifyEmailCode } from "@/lib/email-codes";
import { Button, Skeleton } from "./ui";

/**
 * Stripe Connect embedded components. Account IDs stay on the server; the browser only gets a short-lived
 * account-session secret. Onboarding, payments, payouts and account details all live here. `onboarding`
 * shows the onboarding flow until the account can take card payments; the payout account is created first
 * if the partner doesn't have one yet.
 */
const destinations = { notification_banner: ConnectNotificationBanner, account_management: ConnectAccountManagement, payouts: ConnectPayouts, payments: ConnectPayments, balances: ConnectBalances, documents: ConnectDocuments };

type Props = { prepare?: () => Promise<void>; destination?: keyof typeof destinations; userId: string; onboarding: boolean; onExit: () => void };
export function StripePayouts(props: Props) {
  return <EmbeddedTools {...props} />;
}
function EmbeddedTools({ userId, onboarding, onExit, destination, prepare }: Props) {
  const [challenge, setChallenge] = useState(false);
  const [excludedFields, setExcludedFields] = useState<string[]>([]);
  const [needsSetup, setNeedsSetup] = useState(onboarding);
  const Direct = destination ? destinations[destination] : null;
  const [instance, setInstance] = useState<StripeConnectInstance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"payments" | "payouts" | "account">("payments");

  useEffect(() => {
    let canceled = false;
    let current: StripeConnectInstance | null = null;
    const controller = new AbortController();
    setChallenge(false);
    setInstance(null);
    setError(null);
    const createSession = async () => {
      const session = (await getSupabase()?.auth.getSession())?.data.session;
      if (!session || session.user.id !== userId) throw new Error("Your session changed. Sign in again to continue.");
      const token = session.access_token;
      const res = await fetch(destination ? `/api/stripe/account-session?destination=${destination}` : onboarding ? "/api/stripe/account-session?view=onboarding" : "/api/stripe/account-session", {
        signal: controller.signal, method: "POST", headers: { Authorization: `Bearer ${token}` },
      });
      if (!canceled) setChallenge(res.status === 428);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.clientSecret !== "string" || typeof body.publishableKey !== "string") {
        throw new Error(body.error ?? "We couldn't open the secure payout tools. Please try again.");
      }
      return body as { excludedFields?: string[]; onboarding?: boolean; clientSecret: string; publishableKey: string };
    };
    /** Save the application draft, then create the payout account if needed (the existing one is reused). */
    const ensureAccount = async () => {
      if (!onboarding || destination) return;
      if (prepare) {
        try { await prepare(); } catch { throw new Error("Unable to save your draft. Check your connection and retry."); }
      }
      const session = (await getSupabase()?.auth.getSession())?.data.session;
      if (!session || session.user.id !== userId) throw new Error("Your session changed. Sign in again to continue.");
      const res = await fetch("/api/stripe/connect", { signal: controller.signal, method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "We couldn't set up your payout account. Please try again.");
      }
    };
    ensureAccount().then(createSession).then((first) => {
      if (canceled) return;
      setExcludedFields(first.excludedFields ?? []);
      setNeedsSetup(first.onboarding ?? onboarding);
      let initialSecret: string | null = first.clientSecret;
      current = loadConnectAndInitialize({
        publishableKey: first.publishableKey,
        fetchClientSecret: async () => {
          if (canceled) throw new Error("Payout session closed");
          if (initialSecret) { const secret = initialSecret; initialSecret = null; return secret; }
          try {
            const next = await createSession();
            if (next.onboarding !== first.onboarding || JSON.stringify(next.excludedFields) !== JSON.stringify(first.excludedFields)) {
              if (!canceled) setAttempt(n => n + 1);
              throw new Error("Payout status changed. Refreshing…");
            }
            return next.clientSecret;
          }
          catch (e) {
            if (!canceled) setError(e instanceof Error ? e.message : "Your secure payout session needs to be reopened.");
            throw e;
          }
        },
        appearance: { overlays: "dialog", variables: {
          colorPrimary: "#161616", colorBackground: "#FFFFFF", colorText: "#161616", colorSecondaryText: "rgba(26,26,26,.7)", colorBorder: "#DCDCDC",
          colorDanger: "#D92D20", borderRadius: "20px", buttonBorderRadius: "999px", formBorderRadius: "999px", fontFamily: "Switzer, system-ui, sans-serif", fontSizeBase: "16px",
        } },
      });
      setInstance(current);
    }).catch((e) => {
      if (!canceled) setError(e instanceof Error ? e.message : "We couldn't load the secure payout tools.");
    });
    return () => { canceled = true; controller.abort(); if (current) void current.logout().catch(() => {}); };
    // prepare is a new function on each render; rerun only when these inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, attempt, onboarding, destination]);

  const loadError = ({ error }: { error: { type: string } }) => {
    const type = error?.type;
    setError(type === "authentication_error" ? "Your secure session ended. Retry to continue." :
      type === "api_connection_error" ? "Couldn't reach Stripe. Check your connection and retry." :
      "Stripe couldn't load the form. Retry or open Fittte in a full browser.");
  };

  return (
    <section className="mt-7">
      {!Direct && <><h2 className="text-title3 font-semibold">{needsSetup ? "Set up payouts" : "Manage your money"}</h2>
      <p className="mt-1 text-subhead text-charcoal-60">{needsSetup
        ? "Stripe, our payment partner, verifies your phone, asks for your personal details and bank, then you accept the terms. It takes about two minutes. Stripe may ask for proof of identity later."
        : "See what clients paid, send money to your bank and update your details. Refunds and disputes come out of your balance."}</p></>}
      {challenge ? <PayoutVerification key={userId} userId={userId} onVerified={() => {
        setChallenge(false);
        setError(null);
        setAttempt(n => n + 1);
      }} /> : error ? (
        <div className="mt-3 rounded-[20px] border border-line p-4" role="alert">
          <p className="text-subhead">{error}</p>
          <Button variant="tinted" className="mt-3 w-full" onClick={() => setAttempt((n) => n + 1)}>Retry payout tools</Button>
        </div>
      ) : !instance ? (
        <div className="mt-4" aria-busy="true" aria-label="Loading secure payout tools">
          <div className="mb-4 grid grid-cols-2 gap-2"><Skeleton className="h-[46px] rounded-full" /><Skeleton className="h-[46px] rounded-full" /></div>
          <Skeleton className="h-[160px] w-full rounded-[20px]" />
          <Skeleton className="mt-3 h-[88px] w-full rounded-[20px]" />
        </div>
      ) : (
        <ConnectComponentsProvider connectInstance={instance}>
          {Direct ? <Direct onLoadError={loadError} /> : needsSetup ? (
            <div className="mt-4"><ConnectAccountOnboarding
              collectionOptions={{
                fields: "currently_due",
                futureRequirements: "omit",
                ...(excludedFields.length ? { requirements: { exclude: excludedFields } } : {}),
              }}
              onExit={onExit} onLoadError={loadError} /></div>
          ) : (<>
            <div className="mt-3"><ConnectNotificationBanner onLoadError={loadError} /></div>
            <div className="mb-4 mt-3 grid grid-cols-3 gap-2">
              <Button variant={view === "payments" ? "filled" : "tinted"} aria-pressed={view === "payments"} onClick={() => setView("payments")}>Payments</Button>
              <Button variant={view === "payouts" ? "filled" : "tinted"} aria-pressed={view === "payouts"} onClick={() => setView("payouts")}>Payouts</Button>
              <Button variant={view === "account" ? "filled" : "tinted"} aria-pressed={view === "account"} onClick={() => setView("account")}>Account</Button>
            </div>
            {view === "payments" ? <ConnectPayments onLoadError={loadError} /> : view === "payouts" ? <ConnectPayouts onLoadError={loadError} /> : <ConnectAccountManagement onLoadError={loadError} />}
          </>)}
        </ConnectComponentsProvider>
      )}
    </section>
  );
}

function PayoutVerification({ userId, onVerified }: { userId: string; onVerified: () => void }) {
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = async (send: boolean) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const sb = getSupabase();
      if (!sb) throw new Error();
      const { data: { user } } = await sb.auth.getUser();
      if (!user?.email || user.id !== userId) return setError("Sign in again to verify your email.");
      if (send) {
        const result = await requestEmailCode(sb.auth, user.email);
        if (result.error) return setError("Unable to send a code. Wait a minute and try again.");
        setCode("");
        setSent(true);
        return;
      }
      const result = await verifyEmailCode(sb.auth, user.email, code);
      if (result.error || result.user?.id !== user.id) return setError(result.error || "Sign in again.");
      const session = (await sb.auth.getSession()).data.session;
      if (!session || session.user.id !== user.id) throw new Error();
      onVerified();
    } catch { setError("We couldn't verify your email. Try again."); }
    finally { setBusy(false); }
  };
  return <div className="mt-3 rounded-[20px] border border-line p-4">
    <p className="text-body">{sent ? "Enter the six-digit code we sent to your email." : "Confirm your email to protect your payout details."}</p>
    {sent && <>
      <input className="mt-3 w-full rounded-[16px] border border-line bg-transparent p-3 text-body" aria-label="Email verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
      <Button className="mt-3 w-full" disabled={busy || code.length !== 6} onClick={() => void confirm(false)}>Verify and continue</Button>
    </>}
    <Button variant="tinted" className="mt-3 w-full" disabled={busy} onClick={() => void confirm(true)}>{sent ? "Resend code" : "Send email code"}</Button>
    {error && <p role="alert" className="mt-2 text-subhead">{error}</p>}
  </div>;
}

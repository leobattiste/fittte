"use client";

import { useEffect, useState } from "react";
import { loadConnectAndInitialize, type StripeConnectInstance } from "@stripe/connect-js/pure";
import { ConnectBalances, ConnectDocuments, ConnectAccountManagement, ConnectAccountOnboarding, ConnectComponentsProvider, ConnectNotificationBanner, ConnectPayments, ConnectPayouts } from "@stripe/react-connect-js";
import { getSupabase } from "@/lib/supabase";
import { requestEmailCode, verifyEmailCode } from "@/lib/email-codes";
import { t } from "@/lib/i18n";
import { Button, Skeleton } from "./ui";

/**
 * Stripe Connect embedded components. Account IDs stay on the server; the browser only gets a short-lived
 * account-session secret. Onboarding, payments, payouts and account details all live here. `onboarding`
 * shows the onboarding flow until the account can take card payments; the payout account is created first
 * if the barber doesn't have one yet.
 */
const destinations = { notification_banner: ConnectNotificationBanner, account_management: ConnectAccountManagement, payouts: ConnectPayouts, payments: ConnectPayments, balances: ConnectBalances, documents: ConnectDocuments };

type Props = { destination?: keyof typeof destinations; userId: string; onboarding: boolean; onExit: () => void };
/** Stripe's forms in the site's colors, light or dark like the device. */
const payoutLook = () => {
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  return { overlays: "dialog" as const, variables: {
    ...(dark
      ? { colorPrimary: "#EFEFEF", buttonPrimaryColorText: "#191919", colorBackground: "#202020", colorText: "#EFEFEF", colorSecondaryText: "#9F9F9F", colorBorder: "#333333", colorDanger: "#FF6961", offsetBackgroundColor: "#2A2A2A", formBackgroundColor: "#2A2A2A", buttonSecondaryColorBackground: "#2A2A2A", buttonSecondaryColorText: "#EFEFEF", actionPrimaryColorText: "#79A9EB" }
      : { colorPrimary: "#191919", colorBackground: "#FFFFFF", colorText: "#191919", colorSecondaryText: "#656565", colorBorder: "#E2E2E2", colorDanger: "#B42318" }),
    borderRadius: "20px", buttonBorderRadius: "999px", formBorderRadius: "16px", fontFamily: "-apple-system, system-ui, sans-serif", fontSizeBase: "16px",
  } };
};

export function StripePayouts({ userId, onboarding, onExit, destination }: Props) {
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
      if (!session || session.user.id !== userId) throw new Error(t("Your session changed. Sign in again to continue."));
      const token = session.access_token;
      const res = await fetch(destination ? `/api/stripe/account-session?destination=${destination}` : onboarding ? "/api/stripe/account-session?view=onboarding" : "/api/stripe/account-session", {
        signal: controller.signal, method: "POST", headers: { Authorization: `Bearer ${token}` },
      });
      if (!canceled) setChallenge(res.status === 428);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.clientSecret !== "string" || typeof body.publishableKey !== "string") {
        throw new Error(body.error ?? t("We couldn't open the secure payout tools. Please try again."));
      }
      return body as { excludedFields?: string[]; onboarding?: boolean; clientSecret: string; publishableKey: string };
    };
    /** Create the payout account if needed (the existing one is reused). */
    const ensureAccount = async () => {
      if (!onboarding || destination) return;
      const session = (await getSupabase()?.auth.getSession())?.data.session;
      if (!session || session.user.id !== userId) throw new Error(t("Your session changed. Sign in again to continue."));
      const res = await fetch("/api/stripe/connect", { signal: controller.signal, method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? t("We couldn't set up your payout account. Please try again."));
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
          if (canceled) throw new Error(t("Payout session closed"));
          if (initialSecret) { const secret = initialSecret; initialSecret = null; return secret; }
          try {
            const next = await createSession();
            if (next.onboarding !== first.onboarding || JSON.stringify(next.excludedFields) !== JSON.stringify(first.excludedFields)) {
              if (!canceled) setAttempt(n => n + 1);
              throw new Error(t("Payout status changed. Refreshing…"));
            }
            return next.clientSecret;
          }
          catch (e) {
            if (!canceled) setError(e instanceof Error ? e.message : t("Your secure payout session needs to be reopened."));
            throw e;
          }
        },
        appearance: payoutLook(),
      });
      setInstance(current);
    }).catch((e) => {
      if (!canceled) setError(e instanceof Error ? e.message : t("We couldn't load the secure payout tools."));
    });
    const mode = window.matchMedia("(prefers-color-scheme: dark)");
    const restyle = () => current?.update({ appearance: payoutLook() });
    mode.addEventListener("change", restyle);
    return () => { canceled = true; mode.removeEventListener("change", restyle); controller.abort(); if (current) void current.logout().catch(() => {}); };
  }, [userId, attempt, onboarding, destination]);

  const loadError = ({ error }: { error: { type: string } }) => {
    const type = error?.type;
    setError(type === "authentication_error" ? t("Your secure session ended. Retry to continue.") :
      type === "api_connection_error" ? t("Couldn't reach Stripe. Check your connection and retry.") :
      t("Stripe couldn't load the form. Retry or open this page in a full browser."));
  };

  return (
    <section className="mt-7">
      {!Direct && <><h2 className="text-title3 font-semibold">{needsSetup ? t("Set up payouts") : t("Manage your money")}</h2>
      <p className="mt-1 text-subhead text-muted">{needsSetup
        ? t("Stripe, our payment partner, verifies your phone, asks for your personal details and bank, then you accept the terms. It takes about two minutes. Stripe may ask for proof of identity later.")
        : t("See your deposits, send money to your bank and update your details. Refunds and disputes come out of your balance.")}</p></>}
      {challenge ? <PayoutVerification key={userId} userId={userId} onVerified={() => {
        setChallenge(false);
        setError(null);
        setAttempt(n => n + 1);
      }} /> : error ? (
        <div className="mt-3 card p-4" role="alert">
          <p className="text-subhead">{error}</p>
          <Button variant="tinted" className="mt-3 w-full" onClick={() => setAttempt((n) => n + 1)}>{t("Retry payout tools")}</Button>
        </div>
      ) : !instance ? (
        <div className="mt-4" aria-busy="true" aria-label={t("Loading secure payout tools")}>
          <div className="mb-4 grid grid-cols-2 gap-2"><Skeleton className="h-[46px]" /><Skeleton className="h-[46px]" /></div>
          <Skeleton className="h-[160px] w-full rounded-card" />
          <Skeleton className="mt-3 h-[88px] w-full rounded-card" />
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
              <Button variant={view === "payments" ? "filled" : "tinted"} aria-pressed={view === "payments"} onClick={() => setView("payments")}>{t("Payments")}</Button>
              <Button variant={view === "payouts" ? "filled" : "tinted"} aria-pressed={view === "payouts"} onClick={() => setView("payouts")}>{t("Payouts")}</Button>
              <Button variant={view === "account" ? "filled" : "tinted"} aria-pressed={view === "account"} onClick={() => setView("account")}>{t("Account")}</Button>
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
      if (!user?.email || user.id !== userId) return setError(t("Sign in again to verify your email."));
      if (send) {
        const result = await requestEmailCode(sb.auth, user.email);
        if (result.error) return setError(t("Unable to send a code. Wait a minute and try again."));
        setCode("");
        setSent(true);
        return;
      }
      const result = await verifyEmailCode(sb.auth, user.email, code);
      if (result.error || result.user?.id !== user.id) return setError(result.error || t("Sign in again."));
      const session = (await sb.auth.getSession()).data.session;
      if (!session || session.user.id !== user.id) throw new Error();
      onVerified();
    } catch { setError(t("We couldn't verify your email. Try again.")); }
    finally { setBusy(false); }
  };
  return <div className="mt-3 card p-4">
    <p className="text-body">{sent ? t("Enter the six-digit code we sent to your email.") : t("Confirm your email to protect your payout details.")}</p>
    {sent && <>
      <input className="field mt-3" aria-label={t("Email verification code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
      <Button className="mt-3 w-full" disabled={busy || code.length !== 6} onClick={() => void confirm(false)}>{t("Verify and continue")}</Button>
    </>}
    <Button variant="tinted" className="mt-3 w-full" disabled={busy} onClick={() => void confirm(true)}>{sent ? t("Resend code") : t("Send email code")}</Button>
    {error && <p role="alert" className="mt-2 text-subhead">{t(error)}</p>}
  </div>;
}

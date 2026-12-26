"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { barberCta } from "@/lib/links";
import { t } from "@/lib/i18n";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { Button, NavBar, Skeleton, Row } from "@/components/ui";
import type { PayoutSummary } from "@/lib/types";

const StripePayouts = dynamic(() => import("@/components/stripe-payouts").then((m) => m.StripePayouts), { ssr: false });
const formatMoney = (cents: number, currency = "usd") => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
const date = (seconds: number) => new Date(seconds * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const payoutStatus: Record<string, string> = { pending: "Pending", in_transit: "On its way", paid: "Paid out", failed: "Failed", canceled: "Canceled" };
const accountStatus: Record<PayoutSummary["status"], string> = { not_connected: "Set up payouts", restricted: "Action needed", pending: "Verification in progress", ready: "Payouts enabled" };

export default function PayoutsPage() {
  const { session, me, ready, signedIn } = useApp();
  const router = useRouter();
  const requestId = useRef(0);
  const [summary, setSummary] = useState<PayoutSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = Boolean(me.barber && me.barber !== "removed");
  const accessToken = session?.access_token;

  useEffect(() => {
    if (ready && !signedIn) router.replace("/sign-in?next=%2Fdashboard%2Fpayouts");
  }, [ready, signedIn, router]);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    if (!accessToken || !allowed) return;
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/stripe/payouts", { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "We couldn't load your payout details. Please try again.");
      if (request === requestId.current) setSummary(body as PayoutSummary);
    } catch (e) { if (request === requestId.current) setError(e instanceof Error ? e.message : "We couldn't load your payout details."); }
    finally { if (request === requestId.current) setRefreshing(false); }
  }, [accessToken, allowed]);

  useEffect(() => {
    setSummary(null);
    setError(null);
    const requests = requestId;
    return () => { ++requests.current; };
  }, [session?.user.id]);
  useEffect(() => { if (ready && signedIn) void refresh(); }, [ready, signedIn, refresh]);
  useEffect(() => {
    if (!ready || !signedIn) return;
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [ready, signedIn, refresh]);


  if (!ready || !signedIn) return <><NavBar title={t("Payouts")} /><div className="px-4 pt-3"><PayoutSkeleton /></div></>;
  if (!allowed) return <><NavBar title={t("Payouts")} /><div className="px-4"><p className="text-body text-muted">{t("You can set up payouts once you start your barber application.")}</p><Link href="/apply" className="mt-4 inline-block text-body underline underline-offset-4">{barberCta(me)}</Link></div></>;

  return (
    <>
      <NavBar title={t("Payouts")} />
      <div className="px-4 pb-8 pt-3">
        {error && <div className="mb-4 card p-4" role="alert"><p className="text-subhead">{error}</p><Button variant="tinted" className="mt-3 w-full" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? t("One moment…") : t("Try again")}</Button></div>}
        {!summary && !error && <PayoutSkeleton />}
        {summary && (
          <>
            {summary.configured && summary.livemode === false && <p className="mb-3 text-footnote text-muted">{t("Test mode: these are example funds. No real money is charged or paid out.")}</p>}
            {!summary.configured ? (
              <div className="card p-4"><h2 className="text-title3 font-semibold">{t("Payouts aren't available yet")}</h2><p className="mt-2 text-subhead text-muted">{t("Please check back later.")}</p></div>
            ) : !summary.connected ? (
              session && <StripePayouts key={session.user.id} userId={session.user.id} onboarding onExit={() => void refresh()} />
            ) : (
              <>
                <section className="card p-4">
                  <h2 className="text-title3 font-semibold">{t(accountStatus[summary.status])}</h2>
                  {!summary.payoutsEnabled && <p className="mt-2 text-subhead text-muted">{!summary.bank ? t("Add your bank account below to receive direct deposits.") : summary.requirementsDue ? t("More information is needed before you can withdraw. Complete your setup below.") : t("Your account is being reviewed. Withdrawals will be available when verification is complete.")}</p>}
                  <dl className="mt-4 grid grid-cols-2 gap-4">
                    <div><dt className="text-subhead text-muted">{t("Available to withdraw")}</dt><dd className="mt-1 text-title1 font-bold tabular-nums text-money">{formatMoney(summary.balance.availableCents, summary.currency)}</dd></div>
                    <div><dt className="text-subhead text-muted">{t("Pending")}</dt><dd className="mt-1 text-title1 font-semibold tabular-nums">{formatMoney(summary.balance.pendingCents, summary.currency)}</dd></div>
                  </dl>
                  <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-subhead">
                    {summary.bank && <div className="flex justify-between gap-3"><dt className="text-muted">{t("Bank account")}</dt><dd>{summary.bank.bankName || t("Bank account")} ···· {summary.bank.last4}</dd></div>}
                    <div className="flex justify-between gap-3"><dt className="text-muted">{t("Deposit schedule")}</dt><dd >{t({ manual: "When you withdraw", daily: "Every day", weekly: "Every week", monthly: "Every month" }[summary.payoutSchedule.interval] ?? summary.payoutSchedule.interval)}</dd></div>
                  </dl>
                </section>
                <p className="mt-2 px-1 text-footnote text-muted">{t("Stripe's processing fee (2.9% + 30¢) comes out of each deposit. Pending deposits are still settling; refunds and disputes may affect your balance.")}</p>

                {session && (!summary.chargesEnabled || summary.requirementsDue || !summary.bank) && <StripePayouts key={session.user.id} userId={session.user.id} onboarding onExit={() => void refresh()} />}
                <div className="group-list mt-5">
                  {[
                    { section: "payouts", title: "Withdraw funds", detail: "Withdrawal and deposit schedule" },
                    { section: "payments", title: "Transaction history", detail: "Deposits, refunds and disputes" },
                    { section: "account_management", title: "Bank and personal information", detail: "Manage your deposit and verification details" },
                    { section: "documents", title: "Tax documents", detail: "View available financial documents" },
                    { section: "balances", title: "Balance details", detail: "Review available and pending funds" },
                    { section: "notification_banner", title: "Account notices", detail: "Check verification and account updates" },
                  ].map(item => <Row key={item.section} label={t(item.title)} sub={t(item.detail)} href={"/dashboard/payouts/" + item.section} />)}
                </div>

                <section className="mt-7">
                  <h2 className="px-4 text-subhead text-muted">{t("Withdrawal history")}</h2>
                  {summary.payouts.length ? <ul className="group-list mt-2">{summary.payouts.map((p) => (
                    <li key={p.id} className="p-4">
                      <div className="flex justify-between gap-3"><span className="text-body font-semibold tabular-nums">{formatMoney(p.amountCents, p.currency)}</span><span className="text-subhead">{t(payoutStatus[p.status] ?? p.status)}</span></div>
                      <p className="mt-1 text-footnote text-muted">{(p.status === "in_transit" || p.status === "pending") && p.arrivalDate ? t("Expected {date}", { date: date(p.arrivalDate) }) : t("Sent {date}", { date: date(p.createdAt) })}</p>
                    </li>
                  ))}</ul> : <p className="mt-2 text-subhead text-muted">{t("No withdrawals yet. Deposits to your bank will appear here.")}</p>}
                  <p className="mt-3 text-footnote text-muted">{t("A payout marked “On its way” is still traveling to your bank. Arrival estimates can change.")}</p>
                </section>

              </>
            )}
            {<Button className="mt-5 w-full" variant="tinted" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? t("One moment…") : t("Refresh")}</Button>}
          </>
        )}
      </div>
    </>
  );
}

function PayoutSkeleton() {
  return (
    <div aria-busy="true" aria-label={t("Loading payout details")}>
      <div className="card p-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-5 h-4 w-32" />
        <Skeleton className="mt-2 h-9 w-36" />
        <Skeleton className="mt-5 h-4 w-32" />
        <Skeleton className="mt-2 h-6 w-24" />
        <Skeleton className="mt-5 h-12 w-full" />
      </div>
      <Skeleton className="mt-7 h-6 w-48" />
      <Skeleton className="mt-3 h-[88px] w-full rounded-card" />
    </div>
  );
}

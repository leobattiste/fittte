"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { partnerCta } from "@/lib/links";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { Button, NavBar, Skeleton } from "@/components/ui";
import type { PayoutSummary } from "@/lib/types";

const StripePayouts = dynamic(() => import("@/components/stripe-payouts").then((m) => m.StripePayouts), { ssr: false });
const formatMoney = (cents: number, currency = "usd") => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
const date = (seconds: number) => new Date(seconds * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const payoutStatus: Record<string, string> = { pending: "Pending", in_transit: "On its way", paid: "Paid out", failed: "Failed", canceled: "Canceled" };
const accountStatus: Record<PayoutSummary["status"], string> = { not_connected: "Set up payouts", restricted: "Action needed", pending: "Verification in progress", ready: "Payouts enabled" };

const PREVIEW: PayoutSummary = {
  platformManaged: true, configured: false, connected: true, livemode: false, chargesEnabled: false, payoutsEnabled: false,
  requirementsDue: false, status: "ready", currency: "usd", balance: { availableCents: 8412, pendingCents: 2500 },
  payoutSchedule: { interval: "manual" }, bank: { bankName: "Example bank", last4: "0000" },
  payouts: [{ id: "preview-payout", amountCents: 4000, currency: "usd", status: "paid", arrivalDate: 1796688000, createdAt: 1796428800 }],
};

export default function PayoutsPage() {
  const { mode, session, me, hydrated, loading, signedIn, connectPayouts } = useApp();
  const router = useRouter();
  const requestId = useRef(0);
  const [summary, setSummary] = useState<PayoutSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const preview = mode === "preview";
  const accessToken = session?.access_token;

  useEffect(() => {
    if (hydrated && !loading && !signedIn) router.replace("/sign-in?next=%2Fdashboard%2Fpayouts");
  }, [hydrated, loading, signedIn, router]);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    if (preview) { setSummary(PREVIEW); return; }
    if (!accessToken || !me.partner) return;
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/stripe/payouts", { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "We couldn't load your payout details. Please try again.");
      if (request === requestId.current) setSummary(body as PayoutSummary);
    } catch (e) { if (request === requestId.current) setError(e instanceof Error ? e.message : "We couldn't load your payout details."); }
    finally { if (request === requestId.current) setRefreshing(false); }
  }, [preview, accessToken, me.partner]);

  useEffect(() => {
    setSummary(null);
    setError(null);
    return () => { ++requestId.current; };
  }, [session?.user.id]);
  useEffect(() => { if (hydrated && !loading && signedIn) void refresh(); }, [hydrated, loading, signedIn, refresh]);
  useEffect(() => {
    if (preview || !hydrated || loading || !signedIn) return;
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [preview, hydrated, loading, signedIn, refresh]);

  const setup = async () => {
    setSettingUp(true);
    try { await connectPayouts(); await refresh(); }
    finally { setSettingUp(false); }
  };

  if (!hydrated || loading || !signedIn) return <><NavBar title="Earnings" /><div className="px-4 pt-3"><PayoutSkeleton /></div></>;
  if (!preview && !me.partner) return <><NavBar title="Payouts" /><div className="px-4"><p className="text-body text-charcoal-60">Payouts are set up as part of the partner application.</p><Link href="/dashboard" className="mt-4 inline-block text-body underline underline-offset-4">{partnerCta(me)}</Link></div></>;

  return (
    <>
      <NavBar title="Payouts" />
      <div className="px-4 pb-8 pt-3">
        {preview && <p className="mb-3 text-footnote text-charcoal-60">Preview: these balances and bank details are examples. No money can be withdrawn.</p>}
        {error && <div className="mb-4 rounded-[20px] border border-line p-4" role="alert"><p className="text-subhead">{error}</p><Button variant="tinted" className="mt-3 w-full" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "Refreshing…" : "Retry"}</Button></div>}
        {!summary && !error && <PayoutSkeleton />}
        {summary && (
          <>
            {!preview && summary.configured && summary.livemode === false && <p className="mb-3 text-footnote text-charcoal-60">Test mode: these are example funds. No real money is charged or paid out.</p>}
            {!preview && !summary.configured ? (
              <div className="rounded-[20px] border border-line p-4"><h2 className="text-title3 font-semibold">Payouts aren't available yet</h2><p className="mt-2 text-subhead text-charcoal-60">Please check back later.</p></div>
            ) : !summary.connected && !preview ? (
              <div className="rounded-[20px] border border-line p-4"><h2 className="text-title3 font-semibold">Set up direct deposit</h2><p className="mt-2 text-subhead text-charcoal-60">Receive your earnings in your bank account. You can sign up as an individual without registering a company.</p><Button className="mt-4 w-full" disabled={settingUp} onClick={() => void setup()}>{settingUp ? "Starting…" : "Get started"}</Button></div>
            ) : (
              <>
                <section className="rounded-[20px] border border-line p-4">
                  <h2 className="text-title3 font-semibold">{preview ? "Example balance" : accountStatus[summary.status]}</h2>
                  {!preview && !summary.payoutsEnabled && <p className="mt-2 text-subhead text-charcoal-60">{!summary.bank ? "Add your bank account below to receive direct deposits." : summary.requirementsDue ? "More information is needed before you can withdraw. Complete your setup below." : "Your account is being reviewed. Withdrawals will be available when verification is complete."}</p>}
                  <dl className="mt-4 grid grid-cols-2 gap-4">
                    <div><dt className="text-charcoal-60 text-headline">Available to withdraw</dt><dd className="mt-1 text-title1 font-bold tabular-nums text-money">{formatMoney(summary.balance.availableCents, summary.currency)}</dd></div>
                    <div><dt className="text-charcoal-60 text-headline">Pending earnings</dt><dd className="mt-1 text-title1 font-semibold tabular-nums">{formatMoney(summary.balance.pendingCents, summary.currency)}</dd></div>
                  </dl>
                  <dl className="mt-4 flex flex-col gap-2 border-t border-line pt-4 text-subhead">
                    {summary.bank && <div className="flex justify-between gap-3"><dt className="text-charcoal-60">Bank account</dt><dd>{summary.bank.bankName || "Bank account"} ···· {summary.bank.last4}</dd></div>}
                    <div className="flex justify-between gap-3"><dt className="text-charcoal-60">Deposit schedule</dt><dd className="capitalize">{summary.payoutSchedule.interval}</dd></div>
                  </dl>
                </section>
                <p className="mt-2 px-1 text-footnote text-charcoal-60">{summary.platformManaged ? "Fittte covers card processing fees. Pending earnings are still settling; refunds and disputes may affect your balance." : "Pending earnings are still settling. Processing fees, refunds and disputes may affect your balance."}</p>

                {!preview && session && (!summary.chargesEnabled || summary.requirementsDue || !summary.bank) && <StripePayouts key={session.user.id} userId={session.user.id} onboarding onExit={() => void refresh()} />}
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {[
                    { section: "payouts", title: "Withdraw funds", detail: "Withdrawal and deposit schedule" },
                    { section: "payments", title: "Transaction history", detail: "Client payments, refunds and disputes" },
                    { section: "account_management", title: "Bank and personal information", detail: "Manage your deposit and verification details" },
                    { section: "documents", title: "Tax documents", detail: "View available financial documents" },
                    { section: "balances", title: "Balance details", detail: "Review available and pending funds" },
                    { section: "notification_banner", title: "Account notices", detail: "Check verification and account updates" },
                  ].map(item => preview ? (
                    <div key={item.section} className="rounded-[20px] border border-line p-4">
                      <p className="text-headline">{item.title}</p><p className="mt-1 text-subhead text-charcoal-60">{item.detail}</p>
                    </div>
                  ) : <Link key={item.section} href={"/dashboard/payouts/" + item.section} className="pressable flex items-center justify-between gap-3 rounded-[20px] border border-line p-4">
                    <div><p className="text-headline">{item.title}</p><p className="mt-1 text-subhead text-charcoal-60">{item.detail}</p></div><span aria-hidden>›</span>
                  </Link>)}
                </div>

                <section className="mt-7">
                  <h2 className="text-title3 font-semibold">Withdrawal history</h2>
                  {summary.payouts.length ? <ul className="mt-3 flex flex-col gap-2.5">{summary.payouts.map((p) => (
                    <li key={p.id} className="rounded-[20px] border border-line p-4">
                      <div className="flex justify-between gap-3"><span className="text-body font-semibold tabular-nums">{formatMoney(p.amountCents, p.currency)}</span><span className="text-subhead">{payoutStatus[p.status] ?? p.status}</span></div>
                      <p className="mt-1 text-footnote text-charcoal-60">{(p.status === "in_transit" || p.status === "pending") && p.arrivalDate ? `Estimated arrival ${date(p.arrivalDate)}` : `Created ${date(p.createdAt)}`}</p>
                    </li>
                  ))}</ul> : <p className="mt-2 text-subhead text-charcoal-60">No withdrawals yet. Deposits to your bank will appear here.</p>}
                  <p className="mt-3 text-footnote text-charcoal-60">A payout marked “On its way” is still traveling to your bank. Arrival estimates can change.</p>
                </section>

              </>
            )}
            {!preview && <Button className="mt-5 w-full" variant="tinted" disabled={refreshing} onClick={() => void refresh()}>{refreshing ? "Refreshing…" : "Refresh earnings"}</Button>}
          </>
        )}
      </div>
    </>
  );
}

function PayoutSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading payout details">
      <div className="rounded-[20px] border border-line p-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-5 h-4 w-32" />
        <Skeleton className="mt-2 h-9 w-36" />
        <Skeleton className="mt-5 h-4 w-32" />
        <Skeleton className="mt-2 h-6 w-24" />
        <Skeleton className="mt-5 h-12 w-full" />
      </div>
      <Skeleton className="mt-7 h-6 w-48" />
      <Skeleton className="mt-3 h-[88px] w-full rounded-[20px]" />
    </div>
  );
}

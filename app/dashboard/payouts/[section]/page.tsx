"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { NavBar } from "@/components/ui";
import { StripePayouts } from "@/components/stripe-payouts";

const titles = { notification_banner: "Notifications", account_management: "Bank and personal information", payouts: "Withdraw funds", payments: "Transaction history", balances: "Balance details", documents: "Tax documents" };
export default function EarningsSection() {
  const { section } = useParams<{section: string}>();
  const router = useRouter();
  const { hydrated, loading, signedIn, session, me, mode } = useApp();
  const valid = Object.prototype.hasOwnProperty.call(titles, section);
  useEffect(() => {
    if (!valid) router.replace("/dashboard/payouts");
    else if (hydrated && !loading && !signedIn) router.replace("/sign-in?next=" + encodeURIComponent("/dashboard/payouts/" + section));
  }, [section, valid, hydrated, loading, signedIn, router]);
  if (!valid || !hydrated || loading || !signedIn || !session?.access_token) return <NavBar title="Payouts" />;
  if (!me.partner || mode === "preview") return <><NavBar title="Earnings" /><div className="px-4"><p className="text-body text-charcoal-60">These tools are available to partners on their live account.</p><Link className="mt-3 inline-block underline" href="/dashboard">Go to dashboard</Link></div></>;
  const destination = section as keyof typeof titles;
  return <><NavBar title={titles[destination]} /><div className="mx-auto max-w-3xl px-4 pb-10">
    <Link href="/dashboard/payouts" className="mt-2 inline-block text-body underline underline-offset-4">All earnings</Link>
    <StripePayouts key={section} destination={destination} userId={session.user.id} onboarding={false} onExit={() => router.push("/dashboard/payouts")} />
  </div></>;
}

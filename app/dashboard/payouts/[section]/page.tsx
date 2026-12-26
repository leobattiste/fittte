"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { NavBar } from "@/components/ui";
import { StripePayouts } from "@/components/stripe-payouts";

const titles = { notification_banner: "Notifications", account_management: "Bank and personal information", payouts: "Withdraw funds", payments: "Transaction history", balances: "Balance details", documents: "Tax documents" };
export default function EarningsSection() {
  const { section } = useParams<{section: string}>();
  const router = useRouter();
  const { ready, signedIn, session, me } = useApp();
  const valid = Object.prototype.hasOwnProperty.call(titles, section);
  useEffect(() => {
    if (!valid) router.replace("/dashboard/payouts");
    else if (ready && !signedIn) router.replace("/sign-in?next=" + encodeURIComponent("/dashboard/payouts/" + section));
  }, [section, valid, ready, signedIn, router]);
  if (!valid || !ready || !signedIn || !session?.access_token) return <NavBar title={t("Payouts")} />;
  if (!me.barber) return <><NavBar title={t("Payouts")} /><div className="px-4"><Link className="underline" href="/apply">{t("Join as a barber")}</Link></div></>;
  const destination = section as keyof typeof titles;
  return <><NavBar title={t(titles[destination])} /><div className="mx-auto max-w-3xl px-4 pb-10">
    <Link href="/dashboard/payouts" className="mt-2 inline-block text-body underline underline-offset-4">{t("All payouts")}</Link>
    <StripePayouts key={section} destination={destination} userId={session.user.id} onboarding={false} onExit={() => router.push("/dashboard/payouts")} />
  </div></>;
}

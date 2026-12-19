"use client";
import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { NavBar } from "@/components/ui";
import { StripePayouts } from "@/components/stripe-payouts";

const titles = { notification_banner: "Notifications", account_management: "Account management", payouts: "Payouts", payments: "Payments", balances: "Balance", documents: "Documents" };
export default function StripeDestination() {
  const { section } = useParams<{section: string}>();
  const router = useRouter();
  const { hydrated, loading, signedIn, session } = useApp();
  const valid = Object.prototype.hasOwnProperty.call(titles, section);
  useEffect(() => {
    if (!valid) router.replace("/dashboard/payouts");
    else if (hydrated && !loading && !signedIn) router.replace("/sign-in?next=" + encodeURIComponent("/dashboard/payouts/" + section));
  }, [section, valid, hydrated, loading, signedIn, router]);
  if (!valid || !hydrated || loading || !signedIn || !session?.access_token) return <NavBar title="Payouts" />;
  const destination = section as keyof typeof titles;
  return <><NavBar title={titles[destination]} /><div className="mx-auto max-w-3xl px-4 pb-10">
    <StripePayouts key={section} destination={destination} accessToken={session.access_token} onboarding={false} onExit={() => router.push("/dashboard/payouts")} />
  </div></>;
}

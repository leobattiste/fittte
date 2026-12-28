"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DeleteAccountSheet } from "@/components/delete-account";
import { Bank, Bell, Bookmark, Calendar, CaretRight, Card, Eye, FileText, Gauge, Info, Question, Scissors, Share, Shield, SignOut, Sliders, Stack, Star, Storefront, Swap, Trash, UserCircle, Wallet, CheckCircle } from "@/components/icons";
import { Avatar, Button, Empty, Group, Row, Skeleton } from "@/components/ui";
import { t } from "@/lib/i18n";
import { barberCta, isBarber } from "@/lib/links";
import { setClientMode, useClientMode } from "@/lib/mode";
import { appStoreLink } from "@/lib/settings-links";
import { NAME, SITE } from "@/lib/site";
import { useApp } from "@/lib/store";

/** You, then every setting. Each line opens its own page (components/settings.tsx), so this one stays short. */
export default function Profile() {
  const { me, ready, signedIn, signOut, showToast } = useApp(), router = useRouter(), client = useClientMode(), barber = isBarber(me);
  const [ask, setAsk] = useState(false), [store, setStore] = useState<string | null>(null);
  useEffect(() => { void appStoreLink().then(setStore).catch(() => {}); }, []);
  const icon = "h-6 w-6";
  const row = (I: typeof Bell, label: string, href: string, sub?: string) => <Row icon={<I className={icon} />} label={t(label)} sub={sub} href={href} />;
  const share = () => { if (navigator.share) void navigator.share({ title: NAME, url: SITE }).catch(() => {}); else void navigator.clipboard.writeText(SITE).then(() => showToast(t("Link copied"))).catch(() => showToast(SITE)); };
  const join = <Row icon={<Scissors className={icon} />} label={barberCta(me)} sub={me.barber === "draft" ? t("Pick up where you left off.") : t("Your own page with your cuts, prices and hours.")} href="/apply" />;
  const more = <Group header={t("More")}>
    {row(Question, "Support", signedIn ? "/settings/support" : "/help", t("Help, contact and feedback"))}{row(FileText, "Legal", "/settings/legal", t("Terms, privacy and community guidelines"))}{row(Info, "About", "/settings/about", t("About Haircutte and safety"))}
    <Row icon={<Share className={icon} />} label={t("Share {name}", { name: NAME })} onClick={share} chevron />
    {store && <a href={`${store}${store.includes("?") ? "&" : "?"}action=write-review`} target="_blank" rel="noopener noreferrer" className="block"><Row icon={<Star className={icon} />} label={t("Rate the app")} chevron /></a>}
  </Group>;
  if (!ready) return <div className="px-4 pt-3"><Skeleton className="h-[104px]" /><Skeleton className="mt-7 h-[212px]" /></div>;
  if (!signedIn) return <>
    <Empty title={t("Your profile lives here")} text={t("Book barbers, message them and keep your favorites.")} action={<Button onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{t("Sign in or create account")}</Button>} />
    <Group>{join}{row(Sliders, "Preferences", "/settings/preferences", t("Appearance, language and distance"))}</Group>{more}
  </>;
  return (
    <>
      <div className="px-4 pt-3"><Link href="/settings/personal" className="panel pressable flex w-full items-center gap-4 p-4">
        <Avatar person={me} size={72} />
        <span className="min-w-0 flex-1"><span className="block truncate text-title3">{me.name || t("Your profile")}</span><span className="block truncate text-subhead text-muted">{me.username ? `@${me.username} · ` : ""}{t("Edit profile")}</span></span>
        <CaretRight className="h-5 w-5 shrink-0 text-faint" />
      </Link></div>
      <Group>{row(Bookmark, "Bookmarks", "/profile/saved", t("Barbers you've saved"))}{barber && !client && row(Calendar, "Your own bookings", "/appointments", t("Appointments you made with other barbers"))}{!barber && join}</Group>
      <Group header={t("Settings")}>
        {row(UserCircle, "Account", "/settings/account", t("Personal details, sign-in and security"))}{row(Sliders, "Preferences", "/settings/preferences", t("Appearance, language and distance"))}{row(Bell, "Notifications", "/settings/notifications", t("Booking updates, messages and offers"))}
        {row(Shield, "Privacy", "/settings/privacy", t("Profile visibility, message requests and blocked accounts"))}{row(Card, "Payments", "/settings/payments", t("Saved cards, gift cards and receipts"))}{row(Stack, "Integrations", "/settings/integrations", t("Calendars and Apple Wallet"))}
      </Group>
      {barber && <Group header={t("For barbers")}>
        {row(Storefront, "Business", "/settings/business", t("Your profile, services, portfolio and hours"))}{row(Calendar, "Booking preferences", "/settings/booking", t("Booking approval, deposits and payment options"))}{row(CheckCircle, "Appointment policies", "/settings/policies", t("Cancellations, rescheduling and missed visits"))}{row(Eye, "Listing", "/settings/listing", t("Page visibility and new bookings"))}
        {row(Bank, "Payouts", "/dashboard/payouts", t("Bank account and payout schedule"))}{row(Wallet, "Membership", "/dashboard/plan", t("Your plan, billing and cancellation"))}{row(Scissors, "Professional tools", "/settings/tools", t("Your website, booking link and marketing tools"))}
        <Row icon={<Swap className={icon} />} label={client ? t("Switch to barber mode") : t("Switch to customer mode")} onClick={() => { setClientMode(!client); showToast(client ? t("Barber mode") : t("Customer mode")); router.push(client ? "/dashboard" : "/barbers"); }} />
      </Group>}
      {more}
      {me.isAdmin && <Group><Row icon={<Gauge className={icon} />} label="Admin" href="/admin" /></Group>}
      <Group><Row destructive icon={<SignOut className={icon} />} label={t("Log out")} onClick={() => void signOut().then(() => { setClientMode(false); showToast(t("Signed out")); router.push("/barbers"); })} /><Row destructive icon={<Trash className={icon} />} label={t("Delete account")} onClick={() => setAsk(true)} /></Group>
      <DeleteAccountSheet open={ask} onClose={() => setAsk(false)} />
    </>
  );
}

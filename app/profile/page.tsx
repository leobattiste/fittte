"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { EditProfileSheet } from "@/components/edit-profile-sheet";
import { Bell, Bookmark, CalendarDays, ChevronRight, FileText, Gauge, Languages, LifeBuoy, Lock, LogOut, Mail, MessageCircle, Scissors, ScrollText, ShieldCheck, SlidersHorizontal, Trash2, UserCircle, Users } from "@/components/hi";
import { Avatar, Button, Empty, Group, Row, Sheet, Skeleton } from "@/components/ui";
import { LANGS, t } from "@/lib/i18n";
import { barberCta, isBarber, profileHref } from "@/lib/links";
import { SUPPORT_EMAIL } from "@/lib/site";
import { useApp } from "@/lib/store";

export default function Page() { return <Suspense><Profile /></Suspense>; }

/** You: your details, your barber page or how to get one, every setting, then help and legal. */
function Profile() {
  const { me, ready, signedIn, lang, changeLang, signOut, showToast, deleteAccount } = useApp();
  const params = useSearchParams(), router = useRouter();
  const [sheet, setSheet] = useState<null | "edit" | "lang" | "delete">(null), [typed, setTyped] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (params.get("edit") === "1") { setSheet("edit"); router.replace("/profile"); } }, [params, router]);
  const icon = "h-6 w-6", word = t("DELETE");
  const language = <Row icon={<Languages className={icon} />} label={t("Language")} detail={LANGS.find(([k]) => k === lang)?.[1]} onClick={() => setSheet("lang")} chevron />;
  const join = <Row icon={<Scissors className={icon} />} label={barberCta(me)} sub={t("Your own page with your cuts, prices and hours.")} href="/apply" />;
  return (
    <>
      {!ready ? <div className="px-4 pt-3"><Skeleton className="h-[104px]" /><Skeleton className="mt-7 h-[212px]" /></div> : !signedIn ? <>
        <Empty title={t("Your profile lives here")} text={t("Book barbers, message them and keep your favorites.")} action={<Button onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{t("Sign in or create account")}</Button>} />
        <Group>{join}{language}</Group>
      </> : <>
        <div className="px-4 pt-3"><button type="button" onClick={() => setSheet("edit")} className="panel pressable flex w-full items-center gap-4 p-4 text-left">
          <Avatar person={me} size={72} />
          <span className="min-w-0 flex-1"><span className="block truncate text-title3">{me.name || t("Your profile")}</span><span className="block truncate text-subhead text-muted">{me.username ? `@${me.username}` : me.email}</span><span className="block text-subhead text-muted">{t("Edit profile")}</span></span>
          <ChevronRight className="h-5 w-5 shrink-0 text-faint" />
        </button></div>
        {isBarber(me) ? <Group header={t("Your barber page")}>
          <Row icon={<UserCircle className={icon} />} label={t("See your page")} href={profileHref(me)} />
          <Row icon={<SlidersHorizontal className={icon} />} label={t("Edit your page")} href="/dashboard?tab=setup" />
          <Row icon={<CalendarDays className={icon} />} label={t("Your own bookings")} sub={t("Appointments you made with other barbers")} href="/appointments" />
          <Row icon={<Bookmark className={icon} />} label={t("Saved barbers")} href="/profile/saved" />
        </Group> : <Group><Row icon={<Bookmark className={icon} />} label={t("Saved barbers")} href="/profile/saved" />{join}</Group>}
        <Group header={t("Settings")}>
          <Row icon={<Bell className={icon} />} label={t("Notifications")} href="/profile/notifications" />
          <Row icon={<MessageCircle className={icon} />} label={t("Messages and blocked people")} href="/profile/blocked" />
          {language}
        </Group>
        <Group header={t("Account")}>
          <Row icon={<Mail className={icon} />} label={t("Email")} detail={<span className="break-all">{me.email}</span>} />
          <Row icon={<Lock className={icon} />} label={t("Change password")} href="/profile/password" />
        </Group>
      </>}
      {me.isAdmin && <Group><Row icon={<Gauge className={icon} />} label="Admin" href="/admin" /></Group>}
      <Group header={t("Help and legal")}>
        <Row icon={<LifeBuoy className={icon} />} label={t("Help Center")} href="/help" />
        <Row icon={<Mail className={icon} />} label={t("Email us")} sub={SUPPORT_EMAIL} href="/legal/contact" />
        <Row icon={<Users className={icon} />} label={t("Community rules")} href="/legal/guidelines" />
        <Row icon={<ShieldCheck className={icon} />} label={t("Trust and safety")} href="/legal/safety" />
        <Row icon={<ScrollText className={icon} />} label={t("Terms of service")} href="/legal/terms" />
        <Row icon={<FileText className={icon} />} label={t("Privacy policy")} href="/legal/privacy" />
      </Group>
      {ready && signedIn && <Group><Row destructive icon={<LogOut className={icon} />} label={t("Sign out")} onClick={() => void signOut().then(() => { showToast(t("Signed out")); router.push("/barbers"); })} /><Row destructive icon={<Trash2 className={icon} />} label={t("Delete account")} onClick={() => { setTyped(""); setSheet("delete"); }} /></Group>}

      <EditProfileSheet open={sheet === "edit" && signedIn} onClose={() => setSheet(null)} />
      <Sheet open={sheet === "lang"} onClose={() => setSheet(null)} title={t("Language")} detent="auto"><Group className="!pt-1" footer={t("Emails and alerts use this language too.")}>{LANGS.map(([k, l]) => <Row key={k} label={<span lang={k}>{l}</span>} detail={k === lang ? "✓" : undefined} onClick={() => { setSheet(null); changeLang(k); }} />)}</Group></Sheet>
      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title={t("Delete account")} detent="auto">
        <div className="px-4"><p className="text-body">{me.barber ? t("This removes your barber page, photos, reviews and messages for good. Past appointments stay with the people who had them, with your name.") : t("This removes your profile and messages for good. Past appointments stay with your barber, with your name.")}</p>
          <label className="mt-4 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Type {word} to confirm", { word })}</span><input value={typed} autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} className="field" /></label>
          <Button variant="danger" className="mt-3 w-full" disabled={typed.trim().toUpperCase() !== word || busy} onClick={async () => { setBusy(true); const ok = await deleteAccount(); setBusy(false); if (ok) router.push("/barbers"); }}>{busy ? t("One moment…") : t("Delete my account")}</Button></div>
      </Sheet>
    </>
  );
}

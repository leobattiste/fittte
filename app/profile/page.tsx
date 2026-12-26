"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { EditProfileSheet } from "@/components/edit-profile-sheet";
import { Bell, Bookmark, CalendarDays, FileText, Gauge, Languages, LayoutDashboard, LifeBuoy, Lock, LogOut, Mail, MessageCircle, Trash2, UserCircle } from "@/components/hi";
import { Button, Group, Row, Sheet } from "@/components/ui";
import { LANGS, t } from "@/lib/i18n";
import { barberCta, barberHref, isBarber } from "@/lib/links";
import { useApp } from "@/lib/store";

export default function Page() { return <Suspense><Settings /></Suspense>; }

function Settings() {
  const { me, lang, changeLang, signOut, showToast, deleteAccount } = useApp();
  const params = useSearchParams(), router = useRouter();
  const [sheet, setSheet] = useState<null | "edit" | "lang" | "delete">(null), [typed, setTyped] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (params.get("edit") === "1") { setSheet("edit"); router.replace("/profile"); } }, [params, router]);
  const icon = "h-6 w-6", barber = isBarber(me), word = t("DELETE");
  return (
    <>
      <Group className="!pt-3"><Row icon={<UserCircle className={icon} />} label={me.name || t("Your profile")} sub={me.username ? `@${me.username}` : t("Photo, name and username")} onClick={() => setSheet("edit")} chevron /><Row icon={<Mail className={icon} />} label={<span className="break-all">{me.email}</span>} /><Row icon={<Lock className={icon} />} label={t("Change password")} href="/profile/password" /></Group>
      <Group>
        <Row icon={<Bookmark className={icon} />} label={t("Saved barbers")} href="/profile/saved" />
        {barber && <Row icon={<CalendarDays className={icon} />} label={t("Your own bookings")} sub={t("Appointments you made with other barbers")} href="/appointments" />}
        <Row icon={<LayoutDashboard className={icon} />} label={barberCta(me)} href={barberHref(me)} />
      </Group>
      <Group>
        <Row icon={<Languages className={icon} />} label={t("Language")} detail={LANGS.find(([k]) => k === lang)?.[1]} onClick={() => setSheet("lang")} chevron />
        <Row icon={<Bell className={icon} />} label={t("Notifications")} href="/profile/notifications" />
        <Row icon={<MessageCircle className={icon} />} label={t("Messages and blocked people")} href="/profile/blocked" />
      </Group>
      <Group><Row icon={<LifeBuoy className={icon} />} label={t("Help Center")} href="/help" /><Row icon={<FileText className={icon} />} label={t("Legal")} href="/legal" />{me.isAdmin && <Row icon={<Gauge className={icon} />} label="Admin" href="/admin" />}</Group>
      <Group><Row destructive icon={<LogOut className={icon} />} label={t("Sign out")} onClick={() => void signOut().then(() => { showToast(t("Signed out")); router.push("/barbers"); })} /><Row destructive icon={<Trash2 className={icon} />} label={t("Delete account")} onClick={() => { setTyped(""); setSheet("delete"); }} /></Group>

      <EditProfileSheet open={sheet === "edit"} onClose={() => setSheet(null)} />
      <Sheet open={sheet === "lang"} onClose={() => setSheet(null)} title={t("Language")} detent="auto"><Group className="!pt-1" footer={t("Emails and alerts use this language too.")}>{LANGS.map(([k, l]) => <Row key={k} label={<span lang={k}>{l}</span>} detail={k === lang ? "✓" : undefined} onClick={() => { setSheet(null); changeLang(k); }} />)}</Group></Sheet>
      <Sheet open={sheet === "delete"} onClose={() => setSheet(null)} title={t("Delete account")} detent="auto">
        <div className="px-4"><p className="text-body">{me.barber ? t("This removes your barber page, photos, reviews and messages for good. Past appointments stay with the people who had them, with your name.") : t("This removes your profile and messages for good. Past appointments stay with your barber, with your name.")}</p>
          <label className="mt-4 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Type {word} to confirm", { word })}</span><input value={typed} autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} className="field" /></label>
          <Button variant="danger" className="mt-3 w-full" disabled={typed.trim().toUpperCase() !== word || busy} onClick={async () => { setBusy(true); const ok = await deleteAccount(); setBusy(false); if (ok) router.push("/barbers"); }}>{busy ? t("One moment…") : t("Delete my account")}</Button></div>
      </Sheet>
    </>
  );
}

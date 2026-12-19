"use client";
import { useApp } from "@/lib/store";
import { NavBar, Group, Row, Switch } from "@/components/ui";
import type { NotificationPrefs } from "@/lib/types";

export default function NotificationSettings() {
  const { me, updatePrefs } = useApp();
  const t = (k: keyof NotificationPrefs, label: string, sub: string) => (
    <Row label={label} sub={sub} right={<Switch label={label} checked={me.prefs[k]} onChange={(v) => updatePrefs({ [k]: v })} />} />
  );
  return (
    <>
      <NavBar small title="Notification settings" />
      <Group footer="These control what appears on your Notifications page. Bookings and reviews always show up there.">
        {t("requests", "Message requests", "When someone new messages you")}
        {t("messages", "New messages", "When someone replies in a conversation")}
        {t("follows", "New followers", "When someone follows you")}
      </Group>
      <Group footer="We email bookings, payments, message requests, new messages and reviews. Followers are never emailed.">
        {t("email", "Email me", "Send important updates to the email on your account")}
      </Group>
    </>
  );
}

"use client";
import { Group, Row, Switch } from "@/components/ui";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { NotificationPrefs } from "@/lib/types";

export default function NotificationSettings() {
  const { me, updatePrefs } = useApp();
  const row = (k: keyof NotificationPrefs, label: string, sub: string) => <Row label={label} sub={sub} right={<Switch label={label} checked={me.prefs[k] !== false} onChange={(v) => void updatePrefs({ [k]: v })} />} />;
  return <>
    <Group footer={t("Appointments, reminders and payments always show in Notifications.")}>{row("messages", t("Messages"), t("When someone writes to you"))}{row("requests", t("Message requests"), t("When someone new writes to you"))}</Group>
    <Group footer={t("Appointment reminders come the day before.")}>{row("email", t("Email me"), t("Appointments, reminders, deposits and messages"))}</Group>
  </>;
}

"use client";
import { Group, Row, Switch } from "@/components/ui";
import { useAlerts } from "@/lib/device-alerts";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { NotificationPrefs } from "@/lib/types";

export default function NotificationSettings() {
  const { me, updatePrefs, showToast } = useApp(), { state, busy, set } = useAlerts();
  const row = (k: keyof NotificationPrefs, label: string, sub: string) => <Row label={label} sub={sub} right={<Switch label={label} checked={me.prefs[k] !== false} onChange={(v) => void updatePrefs({ [k]: v })} />} />;
  const why = state === "install" ? t("On iPhone, add this site to your Home Screen first, then turn this on there. Or use the app.") : state === "blocked" ? t("Notifications are blocked. Allow them for this site in your browser settings.") : state === "unsupported" ? t("This browser can't get notifications") : t("You can accept or decline a booking right from the notification.");
  return <>
    <Group footer={why}><Row label={t("Notifications on this device")} right={<Switch label={t("Notifications on this device")} checked={state === "on"} disabled={busy || !["on", "off"].includes(state)} onChange={(on) => void set(on).catch((e) => showToast((e as Error).message))} />} /></Group>
    <Group footer={t("Appointments, reminders and payments always show in Notifications.")}>{row("messages", t("Messages"), t("When someone writes to you"))}{row("requests", t("Message requests"), t("When someone new writes to you"))}</Group>
    <Group footer={t("Appointment reminders come the day before.")}>{row("email", t("Email me"), t("Appointments, reminders, deposits and messages"))}</Group>
  </>;
}

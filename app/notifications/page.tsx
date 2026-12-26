"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { relTime } from "@/lib/format";
import { lang, t } from "@/lib/i18n";
import { composeNotificationEmail } from "@/lib/notification-email";
import { NAME, SITE } from "@/lib/site";
import { Gear } from "@/components/icons";
import { Avatar, Button, Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import type { AppNotification } from "@/lib/types";
import { PullToRefresh } from "@/components/motion";

/** Today, This week, Earlier. */
function groups(list: AppNotification[]): [string, AppNotification[]][] {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const week = +today - 6 * 864e5, out: [string, AppNotification[]][] = [[t("Today"), []], [t("This week"), []], [t("Earlier"), []]];
  for (const n of list) { const at = +new Date(n.createdAt); out[at >= +today ? 0 : at >= week ? 1 : 2][1].push(n); }
  return out.filter(([, items]) => items.length);
}
/** The same words as the emails and phone alerts. */
function describe(n: AppNotification): { title: string; text?: string; href: string } | null {
  const m = composeNotificationEmail({ kind: n.kind, body: n.body, amount_cents: n.amountCents, thread_id: n.threadId, name: null, actor: n.actor?.name ?? null, lang: lang() });
  return m && { title: m.subject, text: n.kind === "booking" ? m.text : undefined, href: m.link.replace(SITE, "") };
}

export default function Notifications() {
  const { notifications, loadNotifications, markNotificationsRead, signedIn, ready } = useApp();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const load = useCallback(async () => {
    try {
      const unread = await loadNotifications();
      setState("ready");
      if (unread) setTimeout(() => void markNotificationsRead(), 400);
    } catch { setState("error"); }
  }, [loadNotifications, markNotificationsRead]);
  // Remember what was new when the page opened, so the dots stay for this visit even after we mark them read
  const [fresh, setFresh] = useState<Set<string> | null>(null);
  useEffect(() => { if (fresh === null && notifications.length) setFresh(new Set(notifications.filter((n) => !n.read).map((n) => n.id))); }, [notifications, fresh]);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load]);
  const isNew = (n: { id: string; read: boolean }) => !n.read || Boolean(fresh?.has(n.id));

  return (
    <PullToRefresh onRefresh={load}>
      <h1 className="sr-only">{t("Notifications")}</h1>
      {signedIn && <div className="relative z-10 -mb-11 flex justify-end px-4"><Link href="/profile/notifications" aria-label={t("Notification settings")} className="glass-ctl pressable grid h-11 w-11 place-items-center rounded-full"><Gear className="h-6 w-6" /></Link></div>}
      {ready && !signedIn ? <Empty title={t("Sign in to see notifications")} text={t("Appointments, reminders, reviews and messages show up here.")} action={<Button onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{t("Sign in")}</Button>} />
      : notifications.length ? groups(notifications).map(([label, items], i) => (
        <section key={label} className={i ? "pt-5" : ""}>
        <h2 className={`px-8 text-subhead text-muted ${i ? "mb-2" : "flex h-11 items-center pr-20 mb-2"}`}>{label}</h2>
        <ul className="group-list mx-4">
          {items.map((n) => {
            const d = describe(n);
            if (!d) return null;
            return (
              <li key={n.id}>
                <Link href={d.href} className={"flex items-start gap-3 p-4 transition-colors active:bg-ink/5"}>
                  <Avatar person={n.actor ?? { id: "hb", name: NAME }} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="text-body">{d.title}</p>{d.text && <p className="text-subhead text-muted">{d.text}</p>}
                    <p className="mt-1 text-caption text-muted">{relTime(n.createdAt)}</p>
                  </div>
                  {isNew(n) && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-blue" aria-label={t("Unread")} />}
                </Link>
              </li>
            );
          })}
        </ul>
        </section>
      )) : state === "error" ? <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => { setState("loading"); void load(); }} />
      : state === "loading" ? (
        <div className="space-y-2.5 px-4 pt-3" aria-busy="true" aria-label={t("Loading")}>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[78px] w-full rounded-card" />)}</div>
      ) : (
        <Empty title={t("No notifications yet")} text={t("Appointments, reminders, reviews and messages show up here.")}
          action={<Link href="/barbers" className={linkButton.tinted}>{t("Find a barber")}</Link>} />
      )}
    </PullToRefresh>
  );
}

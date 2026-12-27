"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClearSheet, ListTop } from "@/components/list-top";
import { Bell, EnvelopeOpen, Trash } from "@/components/icons";
import { PullToRefresh } from "@/components/motion";
import { SwipeRow } from "@/components/swipe-row";
import { Avatar, Button, Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import { relTime } from "@/lib/format";
import { lang, t } from "@/lib/i18n";
import { composeNotificationEmail } from "@/lib/notification-email";
import { NAME, SITE } from "@/lib/site";
import { useApp } from "@/lib/store";
import type { AppNotification } from "@/lib/types";

type Kind = "all" | "booking" | "message" | "review" | "admin";
const kindOf = (n: AppNotification): Kind => (n.kind === "request" ? "message" : n.kind === "report" || n.kind === "feedback" ? "admin" : n.kind);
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
  return m && { title: m.subject, text: n.kind === "booking" || n.kind === "feedback" ? m.text : undefined, href: m.link.replace(SITE, "") };
}
/** Marked unread by hand: opening the page doesn't read these. */
const KEPT = "kept-unread";
const kept = (): string[] => { try { return JSON.parse(localStorage.getItem(KEPT) ?? "[]") as string[]; } catch { return []; } };
const keep = (id: string, on: boolean) => { try { localStorage.setItem(KEPT, JSON.stringify([...kept().filter((x) => x !== id), ...(on ? [id] : [])].slice(-50))); } catch { /* it lasts until the next visit */ } };

export default function Notifications() {
  const { me, notifications, loadNotifications, markNotificationsRead, clearNotifications, setNotificationRead, signedIn, ready } = useApp();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading"), [kind, setKind] = useState<Kind>("all"), [ask, setAsk] = useState(false);
  const load = useCallback(async () => {
    try {
      const unread = await loadNotifications();
      setState("ready");
      if (unread) setTimeout(() => void markNotificationsRead(kept()), 400);
    } catch { setState("error"); }
  }, [loadNotifications, markNotificationsRead]);
  // Remember what was new when the page opened, so the dots stay for this visit even after we mark them read
  const [fresh, setFresh] = useState<Set<string> | null>(null);
  useEffect(() => { if (fresh === null && notifications.length) setFresh(new Set(notifications.filter((n) => !n.read).map((n) => n.id))); }, [notifications, fresh]);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load]);
  const isNew = (n: AppNotification) => !n.read || Boolean(fresh?.has(n.id));
  const mark = (n: AppNotification, read: boolean) => { keep(n.id, !read); setFresh((f) => { const s = new Set(f); s.delete(n.id); return s; }); if (n.read !== read) void setNotificationRead(n.id, read); };
  const shown = notifications.filter((n) => (kind === "all" || kindOf(n) === kind) && describe(n));
  const kinds: [Kind, string][] = [["all", t("All")], ["booking", t("Appointments")], ["message", t("Messages")], ["review", t("Reviews")], ...(me.isAdmin ? [["admin", "Admin"] as [Kind, string]] : [])];

  return (
    <PullToRefresh onRefresh={load}>
      <h1 className="sr-only">{t("Notifications")}</h1>
      {signedIn && <ListTop label={t("Show")} value={kind} onPick={setKind} options={kinds} clear={t("Clear notifications")} onClear={shown.length ? () => setAsk(true) : undefined} settings={t("Notification settings")} href="/settings/notifications" />}
      {ready && !signedIn ? <Empty title={t("Sign in to see notifications")} text={t("Appointments, reminders, reviews and messages show up here.")} action={<Button onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{t("Sign in")}</Button>} />
      : shown.length ? groups(shown).map(([label, items]) => (
        <section key={label} className="pt-5">
        <h2 className="mb-2 px-8 text-subhead text-muted">{label}</h2>
        <ul className="group-list mx-4">
          {items.map((n) => {
            const d = describe(n)!, unread = isNew(n);
            return (
              <li key={n.id}>
                <SwipeRow start={{ label: unread ? t("Read") : t("Unread"), icon: unread ? EnvelopeOpen : Bell, onAct: () => mark(n, unread) }} end={{ label: t("Clear"), icon: Trash, danger: true, onAct: () => void clearNotifications([n.id]) }}>
                <Link href={d.href} onClick={() => mark(n, true)} className="flex items-start gap-3 p-4 transition-colors active:bg-ink/5">
                  <Avatar person={n.actor ?? { id: "hb", name: NAME }} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="text-body">{d.title}</p>{d.text && <p className="text-subhead text-muted">{d.text}</p>}
                    <p className="mt-1 text-caption text-muted">{relTime(n.createdAt)}</p>
                  </div>
                  {unread && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-blue" role="img" aria-label={t("Unread")} />}
                </Link>
                </SwipeRow>
              </li>
            );
          })}
        </ul>
        </section>
      )) : state === "error" ? <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => { setState("loading"); void load(); }} />
      : state === "loading" ? (
        <div className="space-y-2.5 px-4 pt-3" aria-busy="true" aria-label={t("Loading")}>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[78px] w-full rounded-card" />)}</div>
      ) : kind !== "all" && notifications.length ? <Empty title={t("Nothing here")} text={t("Choose All to see the rest.")} /> : (
        <Empty title={t("No notifications yet")} text={t("Appointments, reminders, reviews and messages show up here.")}
          action={<Link href="/barbers" className={linkButton.tinted}>{t("Find a barber")}</Link>} />
      )}
      <ClearSheet open={ask} onClose={() => setAsk(false)} title={t("Clear notifications")} text={kind === "all" ? t("This clears all of them. Your appointments and messages stay.") : t("This clears the ones you see now. Your appointments and messages stay.")} onClear={() => void clearNotifications(shown.map((n) => n.id))} />
    </PullToRefresh>
  );
}

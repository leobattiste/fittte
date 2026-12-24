"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useApp } from "@/lib/store";
import { dollars, relTime } from "@/lib/format";
import { Avatar, Empty, Button, LoadError, Skeleton } from "@/components/ui";
import type { AppNotification } from "@/lib/types";
import { PullToRefresh } from "@/components/motion";

/** Today, This week, Earlier. */
function groups(list: AppNotification[]): [string, AppNotification[]][] {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const week = +today - 6 * 864e5;
  const out: [string, AppNotification[]][] = [["Today", []], ["This week", []], ["Earlier", []]];
  for (const n of list) { const t = +new Date(n.createdAt); out[t >= +today ? 0 : t >= week ? 1 : 2][1].push(n); }
  return out.filter(([, items]) => items.length);
}

function describe(n: AppNotification): { text: React.ReactNode; href: string } {
  const who = n.actor?.name ?? "Someone";
  switch (n.kind) {
    case "request": return { text: <><b>{who}</b> sent you a message request.</>, href: n.threadId ? `/messages/${n.threadId}` : "/messages" };
    case "message": return { text: <><b>{who}</b> sent you a message.</>, href: n.threadId ? `/messages/${n.threadId}` : "/messages" };
    case "follow": return { text: <><b>{who}</b> started following you.</>, href: n.actor ? `/@${n.actor.username ?? n.actor.id}` : "/notifications" };
    case "booking": {
      const [status, svc, id] = (n.body ?? "").split("|");
      const verb: Record<string, string> = { requested: "requested to book", accepted: "accepted your request for", declined: "declined your request for", paid: "paid for", cancelled: "cancelled", refunded: "refunded", cancelled_refunded: "cancelled and got a refund for", disputed: "disputed the payment for" };
      if (status === "charge_failed") return { text: <>We couldn&apos;t charge your card for <b>{svc || "a weekly session"}</b>. Pay for it to keep the session.</>, href: id ? `/bookings?b=${id}` : "/bookings" };
      const link = id ? `/bookings?b=${id}` : "/bookings";
      const plain: Record<string, string> = {
        expired: "wasn't confirmed in time, so it was cancelled.", refund_sent: "was refunded to your client.",
        dispute_won: "is settled: the payment dispute closed in your favor.", dispute_lost: "was refunded: the payment dispute went to your client.",
        partner_unavailable: "can't go ahead: your partner's account was closed. Cancel it for a full refund.",
        client_unavailable: "can't go ahead: your client's account was closed. Refund it from the booking.",
        payment_returned: "was no longer open, so your payment is on its way back to your card.",
      };
      if (plain[status]) return { text: <><b>{svc || "A booking"}</b> {plain[status]}</>, href: link };
      if (status === "completed") return { text: <><b>{who}</b> marked <b>{svc || "a booking"}</b> complete.</>, href: link };
      return { text: <><b>{who}</b> {verb[status] ?? "updated"} <b>{svc || "a booking"}</b>{status === "paid" && n.amountCents ? ` (${dollars(n.amountCents)})` : ""}.</>, href: id ? `/bookings?b=${id}` : "/bookings" };
    }
    case "report": { const [reason, name] = (n.body ?? "").split("|"); return { text: <>New report about <b>{name || "a member"}</b>: {reason}.</>, href: "/admin" }; }
    case "review": { const [stars] = (n.body ?? "").split("|"); return { text: <><b>{who}</b> left you a {stars}-star review.</>, href: "/dashboard?tab=reviews" }; }
    default: return { text: <>{n.body}</>, href: "/notifications" };
  }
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
      <div className="flex items-center justify-between px-4 pb-1 pt-0.5">
        <h1 className="text-largetitle font-bold">Notifications</h1>
        <Link href="/profile/notifications" className="text-body text-ink underline underline-offset-4">Settings</Link>
      </div>
      {notifications.length ? groups(notifications).map(([label, items]) => (
        <section key={label} className="pt-5 first:pt-3">
        <h2 className="mb-2 px-8 text-subhead text-muted">{label}</h2>
        <ul className="group-list mx-4">
          {items.map((n) => {
            const { text, href } = describe(n);
            return (
              <li key={n.id}>
                <Link href={href} className={"flex items-start gap-3 p-4 transition-colors active:bg-ink/5"}>
                  {n.actor ? <Avatar person={n.actor} size={44} /> : <Avatar person={{ id: n.id, name: "Anonymous" }} size={44} />}
                  <div className="min-w-0 flex-1">
                    <p className={clsx("text-subhead", isNew(n) && "text-ink")}>{text}</p>
                    <p className="mt-1 text-caption text-muted">{relTime(n.createdAt)}</p>
                  </div>
                  {isNew(n) && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-blue" aria-label="Unread" />}
                </Link>
              </li>
            );
          })}
        </ul>
        </section>
      )) : state === "error" ? <LoadError text="We couldn't load your notifications. Check your connection and try again." onRetry={() => { setState("loading"); void load(); }} />
      : state === "loading" ? (
        <div className="space-y-2.5 px-4 pt-3" aria-busy="true" aria-label="Loading notifications">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[78px] w-full rounded-card" />)}</div>
      ) : (
        <Empty title="No notifications yet" text="Bookings, reviews, message requests and new followers show up here."
          action={<Link href="/partners"><Button variant="tinted">Find a partner</Button></Link>} />
      )}
    </PullToRefresh>
  );
}

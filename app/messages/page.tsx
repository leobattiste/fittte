"use client";
import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { t as say } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { ClearSheet, ListTop } from "@/components/list-top";
import { Envelope, EnvelopeOpen, Trash } from "@/components/icons";
import { PullToRefresh } from "@/components/motion";
import { SwipeRow } from "@/components/swipe-row";
import { Empty, Avatar, Button, linkButton, Skeleton } from "@/components/ui";
import { relTime } from "@/lib/format";

type Show = "inbox" | "unread" | "requests";
export default function Messages() {
  const { threads, signedIn, ready, refresh, clearThreads, setThreadUnread } = useApp();
  const [show, setShow] = useState<Show>("inbox"), [ask, setAsk] = useState<string[] | null>(null);
  const withLast = threads.map((t) => {
    const m = t.messages[t.messages.length - 1];
    return t.lastAt || !m ? t : { ...t, lastAt: m.at, lastText: m.text, lastFromMe: m.fromMe };
  }).filter((t) => t.lastAt);
  const requests = withLast.filter((t) => t.status === "request" && !t.requestedByMe);
  const inbox = withLast.filter((t) => !(t.status === "request" && !t.requestedByMe)), fresh = withLast.filter((t) => t.unread > 0);
  const list = show === "inbox" ? inbox : show === "unread" ? fresh : requests, n = (label: string, k: number) => (k ? `${label} (${k})` : label);

  return (
    <PullToRefresh onRefresh={refresh}>
      <h1 className="sr-only">{say("Messages")}</h1>
      {signedIn && <ListTop label={say("Show")} value={show} onPick={setShow} options={[["inbox", say("Inbox")], ["unread", n(say("Unread"), fresh.length)], ["requests", n(say("Requests"), requests.length)]]}
        clear={say("Delete conversations")} onClear={list.length ? () => setAsk(list.map((t) => t.id)) : undefined} settings={say("Message settings")} href="/settings/privacy" />}
      {!ready ? (
        <div className="space-y-2.5 px-4 pt-3" aria-busy="true" aria-label={say("Loading")}>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[86px] w-full" />)}</div>
      ) : !signedIn ? (
        <Empty title={say("Sign in to see messages")} text={say("Write to your barber before or after your cut.")}
          action={<Button variant="tinted" onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{say("Sign in")}</Button>} />
      ) : list.length ? (
        <>
        {show === "requests" && <p className="px-8 pt-4 text-subhead text-muted">{say("People you haven't talked with yet. You don't have to answer.")}</p>}
        <ul className="mx-4 mt-4 space-y-3">
          {list.map((t) => (
            <li key={t.id} className="panel overflow-hidden">
              <SwipeRow start={{ label: t.unread ? say("Read") : say("Unread"), icon: t.unread ? EnvelopeOpen : Envelope, onAct: () => void setThreadUnread(t.id, !t.unread) }} end={{ label: say("Delete"), icon: Trash, danger: true, onAct: () => setAsk([t.id]) }}>
              <Link href={`/messages/${t.id}`} className="flex items-center gap-3 p-4 transition-colors active:bg-ink/5">
                <Avatar person={t.peer} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 truncate text-headline font-semibold">{t.peer.name}</span>
                    <span className="shrink-0 text-footnote text-muted">{relTime(t.lastAt!)}</span>
                  </div>
                  <p className={clsx("line-clamp-2 text-subhead", t.unread ? "text-ink" : "text-muted")}>
                    {t.lastFromMe ? `${say("You")}: ${t.lastText}` : t.lastText}
                  </p>
                  {t.status === "request" && t.requestedByMe && <p className="mt-0.5 text-footnote text-muted">{say("Request sent")}</p>}
                </div>
                {t.unread > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-blue" role="img" aria-label={say("Unread")} />}
              </Link>
              </SwipeRow>
            </li>
          ))}
        </ul>
        </>
      ) : (
        <Empty
          title={show === "inbox" ? say("No messages yet") : show === "unread" ? say("Nothing unread") : say("No requests")}
          text={show === "inbox" ? say("Open a barber's page and tap Message to ask something before you book.") : show === "unread" ? say("You're all caught up.") : say("Messages from new people show up here.")}
          action={show === "inbox" ? <Link href="/barbers" className={linkButton.tinted}>{say("Find a barber")}</Link> : undefined} />
      )}
      <ClearSheet open={ask !== null} onClose={() => setAsk(null)} title={ask?.length === 1 ? say("Delete conversation") : say("Delete conversations")} word={say("Delete")}
        text={ask?.length === 1 ? say("It's deleted for you only. If they write again, it starts fresh.") : say("The ones you see now are deleted, for you only. If someone writes again, it starts fresh.")} onClear={() => { if (ask) void clearThreads(ask); }} />
    </PullToRefresh>
  );
}

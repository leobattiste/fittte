"use client";
import Link from "next/link";
import { useId, useState } from "react";
import clsx from "clsx";
import { MessageCircle } from "@/components/hi";
import { t as say } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { PullToRefresh } from "@/components/motion";
import { Empty, Avatar, Button, Skeleton } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { relTime } from "@/lib/format";

export default function Messages() {
  const { threads, signedIn, ready, refresh } = useApp();
  const [tab, setTab] = useState<"inbox" | "requests">("inbox");
  const tabId = useId();
  const withLast = threads.map((t) => {
    const m = t.messages[t.messages.length - 1];
    return t.lastAt || !m ? t : { ...t, lastAt: m.at, lastText: m.text, lastFromMe: m.fromMe };
  });
  const requests = withLast.filter((t) => t.status === "request" && !t.requestedByMe);
  const inbox = withLast.filter((t) => !(t.status === "request" && !t.requestedByMe));
  const list = (tab === "inbox" ? inbox : requests).filter((t) => t.lastAt);

  return (
    <PullToRefresh onRefresh={refresh}>
    <>
      <div className="px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">{say("Messages")}</h1></div>
      {signedIn && (
        <div className="mx-4 mt-2"><Tabs id={tabId} label={say("Messages")} value={tab} onChange={setTab} options={[
          { value: "inbox", label: say("Inbox") }, { value: "requests", label: `${say("Requests")}${requests.length ? ` (${requests.length})` : ""}` },
        ]} /></div>
      )}
      <div role="tabpanel" id={`${tabId}-panel-${tab}`} aria-labelledby={signedIn ? `${tabId}-tab-${tab}` : undefined}>
      {!ready ? (
        <div className="space-y-2.5 px-4 pt-3" aria-busy="true" aria-label={say("Loading")}>{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[86px] w-full" />)}</div>
      ) : !signedIn ? (
        <Empty icon={<MessageCircle className="h-6 w-6" />} title={say("Sign in to see messages")} text={say("Write to your barber before or after your cut.")}
          action={<Button variant="tinted" onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{say("Sign in")}</Button>} />
      ) : list.length ? (
        <>
        {tab === "requests" && <p className="px-4 pt-3 text-subhead text-muted">{say("People you haven't talked with yet. You don't have to answer.")}</p>}
        <ul className="group-list mx-4 mt-3">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/messages/${t.id}`} className="flex items-center gap-3 p-4 transition-colors active:bg-ink/5">
                <Avatar person={t.peer} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 truncate text-headline font-semibold">{t.peer.name}</span>
                    <span className="shrink-0 text-footnote text-muted">{relTime(t.lastAt!)}</span>
                  </div>
                  <p className={clsx("line-clamp-2 text-subhead", t.unread && !t.lastFromMe ? "text-ink" : "text-muted")}>
                    {t.lastFromMe ? `${say("You")}: ${t.lastText}` : t.lastText}
                  </p>
                  {t.status === "request" && t.requestedByMe && <p className="mt-0.5 text-footnote text-muted">{say("Request sent")}</p>}
                </div>
                {t.unread > 0 && !t.lastFromMe && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-blue" aria-label={say("Unread")} />}
              </Link>
            </li>
          ))}
        </ul>
        </>
      ) : (
        <Empty icon={<MessageCircle className="h-6 w-6" />}
          title={tab === "inbox" ? say("No messages yet") : say("No requests")}
          text={tab === "inbox" ? say("Open a barber's page and tap Message to ask something before you book.") : say("Messages from new people show up here.")}
          action={tab === "inbox" ? <Link href="/barbers"><Button variant="tinted">{say("Find a barber")}</Button></Link> : undefined} />
      )}
      </div>
    </>
    </PullToRefresh>
  );
}

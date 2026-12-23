"use client";
import Link from "next/link";
import { useId, useState } from "react";
import clsx from "clsx";
import { MessageCircle } from "@/components/hi";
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
      <div className="px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">Messages</h1></div>
      {signedIn && (
        <div className="mx-4 mt-2"><Tabs id={tabId} label="Messages" value={tab} onChange={setTab} options={[
          { value: "inbox", label: "Inbox" }, { value: "requests", label: `Requests${requests.length ? ` (${requests.length})` : ""}` },
        ]} /></div>
      )}
      <div role="tabpanel" id={`${tabId}-panel-${tab}`} aria-labelledby={signedIn ? `${tabId}-tab-${tab}` : undefined}>
      {!ready ? (
        <div className="space-y-2.5 px-4 pt-3" aria-busy="true" aria-label="Loading messages">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[86px] w-full rounded-[20px]" />)}</div>
      ) : !signedIn ? (
        <Empty icon={<MessageCircle className="h-6 w-6" />} title="Sign in to see messages" text="Partners and clients can message each other privately."
          action={<Button variant="tinted" onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>Sign in</Button>} />
      ) : list.length ? (
        <>
        {tab === "requests" && <p className="px-4 pt-3 text-subhead text-charcoal-60">Messages from people you haven&apos;t talked with yet. You never have to respond, and you can decline or block anyone.</p>}
        <ul className="flex flex-col gap-2.5 px-4 pt-3">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/messages/${t.id}`} className="row-card flex items-center gap-3 rounded-[20px] border border-line p-4">
                <Avatar person={t.peer} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 truncate text-headline font-semibold">{t.peer.name}</span>
                    <span className="shrink-0 text-footnote text-charcoal-60">{relTime(t.lastAt!)}</span>
                  </div>
                  <p className={clsx("line-clamp-2 text-subhead", t.unread && !t.lastFromMe ? "text-charcoal" : "text-charcoal-60")}>
                    {t.lastFromMe ? `You: ${t.lastText}` : t.lastText}
                  </p>
                  {t.status === "request" && t.requestedByMe && <p className="mt-0.5 text-footnote text-charcoal-60">Request sent</p>}
                </div>
                {t.unread > 0 && !t.lastFromMe && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-alert" aria-label="Unread" />}
              </Link>
            </li>
          ))}
        </ul>
        </>
      ) : (
        <Empty icon={<MessageCircle className="h-6 w-6" />}
          title={tab === "inbox" ? "No messages yet" : "No requests"}
          text={tab === "inbox" ? "Message a partner from their profile to ask questions before you book." : "New message requests from people you don't know show up here."}
          action={tab === "inbox" ? <Link href="/partners"><Button variant="tinted">Find a partner</Button></Link> : undefined} />
      )}
      </div>
    </>
    </PullToRefresh>
  );
}

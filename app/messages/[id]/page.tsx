"use client";
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { BackButton } from "@/components/back";
import { ArrowUp, Copy, Dots, Flag, Prohibit, Smiley, Trash, User, Warning } from "@/components/icons";
import { getSupabase } from "@/lib/supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useApp, REACTIONS } from "@/lib/store";
import { openers, replyIdeas } from "@/lib/assist";
import { myBarber, type MyBarber } from "@/lib/barbers";
import { isBarber } from "@/lib/links";
import { HOST } from "@/lib/site";
import { screenMessage } from "@/lib/format";
import { dateIn, dayLabel as dayWords, t as say, timeOf as clockAt } from "@/lib/i18n";
import type { Message, Person } from "@/lib/types";
import { Avatar, Button, Empty, linkButton, LoadError, Sheet, Row, Skeleton } from "@/components/ui";
import { ClearSheet } from "@/components/list-top";
import { PopMenu } from "@/components/pop-menu";
import { ReportSheet } from "@/components/report-sheet";

const EMOJI = ["😀","😂","🥹","😊","😍","🥰","😎","🤗","🙏","👏","🙌","💪","👍","❤️","💛","💚","💙","🔥","✨","🎉","💈","✂️","☕","🍕","😮","😢","😅","🤞","✅","💯","👋","🤝"];
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const timeOf = (at: string) => clockAt(at, ZONE);
const dayLabel = (at: string) => { const d = dateIn(at, ZONE); return d === dateIn(Date.now() - 864e5, ZONE) ? say("Yesterday") : dayWords(d, ZONE); };

export default function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense><Chat id={id} /></Suspense>;
}

function Chat({ id }: { id: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const { threads, sendMessage, openThread, respondThread, setBlocked, blocked, clearThreads, showToast, signedIn, ready, me, reactMessage, unsendMessage } = useApp();
  const toId = search.get("to");
  const toName = search.get("name");
  const thread = id === "new" ? threads.find((t) => t.peer.id === toId) : threads.find((t) => t.id === id);
  const peer: Person | undefined = thread?.peer ?? (toId ? { id: toId, name: toName || say("Member"), username: null, avatarUrl: null } : undefined);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sheet, setSheet] = useState<null | "delete" | "report">(null);
  const [picked, setPicked] = useState<Message | null>(null); // message whose actions are open
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [peerHere, setPeerHere] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const chRef = useRef<RealtimeChannel | null>(null);
  const typingSent = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const warning = useMemo(() => screenMessage(text), [text]);
  const isBlocked = peer ? blocked.includes(peer.id) : false;

  const [shop, setShop] = useState<MyBarber | null>(null);
  useEffect(() => { if (isBarber(me)) void myBarber().then(setShop).catch(() => {}); }, [me.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [failed, setFailed] = useState(false);
  const load = async (t: string) => { setFailed(false); if (!(await openThread(t))) setFailed(true); };
  useEffect(() => { if (thread && (!thread.loaded || thread.unread)) void load(thread.id); }, [thread?.id, thread?.loaded, thread?.unread, openThread]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [thread?.messages.length, peerTyping]);

  // Live typing and "in this chat" status over a Realtime channel per thread (nothing is stored)
  const tid = thread?.id;
  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !tid || !me.id) return;
    let stop: ReturnType<typeof setTimeout> | undefined;
    const ch = sb.channel(`thread:${tid}`, { config: { presence: { key: me.id }, broadcast: { self: false } } });
    ch.on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload?.user === me.id) return;
      clearTimeout(stop);
      setPeerTyping(Boolean(payload?.typing));
      if (payload?.typing) stop = setTimeout(() => setPeerTyping(false), 5000);
    })
      .on("presence", { event: "sync" }, () => setPeerHere(Object.keys(ch.presenceState()).some((k) => k !== me.id)))
      .subscribe((status) => { if (status === "SUBSCRIBED") void ch.track({ at: Date.now() }); });
    chRef.current = ch;
    return () => { clearTimeout(stop); chRef.current = null; void sb.removeChannel(ch); };
  }, [tid, me.id]);
  // Their new message ends their typing
  const lastIncoming = thread?.messages.filter((m) => !m.fromMe).at(-1)?.id;
  useEffect(() => { setPeerTyping(false); }, [lastIncoming]);

  const sendTyping = useCallback((typing: boolean) => {
    const ch = chRef.current;
    if (!ch) return;
    if (typing && Date.now() - typingSent.current < 2000) return;
    typingSent.current = typing ? Date.now() : 0;
    void ch.send({ type: "broadcast", event: "typing", payload: { user: me.id, typing } });
  }, [me.id]);
  useEffect(() => { if (id === "new" && thread) router.replace(`/messages/${thread.id}`); }, [id, thread, router]);
  useEffect(() => { if (ready && !signedIn) router.replace(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`); }, [ready, signedIn, router, id]);

  if (!ready) return (
    <div className="px-4" aria-busy="true" aria-label={say("Loading")}><Skeleton className="h-[70px] w-full rounded-card" /><Skeleton className="mt-3 h-[320px] w-full rounded-card" /></div>
  );
  if (!peer) return (
    <Empty title={say("This conversation isn't available.")} text={say("It may have been removed.")} action={<Link className={linkButton.tinted} href="/messages">{say("Back to messages")}</Link>} />
  );
  const first = peer.name.split(" ")[0];
  const incomingRequest = thread?.status === "request" && !thread.requestedByMe;
  const declined = thread?.status === "declined";
  const profileHref = `/@${peer.username ?? peer.id}`;

  const send = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setText("");
    setEmojiOpen(false);
    sendTyping(false);
    if (box.current) box.current.style.height = "auto";
    const tid = await sendMessage(peer.id, t);
    setSending(false);
    if (!tid) setText(t);
    else if (id === "new") router.replace(`/messages/${tid}`);
  };

  // Answers to pick from, only when the last word is theirs. They go in the box, to read and change before sending.
  const last = thread?.messages.at(-1);
  const ideas = last && !last.fromMe && !incomingRequest ? replyIdeas(last.text, { barber: Boolean(shop), link: shop && me.username ? `${HOST}/@${me.username}` : undefined }) : [];
  let lastDay = "";
  const lastMineId = thread?.messages.filter((m) => m.fromMe).at(-1)?.id;
  return (
    <div className="flex min-h-[100dvh] flex-col lg:min-h-[calc(100dvh-110px)]">
      <div className="sticky top-0 z-30 pt-[calc(var(--safe-top)+12px)] lg:static lg:pt-0"><div className="header-fade lg:hidden" aria-hidden /><div className="relative flex items-center gap-3 px-4">
        <BackButton home="/messages" />
        <Link href={profileHref} className="flex min-w-0 flex-1 items-center gap-3">
          <span className="relative">
            <Avatar person={peer} size={44} />
            {peerHere && <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-paper bg-money" aria-hidden />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-headline font-semibold">{peer.name}</span>
            <span className={clsx("block truncate text-footnote", peerTyping || peerHere ? "text-money" : "text-muted")} aria-live="polite">
              {peerTyping ? say("typing…") : peerHere ? say("In this chat now") : peer.username ? `@${peer.username}` : say("See profile")}
            </span>
          </span>
        </Link>
        <PopMenu label={say("More")} className="glass pressable grid h-11 w-11 shrink-0 place-items-center rounded-full" items={[
          { label: say("See profile"), icon: User, href: profileHref },
          ...(thread ? [{ label: say("Delete conversation"), icon: Trash, onClick: () => setSheet("delete") }] : []),
          { label: say("Report"), icon: Flag, onClick: () => setSheet("report") },
          { label: isBlocked ? say("Unblock") : say("Block"), icon: Prohibit, danger: !isBlocked, onClick: async () => { if (await setBlocked(peer.id, !isBlocked)) showToast(isBlocked ? say("Unblocked") : say("Blocked")); } },
        ]}><Dots className="h-6 w-6" /></PopMenu>
      </div></div>


      <div className="mx-4 mb-2 mt-2 flex-1 space-y-1 pb-4 pt-3">
        {thread && !thread.loaded && failed && <LoadError text={say("We couldn't load this. Check your connection and try again.")} onRetry={() => void load(thread.id)} />}
        {thread && !thread.loaded && !failed && (
          <div aria-busy="true" aria-label={say("Loading")} className="flex animate-pulse flex-col gap-2 pt-4">
            {[["self-start", "w-2/3"], ["self-end", "w-1/2"], ["self-start", "w-1/2"], ["self-end", "w-3/5"]].map(([side, w], i) => <div key={i} className={`h-10 rounded-bubble bg-card ${side} ${w}`} />)}
          </div>
        )}
        {(!thread || (thread.loaded && !thread.messages.length)) && (
          <div className="pt-6">
            <h2 className="text-title3 font-semibold">{say("Message {name}", { name: first })}</h2>
            <p className="mt-1 max-w-[460px] text-subhead text-muted">{say("Ask about a style, a price or a time.")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {openers().map((t) => (
                <button key={t} onClick={() => setText(t)} className="pick pressable text-subhead">{t}</button>
              ))}
            </div>
          </div>
        )}
        {thread?.messages.map((m, i) => {
          const day = new Date(m.at).toDateString();
          const showDay = day !== lastDay;
          lastDay = day;
          const prev = thread.messages[i - 1];
          const next = thread.messages[i + 1];
          const tail = !next || next.fromMe !== m.fromMe || new Date(next.at).toDateString() !== day;
          const grouped = prev && prev.fromMe === m.fromMe && !showDay;
          const pending = m.id.startsWith("tmp-");
          const mine = (m.reactions ?? []).find((r) => r.userId === me.id)?.emoji ?? null;
          const counts = Object.entries((m.reactions ?? []).reduce<Record<string, number>>((a, r) => ({ ...a, [r.emoji]: (a[r.emoji] ?? 0) + 1 }), {}));
          const receipt = m.id === lastMineId
            ? pending ? say("Sending…") : m.readAt ? `${say("Seen")} ${timeOf(m.readAt)}` : `${say("Sent")} ${timeOf(m.at)}`
            : tail ? timeOf(m.at) : null;
          return (
            <div key={m.id}>
              {showDay && <div className="py-3 text-center text-caption text-muted">{dayLabel(m.at)}</div>}
              <div className={clsx("group flex flex-col", m.fromMe ? "items-end" : "items-start", !grouped && "mt-2")}>
                <div className={clsx("flex max-w-[82%] items-center gap-1.5 lg:max-w-[520px]", m.fromMe && "flex-row-reverse")}>
                  <button type="button" disabled={pending}
                    onClick={() => { if (!getSelection()?.toString()) setPicked(m); }}
                    aria-label={`${m.fromMe ? say("You") : first}: ${m.text}`}
                    className={clsx("min-w-0 select-text whitespace-pre-wrap break-words px-3.5 py-2 text-left text-body [-webkit-touch-callout:none]",
                      m.fromMe ? "bg-ink text-paper" : "bg-card border-[.5px] border-line",
                      pending && "opacity-60",
                      "rounded-bubble")}>
                    {m.text}
                  </button>
                </div>
                {counts.length > 0 && (
                  <div className={clsx("relative z-[1] -mt-2 flex gap-1", m.fromMe ? "mr-2" : "ml-2")}>
                    {counts.map(([e, n]) => (
                      <button key={e} type="button" onClick={() => reactMessage(thread.id, m.id, mine === e ? null : e)}
                        aria-label={`${e} ${n}${mine === e ? ", yours. Tap to remove" : ""}`}
                        className={clsx("animate-pop flex h-7 items-center gap-0.5 rounded-full border-2 border-paper bg-fill px-2 text-subhead")}>
                        {e}{n > 1 && <span className="text-caption text-muted">{n}</span>}
                      </button>
                    ))}
                  </div>
                )}
                {receipt && <p className="mt-1 px-1 text-caption text-muted">{receipt}</p>}
                {m.flagged && !m.fromMe && (
                  <p className="mt-1 flex max-w-[76%] items-center gap-1 text-caption text-muted"><Warning className="h-4 w-4 shrink-0" />{say("Be careful: this mentions paying or talking outside the app.")}</p>
                )}
              </div>
            </div>
          );
        })}
        {peerTyping && (
          <div className="mt-2 flex items-start animate-fade" aria-label={say("typing…")}>
            <div className="flex h-[38px] items-center gap-1 rounded-bubble border-[.5px] border-line bg-card px-4">
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink" /><span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink" /><span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink" />
            </div>
          </div>
        )}
        {isBlocked && <p className="py-4 text-center text-footnote text-muted">{say("You blocked {name}.", { name: first })}</p>}
        <div ref={endRef} />
      </div>

      <div className="footer-fade sticky bottom-0 z-30 px-4 pb-[calc(10px+var(--safe-bottom))] pt-6">
        {incomingRequest && !isBlocked ? (
          <div className="pb-1">
            <p className="mb-2.5 text-center text-subhead text-muted">{say("{who} wants to message you", { who: first })}</p>
            <div className="flex gap-2">
              <Button variant="tinted" className="flex-1" onClick={() => { respondThread(thread!.id, false); router.push("/messages"); }}>{say("Decline")}</Button>
              <Button className="flex-1" onClick={() => respondThread(thread!.id, true)}>{say("Accept")}</Button>
            </div>
          </div>
        ) : declined ? (
          <p className="py-3 text-center text-subhead text-muted">{say("{name} isn't accepting messages.", { name: first })}</p>
        ) : isBlocked ? (
          <button onClick={async () => { if (await setBlocked(peer.id, false)) showToast(say("Unblocked")); }} className="w-full py-3 text-body text-ink">{say("Unblock")}</button>
        ) : (
          <>
            {warning && (
              <div className="mb-2 flex items-start gap-2 note-warn text-footnote" role="alert">
                <Warning className="mt-0.5 h-6 w-6 shrink-0" /> {warning}
              </div>
            )}
            {ideas.length > 0 && !text && <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4" role="group" aria-label={say("Suggested replies")}>{ideas.map((x) => <button key={x} type="button" onClick={() => { setText(x); box.current?.focus(); }} className="pick pressable shrink-0 whitespace-nowrap text-subhead">{x}</button>)}</div>}
            <form className="glass rounded-[27px]" onSubmit={(e) => { e.preventDefault(); send(); }}>
              {emojiOpen && (
                <div className="grid grid-cols-8 gap-1 border-b border-[var(--chip)] p-2" role="listbox" aria-label={say("Emoji")}>
                  {EMOJI.map((e) => (
                    <button key={e} type="button" role="option" aria-selected={false} aria-label={e}
                      onClick={() => {
                        const el = box.current, at = el?.selectionStart ?? text.length, end = el?.selectionEnd ?? text.length;
                        const v = text.slice(0, at) + e + text.slice(end);
                        setText(v);
                        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + e.length, at + e.length); });
                      }}
                      className="grid h-10 place-items-center rounded-[12px] text-[22px] hover:bg-chip">{e}</button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-1 p-1">
                <button type="button" onClick={() => setEmojiOpen((x) => !x)} aria-label={say("Emoji")} aria-expanded={emojiOpen}
                  className={clsx("grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full", emojiOpen ? "text-ink" : "text-muted")}>
                  <Smiley className="h-6 w-6" />
                </button>
                <textarea ref={box} value={text} rows={1} placeholder={say("Message")} maxLength={4000}
                  onChange={(e) => { setText(e.target.value); sendTyping(Boolean(e.target.value.trim())); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`; }}
                  onBlur={() => sendTyping(false)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                  className="max-h-32 min-h-[46px] flex-1 resize-none bg-transparent py-3 text-body focus:outline-none" aria-label={say("Message")} />
                <button type="submit" disabled={!text.trim() || sending} aria-label={say("Send")}
                  className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-ink text-paper transition-colors duration-200 disabled:bg-chip disabled:text-muted">
                  <ArrowUp className="h-5 w-5" />
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      <ClearSheet open={sheet === "delete"} onClose={() => setSheet(null)} title={say("Delete conversation")} word={say("Delete")} text={say("It's deleted for you only. If they write again, it starts fresh.")} onClear={() => { if (thread) { void clearThreads([thread.id]); router.replace("/messages"); } }} />
      <Sheet open={picked !== null} onClose={() => setPicked(null)} title={say("Message")} hideTitle detent="auto">
        {picked && thread && (() => {
          const mineR = (picked.reactions ?? []).find((r) => r.userId === me.id)?.emoji ?? null;
          return (
            <div className="px-4 pb-[calc(16px+var(--safe-bottom))] pt-2">
              <p className="line-clamp-3 rounded-bubble border-[.5px] border-line bg-card px-4 py-3 text-subhead">{picked.text}</p>
              <div className="mt-3 grid grid-cols-8 gap-1" aria-label={say("Reactions")}>
                {REACTIONS.map((e) => (
                  <button key={e} type="button" aria-label={mineR === e ? `Remove ${e}` : `React ${e}`} aria-pressed={mineR === e}
                    onClick={() => { reactMessage(thread.id, picked.id, mineR === e ? null : e); setPicked(null); }}
                    className={clsx("grid h-11 place-items-center rounded-full text-[22px]", mineR === e && "bg-chip")}>{e}</button>
                ))}
              </div>
              <div className="group-list mt-4">
                <Row icon={<Copy className="h-6 w-6" />} label={say("Copy")} onClick={async () => { try { await navigator.clipboard.writeText(picked.text); showToast(say("Copied")); } catch {} setPicked(null); }} />
                {picked.fromMe && <Row destructive icon={<Trash className="h-6 w-6" />} label={say("Unsend for everyone")} onClick={() => { unsendMessage(thread.id, picked.id); setPicked(null); showToast(say("Message unsent")); }} />}
              </div>
            </div>
          );
        })()}
      </Sheet>
      <ReportSheet open={sheet === "report"} onClose={() => setSheet(null)} name={first} subjectId={peer.id} />
    </div>
  );
}

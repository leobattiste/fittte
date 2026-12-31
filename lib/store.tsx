"use client";
import { loadUnit } from "./unit-choice";
import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { keepAlerts, turnOffAlerts } from "./device-alerts";
import { isLang, setLang, t as say, type Lang } from "./i18n";
import { downscale, errText, getSupabase } from "./supabase";
import type { AppNotification, Me, Message, NotificationPrefs, Reaction, Person, PublicProfile, Thread, SocialLinks } from "./types";

/* The signed-in member, their messages and notifications. Reads come from the database, writes go to it or to our server routes. */

/** Supabase Storage bucket for every member photo (profile, cuts, reviews). */
export const PHOTO_BUCKET = "photos";

const uid = () => Math.random().toString(36).slice(2, 10);

/** Keeps only http(s) links, adding https:// when missing. */
export function cleanLinks(l: SocialLinks): SocialLinks {
  const out: SocialLinks = {};
  for (const k of ["instagram", "tiktok", "facebook", "website"] as const) {
    let v = (l[k] ?? "").trim();
    if (!v) continue;
    if (!/^https?:\/\//i.test(v)) v = "https://" + v;
    try { const u = new URL(v); if (u.protocol === "http:" || u.protocol === "https:") out[k] = u.toString().slice(0, 200); } catch { /* skip */ }
  }
  return out;
}
const GUEST: Me = {
  id: "", email: "", name: "", username: null, bio: "", avatarUrl: null, city: null, state: null, languages: [], links: {},
  barber: null, payouts: false, newToRequests: false, isPrivate: false, phone: "", isAdmin: false, lang: "en", prefs: { requests: true, messages: true, email: true }, unreadNotifications: 0,
};

interface Data {
  me: Me;
  blocked: string[];
  threads: Thread[];
  notifications: AppNotification[];
}

const emptyData = (): Data => ({ me: GUEST, blocked: [], threads: [], notifications: [] });

/* ───────── Row mappers (live) ───────── */
type Row = Record<string, unknown>;
const toPerson = (r: Row): Person => ({
  id: String(r.id), name: (r.name as string) || "Member", username: (r.username as string) ?? null,
  avatarUrl: (r.avatar_url as string) ?? null,
});
interface ThreadRow { id: string; peer_id: string; peer_name: string; peer_username: string | null; peer_avatar: string | null; status: Thread["status"]; requested_by_me: boolean; unread: number; last_at: string; last_body: string | null; last_from_me: boolean | null }
interface MsgRow { id: string; thread_id: string; sender_id: string | null; body: string; flagged: boolean; created_at: string; read_at?: string | null }
interface ReactionRow { message_id: string; user_id: string; thread_id: string; emoji: string }
export const REACTIONS = ["❤️", "👍", "😂", "🙏", "😮", "😢", "🎉", "🔥"] as const;
const toThread = (r: ThreadRow, prev?: Thread): Thread => ({
  id: r.id, peer: { id: r.peer_id, name: r.peer_name || "Member", username: r.peer_username, avatarUrl: r.peer_avatar },
  status: r.status, requestedByMe: r.requested_by_me, unread: r.unread, lastAt: r.last_at, lastText: r.last_body ?? undefined,
  lastFromMe: r.last_from_me ?? undefined, messages: prev?.messages ?? [], loaded: prev?.loaded ?? false,
});
const toMsg = (r: MsgRow, me: string, reactions: Reaction[] = []): Message => ({ id: r.id, fromMe: r.sender_id === me, text: r.body, at: r.created_at, flagged: r.flagged, readAt: r.read_at ?? null, reactions });
/** Apply a change to one message wherever it lives. */
const patchMsg = (threads: Thread[], threadId: string | null, msgId: string, f: (m: Message) => Message | null): Thread[] =>
  threads.map((t) => (threadId && t.id !== threadId) || !t.messages.some((m) => m.id === msgId) ? t : {
    ...t, messages: t.messages.flatMap((m) => { if (m.id !== msgId) return [m]; const n = f(m); return n ? [n] : []; }),
  });
const withReaction = (m: Message, userId: string, emoji: string | null): Message => ({
  ...m, reactions: [...(m.reactions ?? []).filter((r) => r.userId !== userId), ...(emoji ? [{ userId, emoji }] : [])],
});

/** My message came back from the server: drop the pending bubble it replaces (their messages replace nothing). */
const dropPending = (list: Message[], m: Message) => {
  const i = m.fromMe ? list.findIndex((x) => x.id.startsWith("tmp-") && x.text.trim() === m.text) : -1;
  return i < 0 ? list : list.filter((_, j) => j !== i);
};

interface Store extends Data {
  /** Loads the list and returns how many are unread. Throws when it can't load. */
  loadNotifications: () => Promise<number>;
  markNotificationsRead: (/** Ids to leave unread. */ except?: string[]) => Promise<void>;
  /** Clears these for good. */ clearNotifications: (ids: string[]) => Promise<void>;
  setNotificationRead: (id: string, read: boolean) => Promise<void>;
  /** Hides these conversations, and what was said, from this account only. */ clearThreads: (ids: string[]) => Promise<void>;
  setThreadUnread: (id: string, unread: boolean) => Promise<void>;
  updatePrefs: (p: Partial<NotificationPrefs>) => Promise<void>;
  loadBlocked: () => Promise<Person[]>;
  deleteAccount: () => Promise<boolean>;
  /** Page language, kept on this device and, when signed in, on the account (emails use it). */
  lang: Lang;
  changeLang: (l: Lang) => void;
  session: Session | null;
  signedIn: boolean;
  /** Session and account are both known, so pages can tell a guest, a client and a barber apart. */
  ready: boolean;
  toast: string | null;
  unread: number;
  showToast: (t: string) => void;
  /** Sends signed-out visitors to sign in. Returns true when the action may proceed. */
  requireAccount: () => boolean;
  refresh: () => Promise<void>;
  loadProfile: (username: string) => Promise<PublicProfile | null>;
  uploadPhoto: (file: File) => Promise<string | null>;
  updateProfile: (patch: Partial<Pick<Me, "name" | "username" | "bio" | "avatarUrl" | "newToRequests" | "isPrivate" | "phone" | "city" | "state" | "languages" | "links">>) => Promise<boolean>;
  sendMessage: (peerId: string, text: string) => Promise<string | null>;
  /** Loads the conversation. Returns false when it can't. */
  openThread: (id: string) => Promise<boolean>;
  reactMessage: (threadId: string, msgId: string, emoji: string | null) => Promise<void>;
  unsendMessage: (threadId: string, msgId: string) => Promise<void>;
  respondThread: (id: string, accept: boolean) => Promise<void>;
  setBlocked: (peerId: string, blocked: boolean) => Promise<boolean>;
  report: (r: { subjectId: string; reason: string; details?: string; appointmentId?: string; reviewId?: string }) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
const LANG_KEY = "hb:lang";

export function AppProvider({ children }: { children: React.ReactNode }) {
  useEffect(loadUnit, []);
  const [data, setData] = useState<Data>(emptyData);
  const [loading, setLoading] = useState(true);
  const [language, setLanguage] = useState<Lang>("en");
  const [session, setSession] = useState<Session | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dataRef = useRef(data);
  dataRef.current = data;

  const showToast = useCallback((t: string) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  const fail = useCallback((e: unknown) => { showToast(say(errText(e))); }, [showToast]);

  /* ───────── Language: this device's choice, or the browser's, or the account's ───────── */
  const applyLang = useCallback((l: Lang) => {
    setLang(l); setLanguage(l); document.documentElement.lang = l;
    try { localStorage.setItem(LANG_KEY, l); } catch {}
  }, []);
  useEffect(() => {
    let l: string | null = null;
    try { l = localStorage.getItem(LANG_KEY); } catch {}
    const guess = l ?? navigator.languages?.map((x) => x.slice(0, 2)).find(isLang);
    if (isLang(guess) && guess !== "en") applyLang(guess);
  }, [applyLang]);

  /* ───────── Live loading ───────── */
  const loadAccount = useCallback(async (s: Session | null) => {
    const sb = getSupabase();
    if (!sb) return;
    if (!s) { setData(emptyData()); return; }
    let [acct, th] = await Promise.all([sb.rpc("hb_account"), sb.rpc("my_threads")]);
    // A dropped connection must not make a partner look like a guest: retry, then keep whatever was loaded before.
    for (let i = 0; i < 3 && acct.error; i++) {
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      [acct, th] = await Promise.all([sb.rpc("hb_account"), sb.rpc("my_threads")]);
    }
    if (acct.error) { showToast(say("We couldn't load your account. Check your connection and reload.")); return; }
    const a = acct.data as Row | null;
    if (!a) { setData({ ...emptyData(), me: { ...GUEST, id: s.user.id, email: s.user.email ?? "" } }); return; }
    setData((prev) => ({
      me: {
        id: String(a.id), email: s.user.email ?? "", name: (a.name as string) || (s.user.email ?? "").split("@")[0],
        username: (a.username as string) ?? null, bio: String(a.bio ?? ""), avatarUrl: (a.avatar_url as string) ?? null,
        city: (a.city as string) ?? null, state: (a.state as string) ?? null, languages: (a.languages as string[]) ?? [], links: (a.links as SocialLinks) ?? {},
        barber: (a.barber as Me["barber"]) ?? null, payouts: Boolean((a.payouts as Row | null)?.enabled),
        newToRequests: Boolean(a.new_to_requests), isPrivate: Boolean(a.is_private), phone: String(a.phone ?? ""), isAdmin: Boolean(a.is_admin), lang: isLang(a.lang) ? a.lang : "en",
        prefs: { ...GUEST.prefs, ...((a.notification_prefs as Partial<NotificationPrefs>) ?? {}) },
        unreadNotifications: Number(a.unread_notifications ?? 0),
      },
      notifications: prev.notifications,
      blocked: (a.blocked as string[]) ?? [],
      threads: th.error ? prev.threads : ((th.data ?? []) as ThreadRow[]).map((r) => toThread(r, prev.threads.find((t) => t.id === r.id))),
    }));
  }, [showToast]);
  const refresh = useCallback(async () => {
    const sb = getSupabase()!;
    const { data: s } = await sb.auth.getSession();
    await loadAccount(s.session);
  }, [loadAccount]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setLoading(false); return; }
    let first = true;
    sb.auth.getSession().then(async ({ data: s }) => {
      setSession(s.session);
      await loadAccount(s.session);
      setLoading(false);
      first = false;
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (!first && (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED")) loadAccount(s);
      if (event === "SIGNED_IN") void keepAlerts();
    });
    return () => sub.subscription.unsubscribe();
  }, [loadAccount]);

  // Realtime: new messages in any of my threads
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    const sb = getSupabase()!;
    const ch = sb.channel(`dm:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "thread_messages" }, (payload) => {
        const r = payload.new as MsgRow;
        const known = dataRef.current.threads.find((t) => t.id === r.thread_id);
        if (!known) { loadAccount(session); return; }
        const m = toMsg(r, userId);
        setData((d) => ({
          ...d,
          threads: d.threads.map((t) => t.id !== r.thread_id ? t : {
            ...t,
            messages: t.loaded && !t.messages.some((x) => x.id === m.id) ? [...dropPending(t.messages, m), m] : t.messages,
            unread: m.fromMe ? t.unread : t.unread + 1, lastAt: m.at, lastText: m.text, lastFromMe: m.fromMe,
            status: !m.fromMe && t.requestedByMe && t.status === "request" ? "accepted" : t.status,
          }).sort((a, b) => +new Date(b.lastAt ?? 0) - +new Date(a.lastAt ?? 0)),
        }));
      })
      // Read receipts: my sent messages get read_at when the other person opens the thread
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "thread_messages" }, (payload) => {
        const r = payload.new as MsgRow;
        setData((d) => ({ ...d, threads: patchMsg(d.threads, r.thread_id, r.id, (m) => ({ ...m, readAt: r.read_at ?? null })) }));
      })
      // Unsent messages disappear for both people
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "thread_messages" }, (payload) => {
        const id = (payload.old as { id?: string }).id;
        if (id) setData((d) => ({ ...d, threads: patchMsg(d.threads, null, id, () => null) }));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "thread_message_reactions" }, (payload) => {
        const r = (payload.eventType === "DELETE" ? payload.old : payload.new) as Partial<ReactionRow>;
        if (!r.message_id || !r.user_id) return;
        const emoji = payload.eventType === "DELETE" ? null : r.emoji ?? null;
        setData((d) => ({ ...d, threads: patchMsg(d.threads, null, r.message_id!, (m) => withReaction(m, r.user_id!, emoji)) }));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => {
        setData((d) => ({ ...d, me: { ...d.me, unreadNotifications: d.me.unreadNotifications + 1 } }));
      })
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [userId, session, loadAccount]);

  /* ───────── Helpers ───────── */
  const signedIn = Boolean(session);
  const requireAccount = useCallback(() => {
    if (signedIn) return true;
    window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }));
    return false;
  }, [signedIn]);
  const sb = getSupabase();
  const set = setData;
  const ready = !loading && (!session || Boolean(data.me.id));
  const unread = data.threads.reduce((n, t) => n + (t.status === "declined" ? 0 : t.unread), 0);

  /* ───────── Actions ───────── */
  const store: Store = useMemo(() => ({
    ...data, session, signedIn, ready, toast, unread, lang: language,
    showToast, requireAccount, refresh,
    changeLang: (l) => { applyLang(l); if (signedIn) void sb!.rpc("set_language", { p_lang: l }); },

    loadProfile: async (username) => {
      const { data: row, error } = await sb!.rpc("public_profile", { p_username: username });
      if (error) throw new Error(say("We couldn't load this profile. Check your connection and try again."));
      if (!row) return null;
      const r = row as Row;
      return { ...toPerson(r), bio: String(r.bio ?? ""), city: (r.city as string) ?? null, state: (r.state as string) ?? null, languages: (r.languages as string[]) ?? [] };
    },

    uploadPhoto: async (file) => {
      if (!requireAccount()) return null;
      if (!file.type.startsWith("image/")) { showToast(say("Choose a photo (JPEG, PNG, WebP or HEIC)")); return null; }
      try {
        const blob = await downscale(file);
        const ext = blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() ?? "jpg").toLowerCase();
        const path = `${data.me.id}/${Date.now()}-${uid()}.${ext}`;
        // The only upload bucket (public, images up to 10 MB, own folder only). Don't rename or remove it without changing this.
        const { error } = await sb!.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type || file.type, cacheControl: "31536000" });
        if (error) throw error;
        return sb!.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
      } catch {
        showToast(say(navigator.onLine ? "Couldn't upload that photo. Try a different one." : "You're offline. Reconnect and try again."));
        return null;
      }
    },

    updateProfile: async (patch) => {
      if (!requireAccount()) return false;
      const upd: Record<string, unknown> = {};
        if (patch.name !== undefined) {
          const name = patch.name.trim().slice(0, 60);
          const [first, ...rest] = name.split(/\s+/);
          upd.display_name = name; upd.first_name = first ?? ""; upd.last_initial = (rest.join(" ")[0] ?? "").toUpperCase();
        }
        if (patch.username !== undefined) upd.username = patch.username ? patch.username.toLowerCase() : null;
        if (patch.bio !== undefined) upd.bio = patch.bio.slice(0, 600);
        if (patch.avatarUrl !== undefined) upd.avatar_url = patch.avatarUrl;
        if (patch.newToRequests !== undefined) upd.new_to_requests = patch.newToRequests;
        if (patch.isPrivate !== undefined) upd.is_private = patch.isPrivate;
        if (patch.phone !== undefined) upd.phone = patch.phone.trim().slice(0, 24);
        const txt = (v: string | null | undefined, n: number) => (v ?? "").trim().slice(0, n) || null;
        if (patch.city !== undefined) upd.city = txt(patch.city, 60);
        if (patch.state !== undefined) upd.state = txt(patch.state, 40);
        if (patch.links !== undefined) upd.links = cleanLinks(patch.links);
        if (patch.languages !== undefined) upd.languages = patch.languages.map((x) => x.trim().slice(0, 30)).filter(Boolean).slice(0, 10);
        const { error } = await sb!.from("profiles").update(upd).eq("id", data.me.id);
        if (error) {
          showToast(say(error.message.includes("profiles_username_key") ? "That username is taken" : error.message.includes("username_not_reserved") ? "That username isn't available" : error.message.includes("username_format") ? "Usernames are 3 to 20 letters, numbers or _" : errText(error)));
          return false;
        }
        await loadAccount(session);
        return true;
    },

    sendMessage: async (peerId, text) => {
      if (!requireAccount()) return null;
      const existing = data.threads.find((t) => t.peer.id === peerId);
      const now = new Date().toISOString();
      {
        const tmp: Message = { id: `tmp-${uid()}`, fromMe: true, text, at: now, flagged: false };
        if (existing) set((d) => ({ ...d, threads: d.threads.map((t) => t.id === existing.id ? { ...t, messages: [...t.messages, tmp], lastAt: now, lastText: text, lastFromMe: true } : t) }));
        const { data: threadId, error } = await sb!.rpc("send_dm", { p_peer: peerId, p_body: text });
        if (error) {
          fail(error);
          if (existing) set((d) => ({ ...d, threads: d.threads.map((t) => t.id === existing.id ? { ...t, messages: t.messages.filter((m) => m.id !== tmp.id) } : t) }));
          return null;
        }
        if (!existing) await loadAccount(session);
        return threadId as string;
      }
    },

    openThread: async (id) => {
      const t = data.threads.find((x) => x.id === id);
      if (!t) return true;
      // Already loaded (a new message arrived while the thread is open): just mark it read
      if (t.loaded) {
        set((d) => ({ ...d, threads: d.threads.map((x) => x.id === id ? { ...x, unread: 0 } : x) }));
        if (t.unread) await sb!.rpc("mark_thread_read", { p_thread: id });
        return true;
      }
      const [{ data: rows, error }, { data: rx }] = await Promise.all([
        sb!.from("thread_messages").select("id, thread_id, sender_id, body, flagged, created_at, read_at").eq("thread_id", id).order("created_at", { ascending: false }).limit(500),
        sb!.from("thread_message_reactions").select("message_id, user_id, thread_id, emoji").eq("thread_id", id),
      ]);
      if (error) return false;
      const byMsg = new Map<string, Reaction[]>();
      for (const r of (rx ?? []) as ReactionRow[]) byMsg.set(r.message_id, [...(byMsg.get(r.message_id) ?? []), { userId: r.user_id, emoji: r.emoji }]);
      set((d) => ({ ...d, threads: d.threads.map((x) => x.id === id ? { ...x, loaded: true, unread: 0, messages: (rows as MsgRow[]).slice().reverse().map((r) => toMsg(r, d.me.id, byMsg.get(r.id))) } : x) }));
      // Builders are lazy: without await the update never runs
      if (t.unread) await sb!.rpc("mark_thread_read", { p_thread: id });
      return true;
    },

    reactMessage: async (threadId, msgId, emoji) => {
      const me = data.me.id;
      const before = data.threads.find((t) => t.id === threadId)?.messages.find((m) => m.id === msgId)?.reactions?.find((r) => r.userId === me)?.emoji ?? null;
      set((d) => ({ ...d, threads: patchMsg(d.threads, threadId, msgId, (m) => withReaction(m, me, emoji)) }));
      const { error } = await sb!.rpc("react_message", { p_message: msgId, p_emoji: emoji });
      if (error) { fail(error); set((d) => ({ ...d, threads: patchMsg(d.threads, threadId, msgId, (m) => withReaction(m, me, before)) })); }
    },

    unsendMessage: async (threadId, msgId) => {
      const t = data.threads.find((x) => x.id === threadId);
      const msg = t?.messages.find((m) => m.id === msgId);
      if (!t || !msg) return;
      set((d) => ({ ...d, threads: patchMsg(d.threads, threadId, msgId, () => null) }));
      const { error } = await sb!.rpc("unsend_message", { p_message: msgId });
      if (error) { fail(error); set((d) => ({ ...d, threads: d.threads.map((x) => x.id === threadId ? { ...x, messages: [...x.messages, msg].sort((a, b) => +new Date(a.at) - +new Date(b.at)) } : x) })); }
    },

    respondThread: async (id, accept) => {
      const { error } = await sb!.rpc("respond_thread", { p_thread: id, p_accept: accept });
      if (error) return fail(error);
      set((d) => ({ ...d, threads: accept ? d.threads.map((t) => t.id === id ? { ...t, status: "accepted" } : t) : d.threads.filter((t) => t.id !== id) }));
      showToast(say(accept ? "Request accepted" : "Request declined"));
    },

    setBlocked: async (peerId, blocked) => {
      if (!requireAccount()) return false;
      const { error } = blocked
        ? await sb!.from("blocks").insert({ blocker_id: data.me.id, blocked_id: peerId })
        : await sb!.from("blocks").delete().match({ blocker_id: data.me.id, blocked_id: peerId });
      if (error) { fail(error); return false; }
      set((d) => ({ ...d, blocked: blocked ? [...d.blocked.filter((x) => x !== peerId), peerId] : d.blocked.filter((x) => x !== peerId) }));
      return true;
    },

    report: async ({ subjectId, reason, details, appointmentId, reviewId }) => {
      if (!requireAccount()) return false;
      const { error } = reviewId ? await sb!.rpc("report_review", { p_review: reviewId, p_reason: reason, p_details: details?.trim() ?? "" }) : await sb!.from("reports").insert({ reporter_id: data.me.id, subject_id: subjectId, reason, details: details?.trim() || null, ...(appointmentId ? { appointment_id: appointmentId } : {}) });
      if (error) { fail(error); return false; }
      showToast(say("Report sent. Our team will review it."));
      return true;
    },

    loadNotifications: async () => {
      if (!session) return data.notifications.filter((n) => !n.read).length;
      const { data: rows, error } = await sb!.rpc("my_notifications");
      if (error) throw new Error(say("We couldn't load this. Check your connection and try again."));
      const list: AppNotification[] = ((rows ?? []) as Row[]).map((r) => ({
        id: String(r.id), kind: r.kind as AppNotification["kind"], createdAt: String(r.created_at), read: Boolean(r.read),
        amountCents: (r.amount_cents as number) ?? null, body: (r.body as string) ?? null, threadId: (r.thread_id as string) ?? null,
        actor: r.actor ? toPerson(r.actor as Row) : null,
      }));
      set((d) => ({ ...d, notifications: list }));
      return list.filter((n) => !n.read).length;
    },

    markNotificationsRead: async (except = []) => {
      const stay = new Set(except), now = dataRef.current.notifications, left = now.filter((n) => !n.read && stay.has(n.id)).length;
      set((d) => ({ ...d, me: { ...d.me, unreadNotifications: left }, notifications: d.notifications.map((n) => (stay.has(n.id) ? n : { ...n, read: true })) }));
      if (!session) return;
      if (!left) await sb!.rpc("mark_notifications_read"); else await sb!.rpc("set_notifications_read", { p_ids: now.filter((n) => !n.read && !stay.has(n.id)).map((n) => n.id), p_read: true });
    },

    clearNotifications: async (ids) => {
      const before = data.notifications, gone = new Set(ids), unread = before.filter((n) => gone.has(n.id) && !n.read).length;
      set((d) => ({ ...d, notifications: d.notifications.filter((n) => !gone.has(n.id)), me: { ...d.me, unreadNotifications: Math.max(0, d.me.unreadNotifications - unread) } }));
      const { error } = await sb!.rpc("clear_notifications", { p_ids: ids });
      if (error) { fail(error); set((d) => ({ ...d, notifications: before, me: { ...d.me, unreadNotifications: d.me.unreadNotifications + unread } })); }
    },
    setNotificationRead: async (id, read) => {
      const put = (to: boolean) => set((d) => ({ ...d, notifications: d.notifications.map((n) => (n.id === id ? { ...n, read: to } : n)), me: { ...d.me, unreadNotifications: Math.max(0, d.me.unreadNotifications + (to ? -1 : 1)) } }));
      put(read);
      const { error } = await sb!.rpc("set_notifications_read", { p_ids: [id], p_read: read });
      if (error) { fail(error); put(!read); }
    },
    clearThreads: async (ids) => {
      const before = data.threads;
      set((d) => ({ ...d, threads: d.threads.filter((t) => !ids.includes(t.id)) }));
      const { error } = await sb!.rpc("clear_threads", { p_ids: ids });
      if (error) { fail(error); set((d) => ({ ...d, threads: before })); }
    },
    setThreadUnread: async (id, unreadNow) => {
      const before = data.threads;
      set((d) => ({ ...d, threads: d.threads.map((t) => (t.id === id ? { ...t, unread: unreadNow ? Math.max(1, t.unread) : 0 } : t)) }));
      const { error } = await sb!.rpc("set_thread_unread", { p_thread: id, p_unread: unreadNow });
      if (error) { fail(error); set((d) => ({ ...d, threads: before })); }
    },

    updatePrefs: async (p) => {
      const next = { ...data.me.prefs, ...p };
      set((d) => ({ ...d, me: { ...d.me, prefs: next } }));
      const { error } = await sb!.from("profiles").update({ notification_prefs: next }).eq("id", data.me.id);
      if (error) { fail(error); set((d) => ({ ...d, me: { ...d.me, prefs: data.me.prefs } })); }
    },

    loadBlocked: async () => {
      const { data: rows, error } = await sb!.rpc("my_blocked");
      if (error) throw new Error(say("We couldn't load this. Check your connection and try again."));
      return ((rows ?? []) as Row[]).map((r) => toPerson(r));
    },

    deleteAccount: async () => {
      const folder = data.me.id;
      const { data: files } = await sb!.storage.from(PHOTO_BUCKET).list(folder, { limit: 1000 });
      const { error } = await sb!.rpc("delete_my_account");
      if (error) { fail(error); return false; }
      // Photos live outside the database. The session stays valid for storage until sign-out below.
      if (files?.length) await sb!.storage.from(PHOTO_BUCKET).remove(files.map((f) => `${folder}/${f.name}`)).catch(() => null);
      await sb!.auth.signOut();
      setSession(null); setData(emptyData());
      showToast(say("Your account was deleted"));
      return true;
    },

    signOut: async () => { await turnOffAlerts().catch(() => {}); await sb?.auth.signOut(); setSession(null); setData(emptyData()); },
  }), [data, session, signedIn, ready, toast, unread, language, applyLang, showToast, requireAccount, refresh, sb, set, fail, loadAccount]);

  // Actions keep one identity for the whole session (they always run the latest version), so pages that load data in
  // effects don't fetch again every time something unrelated in the store changes.
  const latest = useRef(store);
  latest.current = store;
  const [actions] = useState(() => Object.fromEntries(Object.entries(store).filter(([, v]) => typeof v === "function")
    .map(([k]) => [k, (...a: unknown[]) => (latest.current[k as keyof Store] as (...x: unknown[]) => unknown)(...a)])) as Partial<Store>);
  const value = useMemo(() => ({ ...store, ...actions }), [store, actions]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}

/** Draws the pages again when the language changes, so every t() reads the new one. */
export function Words({ children }: { children: React.ReactNode }) {
  const { lang } = useApp();
  return <Fragment key={lang}>{children}</Fragment>;
}

"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { DEMO_THREADS } from "./demo-data";
import { browseCompanions } from "./companions";
import { downscale, errText, getSupabase, supabaseConfigured } from "./supabase";
import type { AppNotification, Me, Message, NotificationPrefs, Reaction, Person, PublicProfile, Thread, ProfileDetails, SocialLinks } from "./types";

/*
 * One store, two backends.
 *  - live: Supabase is configured. Reads come from RPCs, writes go to the database and server routes.
 *  - preview: no keys. Fictional sample data that persists in localStorage.
 */
export const LIVE = supabaseConfigured;

/** Supabase Storage bucket for every member photo (avatars, posts, applications). */
export const PHOTO_BUCKET = "photos";

const uid = () => Math.random().toString(36).slice(2, 10);

const NO_DETAILS: ProfileDetails = { city: null, state: null, career: null, interests: [], languages: [], links: {} };
const toDetails = (r: Row): ProfileDetails => ({
  city: (r.city as string) ?? null, state: (r.state as string) ?? null,
  career: (r.career as string) ?? null, interests: (r.interests as string[]) ?? [], languages: (r.languages as string[]) ?? [], links: (r.links as SocialLinks) ?? {},
});
/** Keeps only http(s) links, adding https:// when missing. */
export function cleanLinks(l: SocialLinks): SocialLinks {
  const out: SocialLinks = {};
  for (const k of ["instagram", "strava", "website", "linkedin", "portfolio"] as const) {
    let v = (l[k] ?? "").trim();
    if (!v) continue;
    if (!/^https?:\/\//i.test(v)) v = "https://" + v;
    try { const u = new URL(v); if (u.protocol === "http:" || u.protocol === "https:") out[k] = u.toString().slice(0, 200); } catch { /* skip */ }
  }
  return out;
}
const GUEST: Me = {
  ...NO_DETAILS,
  id: "", email: "", name: "", username: null, bio: "", avatarUrl: null,
  partner: false, allowRequests: true, isPrivate: false, isAdmin: false, payouts: null, application: null,
  prefs: { requests: true, follows: true, messages: true, email: true }, unreadNotifications: 0,
};

interface Data {
  me: Me;
  blocked: string[];
  threads: Thread[];
  following: string[];
  notifications: AppNotification[];
}

const demoData = (): Data => ({
  me: { ...GUEST, id: "me", email: "you@example.com", name: "Leo Battiste", username: "leo", bio: "Orlando. Lifting most mornings, always up for a training partner.", unreadNotifications: 2 },
  blocked: [],
  threads: DEMO_THREADS,
  following: [],
  notifications: [
    { id: "n1", kind: "booking", createdAt: new Date(Date.now() - 864e5).toISOString(), read: false, amountCents: 5000, body: "accepted|Dorm and apartment moving help|", threadId: null, actor: { id: "u-nancy", name: "Nancy Jose", username: "nancy10", avatarUrl: null, verified: true } },
    { id: "n2", kind: "request", createdAt: new Date(Date.now() - 6 * 36e5).toISOString(), read: false, amountCents: null, body: null, threadId: "t-sam", actor: { id: "u-sam", name: "Sam Reyes", username: "samreyes", avatarUrl: null, verified: false } },
  ],
});
const emptyData = (): Data => ({ me: GUEST, blocked: [], threads: [], following: [], notifications: [] });

/* ───────── Row mappers (live) ───────── */
type Row = Record<string, unknown>;
const toPerson = (r: Row): Person => ({
  id: String(r.id), name: (r.name as string) || "Member", username: (r.username as string) ?? null,
  avatarUrl: (r.avatar_url as string) ?? null, verified: Boolean(r.verified),
});
interface ThreadRow { id: string; peer_id: string; peer_name: string; peer_username: string | null; peer_avatar: string | null; peer_student: boolean /* approved partner; legacy column name */; status: Thread["status"]; requested_by_me: boolean; unread: number; last_at: string; last_body: string | null; last_from_me: boolean | null }
interface MsgRow { id: string; thread_id: string; sender_id: string | null; body: string; flagged: boolean; created_at: string; read_at?: string | null }
interface ReactionRow { message_id: string; user_id: string; thread_id: string; emoji: string }
export const REACTIONS = ["❤️", "👍", "😂", "🙏", "😮", "😢", "🎉", "🔥"] as const;
const toThread = (r: ThreadRow, prev?: Thread): Thread => ({
  id: r.id, peer: { id: r.peer_id, name: r.peer_name || "Member", username: r.peer_username, avatarUrl: r.peer_avatar, verified: r.peer_student },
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
  markNotificationsRead: () => Promise<void>;
  setFollow: (userId: string, on: boolean) => Promise<boolean>;
  updatePrefs: (p: Partial<NotificationPrefs>) => Promise<void>;
  loadBlocked: () => Promise<Person[]>;
  deleteAccount: () => Promise<boolean>;
  mode: "preview" | "live";
  session: Session | null;
  signedIn: boolean;
  hydrated: boolean;
  loading: boolean;
  /** Session and account are both known, so pages can tell a guest, a client and a partner apart. */
  ready: boolean;
  onboarded: boolean;
  toast: string | null;
  unread: number;
  showToast: (t: string) => void;
  /** Sends signed-out visitors to sign in. Returns true when the action may proceed. */
  requireAccount: () => boolean;
  refresh: () => Promise<void>;
  loadProfile: (username: string) => Promise<PublicProfile | null>;
  uploadPhoto: (file: File) => Promise<string | null>;
  /** The partner application now has a saved draft: switch "Become a partner" to "Continue partner application" right away. */
  markApplicationStarted: () => void;
  updateProfile: (patch: Partial<Pick<Me, "name" | "username" | "bio" | "avatarUrl" | "allowRequests" | "isPrivate"> & ProfileDetails>) => Promise<boolean>;
  sendMessage: (peerId: string, text: string) => Promise<string | null>;
  /** Loads the conversation. Returns false when it can't. */
  openThread: (id: string) => Promise<boolean>;
  reactMessage: (threadId: string, msgId: string, emoji: string | null) => Promise<void>;
  unsendMessage: (threadId: string, msgId: string) => Promise<void>;
  respondThread: (id: string, accept: boolean) => Promise<void>;
  setBlocked: (peerId: string, blocked: boolean) => Promise<boolean>;
  report: (r: { subjectId: string; reason: string; details?: string; bookingId?: string }) => Promise<void>;
  finishOnboarding: () => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
const DEMO_KEY = "fittte:demo:v1"; // preview mode only
const ONBOARD_KEY = "fittte:onboarded";
const OLD_ONBOARD_KEY = "fellowsheap:onboarded";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(LIVE ? emptyData : demoData);
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(LIVE);
  const [onboarded, setOnboarded] = useState(true);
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
  const fail = useCallback((e: unknown) => { showToast(errText(e)); }, [showToast]);

  /* ───────── Preview persistence ───────── */
  useEffect(() => {
    try {
      if (localStorage.getItem(OLD_ONBOARD_KEY) === "1") { localStorage.setItem(ONBOARD_KEY, "1"); localStorage.removeItem(OLD_ONBOARD_KEY); }
      setOnboarded(localStorage.getItem(ONBOARD_KEY) === "1");
      if (!LIVE) {
        const raw = localStorage.getItem(DEMO_KEY);
        if (raw) setData({ ...demoData(), ...JSON.parse(raw) });
      }
    } catch {}
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated || LIVE) return;
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(data));
    } catch {}
  }, [data, hydrated]);
  /* ───────── Live loading ───────── */
  const loadAccount = useCallback(async (s: Session | null) => {
    const sb = getSupabase();
    if (!sb) return;
    if (!s) { setData(emptyData()); return; }
    let [acct, th] = await Promise.all([sb.rpc("my_account"), sb.rpc("my_threads")]);
    // A dropped connection must not make a partner look like a guest: retry, then keep whatever was loaded before.
    for (let i = 0; i < 3 && acct.error; i++) {
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      [acct, th] = await Promise.all([sb.rpc("my_account"), sb.rpc("my_threads")]);
    }
    if (acct.error) { showToast("We couldn't load your account. Check your connection and reload."); return; }
    const a = acct.data as Row | null;
    if (!a) { setData({ ...emptyData(), me: { ...GUEST, id: s.user.id, email: s.user.email ?? "" } }); return; }
    setData((prev) => ({
      me: {
        ...toDetails(a),
        id: String(a.id), email: s.user.email ?? "", name: (a.name as string) || (s.user.email ?? "").split("@")[0],
        username: (a.username as string) ?? null, bio: String(a.bio ?? ""), avatarUrl: (a.avatar_url as string) ?? null,
        partner: Boolean(a.partner ?? a.student),
        allowRequests: a.allow_requests !== false, isPrivate: Boolean(a.is_private), isAdmin: Boolean(a.is_admin),
        payouts: (a.payouts as Me["payouts"]) ?? null,
        application: a.application ? {
          identity: ((a.application as Row).identity as NonNullable<Me["application"]>["identity"]) ?? "none", identityError: ((a.application as Row).identity_error as string) ?? null,
          feePaid: Boolean((a.application as Row).fee_paid), started: Boolean((a.application as Row).started), submitted: Boolean((a.application as Row).submitted),
        } : null,
        prefs: { ...GUEST.prefs, ...((a.notification_prefs as Partial<NotificationPrefs>) ?? {}) },
        unreadNotifications: Number(a.unread_notifications ?? 0),
      },
      following: (a.following_ids as string[]) ?? [],
      notifications: prev.notifications,
      blocked: (a.blocked as string[]) ?? [],
      threads: th.error ? prev.threads : ((th.data ?? []) as ThreadRow[]).map((r) => toThread(r, prev.threads.find((t) => t.id === r.id))),
    }));
  }, [showToast]);
  const refresh = useCallback(async () => {
    if (!LIVE) return;
    const sb = getSupabase()!;
    const { data: s } = await sb.auth.getSession();
    await loadAccount(s.session);
  }, [loadAccount]);

  useEffect(() => {
    if (!LIVE) return;
    const sb = getSupabase()!;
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
    });
    return () => sub.subscription.unsubscribe();
  }, [loadAccount]);

  // Realtime: new messages in any of my threads
  const userId = session?.user.id;
  useEffect(() => {
    if (!LIVE || !userId) return;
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
  const signedIn = LIVE ? Boolean(session) : true;
  const requireAccount = useCallback(() => {
    if (signedIn) return true;
    window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }));
    return false;
  }, [signedIn]);
  const sb = getSupabase();
  const set = setData;
  const ready = LIVE ? !loading && (!session || Boolean(data.me.id)) : hydrated;
  const unread = data.threads.reduce((n, t) => n + (t.status === "declined" || t.lastFromMe ? 0 : t.unread), 0);

  /* ───────── Actions ───────── */
  const store: Store = useMemo(() => ({
    ...data, mode: LIVE ? "live" : "preview", session, signedIn, hydrated, loading, ready, onboarded, toast, unread,
    showToast, requireAccount, refresh,

    loadProfile: async (username) => {
      if (!LIVE) {
        const me = data.me;
        if (username === me.username || username === me.id) {
          return { ...NO_DETAILS, city: me.city, state: me.state, career: me.career, interests: me.interests, languages: me.languages, links: me.links, id: me.id, name: me.name, username: me.username, avatarUrl: me.avatarUrl, verified: me.partner, bio: me.bio, joined: new Date().toISOString(), allowRequests: me.allowRequests, limited: false, followers: 3, following: data.following.length, iFollow: false };
        }
        const p = data.threads.find((t) => t.peer.username === username || t.peer.id === username)?.peer
          ?? (await browseCompanions().then((l) => l.map((x) => x.person).find((x) => x && (x.username === username || x.id === username)))
            .then((x) => (x ? { id: x.id, name: x.name, username: x.username, avatarUrl: x.avatarUrl, verified: true } : undefined)));
        if (!p) return null;
        return { ...p, ...NO_DETAILS, bio: "", joined: new Date(Date.now() - 90 * 864e5).toISOString(), allowRequests: true, limited: false, followers: 12 + (data.following.includes(p.id) ? 1 : 0), following: 4, iFollow: data.following.includes(p.id) };
      }
      const { data: row, error } = await sb!.rpc("public_profile", { p_username: username });
      if (error) throw new Error("We couldn't load this profile. Check your connection and try again.");
      if (!row) return null;
      const r = row as Row;
      return { ...toPerson(r), ...toDetails(r), bio: String(r.bio ?? ""), joined: String(r.joined), allowRequests: r.allow_requests !== false, limited: Boolean(r.limited),
        followers: Number(r.followers ?? 0), following: Number(r.following ?? 0), iFollow: Boolean(r.i_follow) };
    },

    uploadPhoto: async (file) => {
      if (!requireAccount()) return null;
      if (!file.type.startsWith("image/")) { showToast("Choose a photo (JPEG, PNG, WebP or HEIC)"); return null; }
      if (LIVE) {
        try {
          const blob = await downscale(file);
          const ext = blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() ?? "jpg").toLowerCase();
          const path = `${data.me.id}/${Date.now()}-${uid()}.${ext}`;
          // The only upload bucket (public, images up to 10 MB, own folder only). Don't rename or remove it without changing this.
          const { error } = await sb!.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type || file.type, cacheControl: "31536000" });
          if (error) throw error;
          return sb!.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
        } catch {
          showToast(navigator.onLine ? `Couldn't upload ${file.name}. Try a different photo.` : "You're offline. Reconnect and try the upload again.");
          return null;
        }
      }
      const blob = await downscale(file, 720, 0.8);
      return await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(blob); });
    },

    markApplicationStarted: () => set((d) => d.me.application?.started ? d : ({
      ...d, me: { ...d.me, application: { identity: "none", identityError: null, feePaid: false, submitted: false, ...d.me.application, started: true } },
    })),

    updateProfile: async (patch) => {
      if (!requireAccount()) return false;
      if (LIVE) {
        const upd: Record<string, unknown> = {};
        if (patch.name !== undefined) {
          const name = patch.name.trim().slice(0, 60);
          const [first, ...rest] = name.split(/\s+/);
          upd.display_name = name; upd.first_name = first ?? ""; upd.last_initial = (rest.join(" ")[0] ?? "").toUpperCase();
        }
        if (patch.username !== undefined) upd.username = patch.username ? patch.username.toLowerCase() : null;
        if (patch.bio !== undefined) upd.bio = patch.bio.slice(0, 600);
        if (patch.avatarUrl !== undefined) upd.avatar_url = patch.avatarUrl;
        if (patch.allowRequests !== undefined) upd.allow_requests = patch.allowRequests;
        if (patch.isPrivate !== undefined) upd.is_private = patch.isPrivate;
        const txt = (v: string | null | undefined, n: number) => (v ?? "").trim().slice(0, n) || null;
        if (patch.city !== undefined) upd.city = txt(patch.city, 60);
        if (patch.state !== undefined) upd.state = txt(patch.state, 40);
        if (patch.career !== undefined) upd.career = txt(patch.career, 200);
        if (patch.interests !== undefined) upd.interests = patch.interests.map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 25);
        if (patch.links !== undefined) upd.links = cleanLinks(patch.links);
        if (patch.languages !== undefined) upd.languages = patch.languages.map((x) => x.trim().slice(0, 30)).filter(Boolean).slice(0, 10);
        const { error } = await sb!.from("profiles").update(upd).eq("id", data.me.id);
        if (error) {
          showToast(error.message.includes("profiles_username_key") ? "That username is taken" : error.message.includes("username_not_reserved") ? "That username isn't available" : error.message.includes("username_format") ? "Usernames are 3 to 20 letters, numbers or _" : errText(error));
          return false;
        }
        await loadAccount(session);
        return true;
      }
      set((d) => ({ ...d, me: { ...d.me, ...patch, ...(patch.links ? { links: cleanLinks(patch.links) } : {}) } }));
      return true;
    },

    sendMessage: async (peerId, text) => {
      if (!requireAccount()) return null;
      const existing = data.threads.find((t) => t.peer.id === peerId);
      const now = new Date().toISOString();
      if (LIVE) {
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
      const msg: Message = { id: uid(), fromMe: true, text, at: now, flagged: /venmo|cash ?app|zelle|paypal|\d{3}[\s.-]?\d{3}[\s.-]?\d{4}/i.test(text) };
      if (existing) {
        set((d) => ({ ...d, threads: d.threads.map((t) => t.id === existing.id ? { ...t, status: t.status === "request" && !t.requestedByMe ? "accepted" : t.status, messages: [...t.messages, msg], lastAt: now, lastText: text, lastFromMe: true } : t) }));
        // Preview: pretend the other person reads it a moment later
        setTimeout(() => set((d) => ({ ...d, threads: patchMsg(d.threads, existing.id, msg.id, (m) => ({ ...m, readAt: new Date().toISOString() })) })), 2500);
        return existing.id;
      }
      const peer = data.threads.find((t) => t.peer.id === peerId)?.peer ?? { id: peerId, name: "Member", username: null, avatarUrl: null, verified: false };
      const id = uid();
      set((d) => ({ ...d, threads: [{ id, peer, status: "request", requestedByMe: true, unread: 0, loaded: true, messages: [msg], lastAt: now, lastText: text, lastFromMe: true }, ...d.threads] }));
      return id;
    },

    openThread: async (id) => {
      const t = data.threads.find((x) => x.id === id);
      if (!t) return true;
      if (!LIVE) { if (t.unread) set((d) => ({ ...d, threads: d.threads.map((x) => x.id === id ? { ...x, unread: 0 } : x) })); return true; }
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
      if (!LIVE) return;
      const { error } = await sb!.rpc("react_message", { p_message: msgId, p_emoji: emoji });
      if (error) { fail(error); set((d) => ({ ...d, threads: patchMsg(d.threads, threadId, msgId, (m) => withReaction(m, me, before)) })); }
    },

    unsendMessage: async (threadId, msgId) => {
      const t = data.threads.find((x) => x.id === threadId);
      const msg = t?.messages.find((m) => m.id === msgId);
      if (!t || !msg) return;
      set((d) => ({ ...d, threads: patchMsg(d.threads, threadId, msgId, () => null) }));
      if (!LIVE) return;
      const { error } = await sb!.rpc("unsend_message", { p_message: msgId });
      if (error) { fail(error); set((d) => ({ ...d, threads: d.threads.map((x) => x.id === threadId ? { ...x, messages: [...x.messages, msg].sort((a, b) => +new Date(a.at) - +new Date(b.at)) } : x) })); }
    },

    respondThread: async (id, accept) => {
      if (LIVE) { const { error } = await sb!.rpc("respond_thread", { p_thread: id, p_accept: accept }); if (error) return fail(error); }
      set((d) => ({ ...d, threads: accept ? d.threads.map((t) => t.id === id ? { ...t, status: "accepted" } : t) : d.threads.filter((t) => t.id !== id) }));
      showToast(accept ? "Request accepted" : "Request declined");
    },

    setBlocked: async (peerId, blocked) => {
      if (!requireAccount()) return false;
      if (LIVE) {
        const { error } = blocked
          ? await sb!.from("blocks").insert({ blocker_id: data.me.id, blocked_id: peerId })
          : await sb!.from("blocks").delete().match({ blocker_id: data.me.id, blocked_id: peerId });
        if (error) { fail(error); return false; }
      }
      set((d) => ({ ...d, blocked: blocked ? [...d.blocked.filter((x) => x !== peerId), peerId] : d.blocked.filter((x) => x !== peerId) }));
      return true;
    },

    report: async ({ subjectId, reason, details, bookingId }) => {
      if (!requireAccount()) return;
      if (LIVE) {
        const { error } = await sb!.from("reports").insert({ reporter_id: data.me.id, subject_id: subjectId, reason, details: details?.trim() || null, ...(bookingId ? { booking_id: bookingId } : {}) });
        if (error) return fail(error);
      }
      showToast("Report sent. Our team will review it.");
    },

    loadNotifications: async () => {
      if (!LIVE || !session) return data.notifications.filter((n) => !n.read).length;
      const { data: rows, error } = await sb!.rpc("my_notifications");
      if (error) throw new Error("We couldn't load your notifications. Check your connection and try again.");
      const list: AppNotification[] = ((rows ?? []) as Row[]).map((r) => ({
        id: String(r.id), kind: r.kind as AppNotification["kind"], createdAt: String(r.created_at), read: Boolean(r.read),
        amountCents: (r.amount_cents as number) ?? null, body: (r.body as string) ?? null, threadId: (r.thread_id as string) ?? null,
        actor: r.actor ? toPerson(r.actor as Row) : null,
      }));
      set((d) => ({ ...d, notifications: list }));
      return list.filter((n) => !n.read).length;
    },

    markNotificationsRead: async () => {
      set((d) => ({ ...d, me: { ...d.me, unreadNotifications: 0 }, notifications: d.notifications.map((n) => ({ ...n, read: true })) }));
      if (LIVE && session) await sb!.rpc("mark_notifications_read");
    },

    setFollow: async (userId, on) => {
      if (!requireAccount()) return false;
      set((d) => ({ ...d, following: on ? [...d.following, userId] : d.following.filter((x) => x !== userId) }));
      if (LIVE) {
        const { error } = await sb!.rpc("set_follow", { p_user: userId, p_on: on });
        if (error) { fail(error); set((d) => ({ ...d, following: on ? d.following.filter((x) => x !== userId) : [...d.following, userId] })); return false; }
      }
      showToast(on ? "Following" : "Unfollowed");
      return true;
    },

    updatePrefs: async (p) => {
      const next = { ...data.me.prefs, ...p };
      set((d) => ({ ...d, me: { ...d.me, prefs: next } }));
      if (LIVE) {
        const { error } = await sb!.from("profiles").update({ notification_prefs: next }).eq("id", data.me.id);
        if (error) { fail(error); set((d) => ({ ...d, me: { ...d.me, prefs: data.me.prefs } })); }
      }
    },

    loadBlocked: async () => {
      if (!LIVE) return data.threads.map((t) => t.peer).filter((p) => data.blocked.includes(p.id));
      const { data: rows, error } = await sb!.rpc("my_blocked");
      if (error) throw new Error("We couldn't load your blocked list. Try again.");
      return ((rows ?? []) as Row[]).map((r) => toPerson({ ...r, verified: false }));
    },

    deleteAccount: async () => {
      if (!LIVE) { showToast("Preview: nothing to delete"); return false; }
      const folder = data.me.id;
      const { data: files } = await sb!.storage.from(PHOTO_BUCKET).list(folder, { limit: 1000 });
      const { error } = await sb!.rpc("delete_my_account");
      if (error) { fail(error); return false; }
      // Photos live outside the database. The session stays valid for storage until sign-out below.
      if (files?.length) await sb!.storage.from(PHOTO_BUCKET).remove(files.map((f) => `${folder}/${f.name}`)).catch(() => null);
      await sb!.auth.signOut();
      setSession(null); setData(emptyData());
      showToast("Your account was deleted");
      return true;
    },

    finishOnboarding: () => { try { localStorage.setItem(ONBOARD_KEY, "1"); } catch {} setOnboarded(true); },
    signOut: async () => { await sb?.auth.signOut(); setSession(null); setData(emptyData()); },
  }), [data, session, signedIn, hydrated, loading, ready, onboarded, toast, unread, showToast, requireAccount, refresh, sb, set, fail, loadAccount]);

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

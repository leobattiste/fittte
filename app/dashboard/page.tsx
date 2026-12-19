"use client";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { Avatar } from "@/components/ui";
import { Tabs, TabPanel } from "@/components/tabs";
import { BookingList } from "@/components/booking-list";
import { myBookings, type Booking } from "@/lib/bookings-api";
import { getCompanion, setCompanionStatus, dollarsPerHour, availabilityLabel, methodsOf, type CompanionDetail, type Review as ServiceReview } from "@/lib/companions";
import { METHOD_LABEL } from "@/lib/companions-catalog";
import { profileHref } from "@/lib/links";
import { dollars } from "@/lib/format";
import { EditProfileSheet } from "@/components/edit-profile-sheet";
import { PartnerApplication } from "@/components/partner-application";

type Tab = "bookings" | "companion" | "customers" | "reviews" | "profile";
const TABS: { value: Tab; label: string }[] = [
  { value: "bookings", label: "Bookings" }, { value: "companion", label: "Partner" }, { value: "customers", label: "Customers" },
  { value: "reviews", label: "Reviews" }, { value: "profile", label: "Profile" },
];
const UPCOMING = new Set(["requested", "accepted", "paid"]);
const EARNED = new Set(["completed"]);

export default function Page() { return <Suspense><Dashboard /></Suspense>; }

/** Approved partners run their business here: bookings, partner profile, customers, reviews and profile. */
function Dashboard() {
  const { me, signedIn, showToast } = useApp();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t.value === params.get("tab"))?.value) ?? "bookings");
  useEffect(() => { const t = TABS.find((x) => x.value === params.get("tab"))?.value; if (t) setTab(t); }, [params]);
  const [list, setList] = useState<Booking[] | null>(null);
  const [reviews, setReviews] = useState<{ rating: number | null; count: number; jobs: number; items: ServiceReview[] } | null>(null);

  const load = useCallback(() => myBookings().then((l) => setList(l.filter((b) => b.partnerId === me.id))).catch((e) => { showToast((e as Error).message); setList([]); }), [me.id, showToast]);
  useEffect(() => { if (signedIn && me.id) load(); }, [signedIn, me.id, load]);
  const [companion, setCompanion] = useState<CompanionDetail | null | undefined>(undefined);
  const loadCompanion = useCallback(() => {
    if (!me.id) return;
    getCompanion(me.id).then((d) => {
      setCompanion(d);
      setReviews({ rating: d?.rating ?? null, count: d?.reviews ?? 0, jobs: d?.jobs ?? 0, items: d?.reviewList ?? [] });
    }).catch(() => { setCompanion(null); setReviews({ rating: null, count: 0, jobs: 0, items: [] }); });
  }, [me.id]);
  useEffect(() => { loadCompanion(); }, [loadCompanion]);
  // No partner profile yet: start on the Companion tab.
  useEffect(() => { if (companion === null && !params.get("tab")) setTab("companion"); }, [companion, params]);

  const stats = useMemo(() => {
    const l = list ?? [];
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    const earned = l.filter((b) => EARNED.has(b.status)).reduce((n, b) => n + b.amountCents - b.feeCents, 0);
    const thisMonth = l.filter((b) => EARNED.has(b.status) && new Date(b.startsAt) >= month).reduce((n, b) => n + b.amountCents - b.feeCents, 0);
    return { earned, thisMonth, upcoming: l.filter((b) => UPCOMING.has(b.status)).length, requests: l.filter((b) => b.status === "requested").length };
  }, [list]);

  if (!signedIn) return <div className="px-4"><h1 className="text-largetitle font-bold">Dashboard</h1><p className="mt-2 text-body text-charcoal-60"><button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))} className="underline underline-offset-4">Sign in</button> to see your dashboard.</p></div>;
  if (!me.partner) return <PartnerApplication />;

  return (
    <div className="min-w-0 pb-10">
      <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">Dashboard</h1><Link href="/dashboard/payouts" className="pressable inline-flex min-h-[46px] items-center rounded-full border border-line px-5 text-body">Earnings</Link></div>
      {!me.payouts?.enabled && getSupabase() && (
        <div className="mx-4 mt-2 rounded-[20px] border border-[#F79009] bg-[#FFFAEB] p-4 lg:max-w-[720px]" role="status">
          <p className="text-headline">You&apos;re hidden from Partners</p>
          <p className="mt-1 text-body">Clients can&apos;t find or book you until your payout account can take payments.</p>
          <Link href="/dashboard/payouts" className="mt-3 inline-flex h-[40px] items-center rounded-full bg-forest px-4 text-body text-cream">{me.payouts?.connected ? "Finish payout setup" : "Set up payouts"}</Link>
        </div>
      )}
      <div className="mt-2 grid grid-cols-3 gap-2 px-4 lg:max-w-[720px]">
        <Stat label="This month" value={list ? dollars(stats.thisMonth) : "—"} note="earned" />
        <Stat label="Upcoming" value={list ? String(stats.upcoming) : "—"} note={stats.requests ? `${stats.requests} to answer` : undefined} />
        <Stat label="Rating" value={reviews?.rating != null && reviews.count ? `★ ${reviews.rating.toFixed(1)}` : "New"} note={reviews?.count ? `${reviews.count} ${reviews.count === 1 ? "review" : "reviews"}` : undefined} />
      </div>

      <div className="mx-4 mt-5"><Tabs id="dashboard" label="Dashboard" value={tab} onChange={setTab} options={TABS} /></div>
      <TabPanel id="dashboard" value="bookings" selected={tab}><BookingList side="partner" list={list} load={load} highlight={params.get("b")} /></TabPanel>
      <TabPanel id="dashboard" value="companion" selected={tab}><CompanionSummary c={companion} reload={loadCompanion} /></TabPanel>
      <TabPanel id="dashboard" value="customers" selected={tab}><Customers list={list} /></TabPanel>
      <TabPanel id="dashboard" value="reviews" selected={tab}><Reviews data={reviews} /></TabPanel>
      <TabPanel id="dashboard" value="profile" selected={tab}><ProfileTab earned={stats.earned} jobs={reviews?.jobs ?? 0} /></TabPanel>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-[20px] border border-line p-3">
      <p className="truncate text-subhead text-charcoal-60">{label}</p>
      <p className="mt-0.5 truncate text-title3 font-semibold">{value}</p>
      {note && <p className="truncate text-footnote text-charcoal-60">{note}</p>}
    </div>
  );
}

/** Everyone who has booked you, most recent first. */
function Customers({ list }: { list: Booking[] | null }) {
  const people = useMemo(() => {
    const by = new Map<string, { peer: NonNullable<Booking["peer"]>; count: number; spent: number; last: string }>();
    for (const b of list ?? []) {
      if (!b.peer) continue;
      const c = by.get(b.peer.id) ?? { peer: b.peer, count: 0, spent: 0, last: b.startsAt };
      c.count += 1;
      if (b.status === "paid" || b.status === "completed") c.spent += b.amountCents - b.feeCents;
      if (b.startsAt > c.last) c.last = b.startsAt;
      by.set(b.peer.id, c);
    }
    return [...by.values()].sort((a, b) => b.last.localeCompare(a.last));
  }, [list]);

  if (list === null) return <div className="mt-4 space-y-2.5 px-4">{[0, 1].map((i) => <div key={i} className="h-[80px] animate-pulse rounded-[20px] bg-cream-200" />)}</div>;
  if (!people.length) return <p className="mt-6 px-4 text-subhead text-charcoal-60">People who book you show up here.</p>;
  return (
    <ul className="mt-4 grid gap-2.5 px-4 md:grid-cols-2">
      {people.map(({ peer, count, spent, last }) => (
        <li key={peer.id} className="flex items-center gap-3 rounded-[20px] border border-line p-3">
          <Link href={profileHref({ username: peer.username, id: peer.id })} aria-label={peer.name}><Avatar person={peer} size={52} /></Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-headline font-semibold">{peer.name}</p>
            <p className="truncate text-body">{count} {count === 1 ? "booking" : "bookings"}{spent ? ` · ${dollars(spent)}` : ""}</p>
            <p className="truncate text-subhead text-charcoal-60">Last {new Date(last).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</p>
          </div>
          <Link href={`/messages/new?to=${peer.id}&name=${encodeURIComponent(peer.name)}`} className="pressable inline-flex h-[40px] shrink-0 items-center rounded-full border border-line px-4 text-body">Message</Link>
        </li>
      ))}
    </ul>
  );
}

function Reviews({ data }: { data: { rating: number | null; count: number; items: ServiceReview[] } | null }) {
  if (data === null) return <div className="mt-4 space-y-2.5 px-4">{[0, 1].map((i) => <div key={i} className="h-[72px] animate-pulse rounded-[20px] bg-cream-200" />)}</div>;
  if (!data.items.length) return <p className="mt-6 px-4 text-subhead text-charcoal-60">Clients can review you after a completed booking. Reviews show here and on your profile.</p>;
  return (
    <div className="mt-4 px-4">
      {data.rating != null && <p className="text-headline font-semibold">★ {data.rating.toFixed(1)} <span className="font-normal text-charcoal-60">· {data.count} {data.count === 1 ? "review" : "reviews"}</span></p>}
      <ul className="mt-3 space-y-2.5">{data.items.map((r, i) => (
        <li key={i} className="rounded-[20px] border border-line p-4">
          <p className="text-body"><span className="font-semibold">{r.author}</span> <span className="text-charcoal-60">· {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} · {new Date(r.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</span></p>
          {r.body && <p className="mt-1 text-body text-charcoal-60">{r.body}</p>}
        </li>
      ))}</ul>
    </div>
  );
}

function ProfileTab({ earned, jobs }: { earned: number; jobs: number }) {
  const { me } = useApp();
  const [editing, setEditing] = useState(false);
  const row = "pressable flex min-h-[46px] items-center justify-between rounded-full border border-line px-5 text-body";
  return (
    <div className="mt-4 space-y-4 px-4 lg:max-w-[720px]">
      <div className="flex items-center gap-3.5 rounded-[20px] border border-line p-4">
        <Avatar person={{ id: me.id || "me", name: me.name || "?", avatarUrl: me.avatarUrl }} size={64} />
        <div className="min-w-0">
          <p className="truncate text-headline font-semibold">{me.name}</p>
          {me.username && <p className="truncate text-subhead text-charcoal-60">@{me.username}</p>}
          <p className="truncate text-subhead text-charcoal-60">{jobs} {jobs === 1 ? "job" : "jobs"} done · {dollars(earned)} earned</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Link href={profileHref({ username: me.username, id: me.id })} className={row}>View public profile<span aria-hidden>›</span></Link>
        <button type="button" onClick={() => setEditing(true)} className={row}>Edit profile<span aria-hidden>›</span></button>
        <Link href="/dashboard/payouts" className={row}>Earnings<span aria-hidden>›</span></Link>
        <Link href="/dashboard/companion" className={row}>Edit partner profile<span aria-hidden>›</span></Link>
      </div>
      <EditProfileSheet open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}

/** Your partner profile at a glance, with Edit and Go live / Pause. */
function CompanionSummary({ c, reload }: { c: CompanionDetail | null | undefined; reload: () => void }) {
  const { me, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  if (c === undefined) return <div className="mt-4 px-4"><div className="h-[140px] animate-pulse rounded-[20px] bg-cream-200" /></div>;
  if (c === null) return (
    <div className="mt-6 max-w-[560px] px-4">
      <h2 className="text-title3 font-semibold">Set up your partner profile</h2>
      <p className="mt-1 text-body text-charcoal-60">Pick the workouts and sports you do, your hourly rate, and when you&apos;re free. Clients book you from your profile.</p>
      <Link href="/dashboard/companion" className="mt-4 inline-flex h-[46px] items-center rounded-full bg-forest px-5 text-body text-cream">Get started</Link>
    </div>
  );
  const flip = async () => {
    setBusy(true);
    try { await setCompanionStatus(me.id, c.status === "active" ? "paused" : "active"); showToast(c.status === "active" ? "Paused. You're hidden from Partners." : "You're live"); reload(); }
    catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-4 space-y-4 px-4 lg:max-w-[720px]">
      <div className="rounded-[20px] border border-line p-4">
        <p className="text-subhead text-charcoal-60">{c.status === "active" ? "Live. Clients can find and book you." : c.status === "paused" ? "Paused. You're hidden from Partners." : "Draft. Finish and go live to be bookable."}</p>
        <p className="mt-2 text-headline font-semibold">{c.activities.length} {c.activities.length === 1 ? "activity" : "activities"}</p>
        <p className="line-clamp-2 text-body">{c.activities.join(", ") || "None picked yet"}</p>
        <p className="mt-2 text-body">{methodsOf(c.rates).map((m) => `${METHOD_LABEL[m]} ${dollarsPerHour(c.rates[m]!)}`).join(" · ") || "No rate set yet"}</p>
        <p className="text-subhead text-charcoal-60">{availabilityLabel(c.availability)} · {c.recurring ? "Takes weekly bookings" : "One-time only"}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/dashboard/companion" className="pressable inline-flex h-[46px] items-center rounded-full bg-forest px-5 text-body text-cream">Edit</Link>
          {c.status !== "draft" && <button type="button" disabled={busy} onClick={flip} className="pressable inline-flex h-[46px] items-center rounded-full border border-line px-5 text-body">{c.status === "active" ? "Pause" : "Go live"}</button>}
          <Link href={profileHref({ username: me.username, id: me.id })} className="pressable inline-flex h-[46px] items-center rounded-full border border-line px-5 text-body">View profile</Link>
        </div>
      </div>
    </div>
  );
}

"use client";
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Flag, Ban, Share, UserRound, Edit, UserCheck, UserAdd } from "@/components/hi";
import { useApp } from "@/lib/store";
import { Tabs, TabPanel } from "@/components/tabs";
import { Portrait, Button, Empty, Group, LoadError, Row, Sheet } from "@/components/ui";
import { ReportSheet } from "@/components/report-sheet";
import type { PublicProfile } from "@/lib/types";
import { profileHref } from "@/lib/links";
import { getCompanion, type CompanionDetail } from "@/lib/companions";
import { CompanionTab, BookingSheet } from "@/components/companion-view";
import { EditProfileSheet } from "@/components/edit-profile-sheet";
import { listFeed, type Post } from "@/lib/posts";
import { PostComposer } from "@/components/post-composer";
import { PostCard } from "@/components/post-card";
import { locationLabel, linkText, safeHref } from "@/lib/profile-fields";

export default function ProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const router = useRouter();
  const { loadProfile, me, ready, requireAccount, setBlocked, showToast, signedIn, setFollow, following } = useApp();
  const [p, setP] = useState<PublicProfile | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<"activities" | "feed" | "about">("activities");
  const [companion, setCompanion] = useState<CompanionDetail | null | undefined>(undefined);
  const [booking, setBooking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<null | "more" | "report">(null);

  const pid = p?.id;
  useEffect(() => { if (pid) getCompanion(pid).then((c) => { setCompanion(c); if (!c) setTab((t) => (t === "activities" ? "feed" : t)); }).catch(() => { setCompanion(null); setTab((t) => (t === "activities" ? "feed" : t)); }); }, [pid]);
  // Reload your own page after you edit it. JSON keeps this from firing when nothing changed.
  const own = JSON.stringify([me.id, me.name, me.username, me.bio, me.avatarUrl, me.city, me.state, me.career, me.interests, me.languages, me.links]);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setFailed(false);
    loadProfile(decodeURIComponent(username)).then((x) => { if (live) setP(x); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [ready, username, loadProfile, own, attempt]);

  if (failed && !p) return <LoadError text="We couldn't load this profile. Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />;

  if (p === undefined || (p && companion === undefined)) return (
    <div aria-busy="true" aria-label="Loading profile" className="animate-pulse px-4 pt-2">
      <div className="h-[104px] w-[104px] rounded-[24px] bg-card" />
      <div className="mt-4 h-8 w-48 rounded-full bg-card" />
      <div className="mt-2 h-4 w-24 rounded-full bg-card" />
      <div className="mt-4 flex gap-2"><div className="h-[50px] flex-1 rounded-full bg-card" /><div className="h-[50px] flex-1 rounded-full bg-card" /><div className="h-[50px] w-[50px] rounded-full bg-card" /></div>
      <div className="mt-6 h-[46px] rounded-full bg-card" />
      <div className="mt-6 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-card bg-card" />)}</div>
    </div>
  );
  if (p === null) return <Empty page icon={<UserRound className="h-6 w-6" />} title="Profile not found" text="This person may have changed their username or isn't available." action={<Link href="/partners"><Button variant="tinted">Find a partner</Button></Link>} />;

  const mine = p.id === me.id;
  const first = p.name.split(" ")[0];
  const iFollow = following.includes(p.id);
  const message = () => { if (!requireAccount()) return; router.push(`/messages/new?to=${p.id}&name=${encodeURIComponent(p.name)}`); };
  const share = async () => {
    const url = `${location.origin}${profileHref(p)}`;
    try { if (navigator.share) await navigator.share({ title: p.name, url }); else { await navigator.clipboard.writeText(url); showToast("Link copied"); } } catch {}
    setSheet(null);
  };

  return (
    <div className="pb-8">
      {/* Desktop: the profile is a header band across the page, tabs fill the space below */}
      <div className="lg:mx-4 lg:flex lg:items-center lg:gap-10 lg:pb-2">
      <div className="px-4 pt-1 lg:flex lg:flex-1 lg:items-center lg:gap-7 lg:px-0">
        <div className="h-[104px] w-[104px] shrink-0 overflow-hidden rounded-[24%] lg:h-[128px] lg:w-[128px]">
          <Portrait person={p} className="h-full w-full" initialsClass="text-[36px]" />
        </div>
        <div className="min-w-0 lg:max-w-[560px]">
        <div className="mt-4 flex items-center gap-1.5 lg:mt-0">
          <h1 className="text-largetitle font-bold">{p.name}</h1>
        </div>
        {p.username && <p className="text-subhead text-muted">@{p.username}{companion?.idVerified ? " · ID verified" : ""}</p>}
        </div>
      </div>

      <div className="mt-4 flex gap-2 px-4 lg:mt-0 lg:w-[380px] lg:shrink-0 lg:px-0">
        {mine ? (
          <Button variant="tinted" className="w-full flex-1" onClick={() => setEditing(true)}><Edit className="h-6 w-6" />Edit profile</Button>
        ) : (
          <>
            {companion?.status === "active" && <Button className="flex-1" onClick={() => setBooking(true)}>Book</Button>}
            <Button variant="tinted" className="flex-1" onClick={message} disabled={!p.allowRequests}>{p.allowRequests ? "Message" : "No messages"}</Button>
          </>
        )}
        <button onClick={() => setSheet("more")} aria-label="More" className="pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full bg-chip">
          <MoreHorizontal className="h-6 w-6" />
        </button>
      </div>
      </div>

      <div className="mx-4 mt-6"><Tabs id="profile" label="Profile" value={tab} onChange={setTab}
        options={[...(companion ? [{ value: "activities" as const, label: "Training" }] : []), { value: "feed" as const, label: "Posts" }, { value: "about" as const, label: "About" }]} /></div>
      <TabPanel id="profile" value="about" selected={tab}><About p={p} mine={mine} /></TabPanel>
      {mine && <EditProfileSheet open={editing} onClose={() => setEditing(false)} />}
      {companion && <TabPanel id="profile" value="activities" selected={tab}><CompanionTab c={companion} mine={mine} onBook={() => { if (requireAccount()) setBooking(true); }} /></TabPanel>}
      {companion && !mine && <BookingSheet c={companion} open={booking} onClose={() => setBooking(false)} />}
      <TabPanel id="profile" value="feed" selected={tab}><ProfileFeed userId={p.id} mine={mine} first={first} canPost={mine && me.partner} /></TabPanel>

      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title={p.name} detent="auto">
        <Group className="!pt-0">
          {!mine && <Row icon={iFollow ? <UserCheck className="h-6 w-6" /> : <UserAdd className="h-6 w-6" />} label={iFollow ? `Unfollow ${first}` : `Follow ${first}`} onClick={() => { setSheet(null); if (requireAccount()) void setFollow(p.id, !iFollow); }} />}
          <Row icon={<Share className="h-6 w-6" />} label="Share profile" onClick={() => void share()} />
          {!mine && signedIn && <Row icon={<Flag className="h-6 w-6" />} label={`Report ${first}`} onClick={() => setSheet("report")} />}
          {!mine && signedIn && <Row destructive icon={<Ban className="h-6 w-6" />} label={`Block ${first}`} onClick={async () => { setSheet(null); if (!requireAccount()) return; if (!(await setBlocked(p.id, true))) return; showToast(`${first} blocked`); router.push("/partners"); }} />}
        </Group>
      </Sheet>
      <ReportSheet open={sheet === "report"} onClose={() => setSheet(null)} name={first} subjectId={p.id} />
    </div>
  );
}

function About({ p, mine }: { p: PublicProfile; mine: boolean }) {
  const personal: [string, string | null][] = [["Location", locationLabel(p)], ["Fitness goals", p.career], ["Languages", p.languages.join(", ") || null]];
  const links: [string, string][] = [];
  for (const [label, url] of [["Instagram", p.links.instagram], ["Strava", p.links.strava], ["Website", p.links.website]] as const) {
    const href = safeHref(url); if (href) links.push([label, href]);
  }
  const filledPersonal = personal.filter(([, value]) => value);
  if (!p.bio && !filledPersonal.length && !p.interests.length && !links.length && !p.limited) {
    return <p className="mt-6 px-4 text-subhead text-muted">{mine
      ? <><Link href="/profile?edit=1" className="underline underline-offset-4">Add a bio, your fitness goals, favorite activities and links</Link> so clients can get to know you.</>
      : "No profile details yet."}</p>;
  }
  const details = (rows: [string, string | null][]) => <dl className="group-list">{rows.map(([label, value]) => (
    <div key={label} className="px-4 py-3"><dt className="text-subhead text-muted">{label}</dt><dd className="mt-0.5 whitespace-pre-line text-body">{value}</dd></div>
  ))}</dl>;
  return <div className="mx-4 mt-6 space-y-7 lg:max-w-[760px]">
    {p.bio && <section aria-label="Bio"><h2 className="mb-2 px-4 text-subhead text-muted">Bio</h2><p className="panel whitespace-pre-line p-4 text-body">{p.bio}</p></section>}
    {filledPersonal.length > 0 && <section aria-label="Details">
      <h2 className="mb-2 px-4 text-subhead text-muted">{mine ? "About you" : "Details"}</h2>{details(filledPersonal)}
    </section>}
    {p.interests.length > 0 && <section aria-label="Favorite activities">
      <h2 className="mb-2 px-4 text-subhead text-muted">Favorite activities</h2>
      <ul className="panel flex flex-wrap gap-2 p-4">{p.interests.map((x) => <li key={x} className="tag">{x}</li>)}</ul>
    </section>}
    {p.limited && <p className="text-subhead text-muted">{p.name.split(" ")[0]} keeps the rest of their profile private. It shows once you&apos;ve messaged or booked with them.</p>}
    {links.length > 0 && <section aria-label="Links"><h2 className="mb-2 px-4 text-subhead text-muted">Links</h2>
      <dl className="group-list">{links.map(([label, href]) => <div key={label} className="px-4 py-3">
        <dt className="text-subhead text-muted">{label}</dt>
        <dd className="mt-0.5 text-body text-link"><a href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-words">{linkText(href)}</a></dd>
      </div>)}</dl>
    </section>}
  </div>;
}


/** A partner's posts as a 3-column grid; each opens the post. Partners can post from here. */
function ProfileFeed({ userId, mine, first, canPost }: { userId: string; mine: boolean; first: string; canPost: boolean }) {
  const [items, setItems] = useState<Post[] | null>(null);
  const [compose, setCompose] = useState(false);
  const load = useCallback(() => { listFeed("author", userId).then(setItems).catch(() => setItems([])); }, [userId]);
  useEffect(() => { load(); }, [load]);
  if (!items) return <div className="skeleton mx-4 mt-4 aspect-[4/5] rounded-card" />;
  return (
    <div className="mx-auto mt-4 max-w-[560px]">
      {mine && canPost && <div className="px-4 pb-4"><Button variant="tinted" className="w-full" onClick={() => setCompose(true)}>New post</Button></div>}
      {items.length === 0
        ? <p className="px-4 text-subhead text-muted">{mine ? (canPost ? "Share your first workout photo." : "Only partners can post.") : `${first} hasn't posted yet.`}</p>
        : items.map((p) => <PostCard key={p.id} post={p} onDeleted={() => setItems((l) => l?.filter((x) => x.id !== p.id) ?? null)} />)}
      {mine && <PostComposer open={compose} onClose={() => setCompose(false)} onPosted={load} />}
    </div>
  );
}

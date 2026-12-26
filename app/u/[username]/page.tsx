"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Rating, SaveButton, Stars } from "@/components/barber-bits";
import { MoreHorizontal, Share } from "@/components/hi";
import { MemberMenu } from "@/components/report-sheet";
import { TabPanel, Tabs } from "@/components/tabs";
import { Avatar, Button, Empty, Group, linkButton, LoadError, Row, Sheet, Skeleton } from "@/components/ui";
import { categoryName, getBarber, mapsLink, payNames, placeName, rulesOf, specialtyName, whereText, type BarberDetail, type Photo } from "@/lib/barbers";
import { dollars, shortDate } from "@/lib/format";
import { clockText, count, dateIn, DAY_KEYS, dayName, lengthText, t, weekday, whenText } from "@/lib/i18n";
import { bookHref } from "@/lib/links";
import { linkText, safeHref } from "@/lib/profile-fields";
import { SITE } from "@/lib/site";
import { useApp } from "@/lib/store";
import type { PublicProfile } from "@/lib/types";

type Tab = "services" | "cuts" | "reviews" | "about";

export default function ProfilePage() {
  const who = decodeURIComponent(String(useParams().username));
  const { ready, loadProfile, me } = useApp();
  const [b, setB] = useState<BarberDetail | null | undefined>(undefined);
  const [person, setPerson] = useState<PublicProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try { const d = await getBarber(who); if (!d) setPerson(await loadProfile(who)); setB(d); } catch { setFailed(true); }
  }, [who, loadProfile]);
  useEffect(() => { if (ready) void load(); }, [ready, load, me.id]);

  if (failed) return <LoadError text={t("We couldn't load this page. Check your connection and try again.")} onRetry={() => void load()} />;
  if (b === undefined) return <div className="px-4"><Skeleton className="h-[120px]" /><Skeleton className="mt-4 h-[380px]" /></div>;
  if (b) return <BarberPage b={b} />;
  return person ? <MemberPage p={person} /> : <Empty page title={t("This page isn't available")} text={t("The link may be old, or the barber may have closed their page.")} action={<Link href="/barbers" className={linkButton.tinted}>{t("Find a barber")}</Link>} />;
}

function BarberPage({ b }: { b: BarberDetail }) {
  const { me, showToast, requireAccount } = useApp();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("services");
  const [menu, setMenu] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const mine = b.id === me.id, live = b.status === "live", place = [b.shopName, b.address, [b.city, b.state].filter(Boolean).join(", ")].filter(Boolean).join(", ");
  const share = async () => {
    const url = `${SITE}/@${b.username ?? b.id}`;
    if (navigator.share) { await navigator.share({ title: b.name, url }).catch(() => {}); return; }
    await navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(url));
  };
  const total = b.services.filter((s) => picked.includes(s.id)), price = total.reduce((n, s) => n + s.priceCents, 0), minutes = total.reduce((n, s) => n + s.minutes, 0);
  const bookIt = bookHref(b, picked.length ? `?s=${picked.join(",")}` : "");
  const today = weekday(dateIn(new Date(), b.timezone));

  const actions = mine ? <Link href="/dashboard?tab=setup" className={`${linkButton.tinted} flex-1`}>{t("Edit your page")}</Link> : <>
    {live && <Link href={bookIt} className={`${linkButton.filled} flex-1`}>{t("Book")}</Link>}
    <Button variant="tinted" className="flex-1" onClick={() => { if (requireAccount()) router.push(`/messages/new?to=${b.id}`); }}>{t("Message")}</Button></>;

  return (
    <>
      <header className="px-4">
        <div className="flex items-start gap-4">
          <Avatar person={b} size={88} />
          <div className="min-w-0 flex-1 pt-1">
            <h1 className="text-title1 [overflow-wrap:anywhere]">{b.name}</h1>
            <p className="text-subhead text-muted">{whereText(b)}</p>
            <p className="mt-1 text-subhead"><Rating b={b} />{b.years ? <span className="text-muted"> · {count(b.years, "{n} year cutting", "{n} years cutting")}</span> : null}</p>
          </div>
        </div>
        {!live && <p className="note-warn mt-4 text-subhead" role="status">{mine ? b.status === "paused" ? t("Your page is paused. Only you can see it.") : t("Only you can see this page until it's live.") : t("This barber isn't taking bookings right now.")}</p>}
        <p className="mt-4 text-body">{b.next ? t("Next opening: {when}", { when: whenText(b.next, b.timezone) }) : live ? t("Fully booked for the next two weeks") : ""}</p>
        <div className="mt-4 flex gap-2 lg:max-w-[560px]">{actions}
          {!mine && <SaveButton barber={b.id} saved={b.saved} className="!h-[50px] !w-[50px] shrink-0 bg-chip" />}
          {mine && <button type="button" aria-label={t("Share")} onClick={() => void share()} className="pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full bg-chip"><Share className="h-6 w-6" /></button>}
          {!mine && <button type="button" aria-label={t("More")} onClick={() => setMenu(true)} className="pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full bg-chip"><MoreHorizontal className="h-6 w-6" /></button>}
        </div>
      </header>

      {b.photos.some((p) => p.featured) && <div className="no-scrollbar mt-5 flex gap-1.5 overflow-x-auto px-4">{b.photos.filter((p) => p.featured).map((p) => <button key={p.id} type="button" onClick={() => setPhoto(p)} className="pressable h-[170px] w-[136px] shrink-0 overflow-hidden rounded-[18px] bg-fill"><img src={p.url} alt={p.caption || t("A cut by {name}", { name: b.name })} className="h-full w-full object-cover" /></button>)}</div>}
      {b.specialties.length > 0 && <div className="mt-4 flex flex-wrap gap-2 px-4">{b.specialties.map((k) => <span key={k} className="tag">{specialtyName(k)}</span>)}</div>}

      <div className="mx-4 mt-6"><Tabs id="barber" label={t("Barber page")} value={tab} onChange={setTab} options={[{ value: "services", label: t("Services") }, { value: "cuts", label: t("Cuts") }, { value: "reviews", label: b.reviews ? `${t("Reviews")} (${b.reviews})` : t("Reviews") }, { value: "about", label: t("About") }]} /></div>

      <TabPanel id="barber" value="services" selected={tab} className="px-4 pt-3">
        {!b.services.length ? <p className="text-subhead text-muted">{t("No services yet.")}</p> :
          <ul className="group-list lg:max-w-[760px]">{b.services.map((s) => {
            const on = picked.includes(s.id), body = <>
              {s.photoUrl && <img src={s.photoUrl} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-[14px] object-cover" />}
              <span className="min-w-0 flex-1"><span className="block text-body">{s.name}</span>
                <span className="block text-subhead text-muted">{[lengthText(s.minutes), categoryName(s.category)].join(" · ")}</span>
                {s.description && <span className="mt-1 block text-subhead">{s.description}</span>}
                {s.depositCents > 0 && <span className="mt-1 block text-subhead text-muted">{t("{amount} deposit to book", { amount: dollars(s.depositCents) })}</span>}</span>
              <span className="shrink-0 text-body tabular-nums">{dollars(s.priceCents)}</span></>;
            return <li key={s.id}>{live && !mine ? <button type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="flex w-full items-start gap-4 p-4 text-left">{body}<Tick on={on} /></button> : <div className="flex items-start gap-4 p-4">{body}</div>}</li>;
          })}</ul>}
        <p className="px-4 pt-2 text-footnote text-muted">{b.instant ? t("Booked right away.") : t("The barber confirms each request.")} {t("Free to cancel until {n} hours before.", { n: b.cancelHours })}</p>
      </TabPanel>

      <TabPanel id="barber" value="cuts" selected={tab} className="px-4 pt-3">
        {!b.photos.length ? <p className="text-subhead text-muted">{t("No photos yet.")}</p> :
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">{b.photos.map((p) => <button key={p.id} type="button" onClick={() => setPhoto(p)} className="pressable aspect-[4/5] overflow-hidden rounded-[16px] bg-fill">
            <img src={p.url} alt={p.caption || t("A cut by {name}", { name: b.name })} loading="lazy" className="h-full w-full object-cover" /></button>)}</div>}
      </TabPanel>

      <TabPanel id="barber" value="reviews" selected={tab} className="px-4 pt-3">
        {!b.reviewList.length ? <p className="text-subhead text-muted">{t("No reviews yet. Only people who had an appointment can leave one.")}</p> :
          <ul className="flex flex-col gap-3 lg:max-w-[760px]">{b.reviewList.map((r) => <li key={r.id} className="card p-4">
            <div className="flex items-center justify-between gap-3"><span className="truncate text-headline">{r.author.split(" ")[0]}</span><Stars value={r.rating} /></div>
            {r.body && <p className="mt-2 text-body [overflow-wrap:anywhere]">{r.body}</p>}
            {r.photoUrl && <img src={r.photoUrl} alt={t("Photo from {name}", { name: r.author.split(" ")[0] })} loading="lazy" className="mt-3 max-h-[280px] rounded-[18px]" />}
            <p className="mt-2 text-footnote text-muted">{t("Verified appointment")} · {shortDate(r.createdAt)}</p></li>)}</ul>}
      </TabPanel>

      <TabPanel id="barber" value="about" selected={tab}><div className="lg:grid lg:grid-cols-2 lg:gap-4">
        <div>
          {b.bio && <Group header={t("About")}><p className="whitespace-pre-line p-4 text-body [overflow-wrap:anywhere]">{b.bio}</p></Group>}
          <Group header={t("Good to know")}>
            {b.languages.length > 0 && <Row label={t("Speaks")} detail={b.languages.map((l) => t(l)).join(", ")} />}
            {b.payMethods.length > 0 && <Row label={t("Takes")} detail={payNames(b.payMethods)} />}
            {(["instagram", "tiktok", "facebook", "website"] as const).map((k) => { const h = safeHref(b.links?.[k]); return h && <Row key={k} label={{ instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", website: t("Website") }[k]} detail={<a href={h} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{linkText(h)}</a>} />; })}
          </Group>
          <Group header={t("Booking rules")}>{rulesOf(b).map(([l, d]) => <Row key={l} label={l} detail={d} />)}</Group>
          <p className="px-8 pt-3 text-footnote text-muted">{t("The barber confirmed they hold the license their state requires. We don't check it ourselves.")}</p>
        </div>
        <div>
          {b.place !== "shop" ? <Group header={placeName(b.place)}><Row label={[b.shopName, [b.city, b.state].filter(Boolean).join(", ")].filter(Boolean).join(", ")} sub={b.place === "mobile" ? t("Comes to you, up to {n} miles from {city}.", { n: b.travelMiles ?? 0, city: b.city ?? "" }) : t("You get the address once your appointment is confirmed.")} /></Group>
          : <Group header={t("Shop")}><Row label={b.shopName ?? t("Shop")} sub={[b.address, [b.city, b.state].filter(Boolean).join(", "), b.directions].filter(Boolean).join(", ")} /><a href={mapsLink(place)} target="_blank" rel="noopener noreferrer" className="block"><Row label={t("Directions")} chevron /></a></Group>}
          <Group header={t("Hours")}>{[...DAY_KEYS.slice(1), DAY_KEYS[0]].map((d) => { const h = b.hours[d]; return <Row key={d} label={<span className={d === today ? "font-semibold" : ""}>{dayName(d)}</span>} detail={h ? `${clockText(h.from)} – ${clockText(h.to)}` : t("Closed")} />; })}</Group>
        </div>
      </div></TabPanel>

      {picked.length > 0 && <div className="footer-fade sticky bottom-0 z-10 mt-4 px-4 pb-[calc(12px+var(--safe-bottom))] pt-8"><Link href={bookIt} className={`${linkButton.filled} w-full justify-between lg:max-w-[760px]`}><span>{t("Pick a time")}</span><span className="tabular-nums">{dollars(price)} · {lengthText(minutes)}</span></Link></div>}
      <Sheet open={Boolean(photo)} onClose={() => setPhoto(null)} title={photo?.caption || b.name}>{photo && <div className="px-4">
        <img src={photo.url} alt={photo.caption || t("A cut by {name}", { name: b.name })} className="mx-auto max-h-[70dvh] rounded-card" /></div>}</Sheet>
      <MemberMenu open={menu} onClose={() => setMenu(false)} person={b} onShare={() => void share()} />
    </>
  );
}

function Tick({ on }: { on: boolean }) {
  return <span aria-hidden className={`mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-footnote ${on ? "bg-ink text-paper" : "bg-chip"}`}>{on ? "✓" : ""}</span>;
}

/** Someone who isn't a barber: only a name and a photo, for the people they message or book. */
function MemberPage({ p }: { p: PublicProfile }) {
  const { me, requireAccount } = useApp();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  return (
    <div className="px-4">
      <div className="flex items-center gap-4"><Avatar person={p} size={88} /><div className="min-w-0"><h1 className="text-title1 [overflow-wrap:anywhere]">{p.name}</h1><p className="text-subhead text-muted">{[p.username && `@${p.username}`, p.city].filter(Boolean).join(" · ")}</p></div></div>
      {p.bio && <p className="mt-4 whitespace-pre-line text-body">{p.bio}</p>}
      <div className="mt-5 flex gap-2">{p.id === me.id ? <Link href="/profile?edit=1" className={linkButton.tinted}>{t("Edit profile")}</Link> : <><Button onClick={() => { if (requireAccount()) router.push(`/messages/new?to=${p.id}`); }}>{t("Message")}</Button><Button variant="tinted" onClick={() => setMenu(true)}>{t("More")}</Button></>}</div>
      <MemberMenu open={menu} onClose={() => setMenu(false)} person={p} />
    </div>
  );
}

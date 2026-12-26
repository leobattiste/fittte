"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Rating, SaveButton, Stars } from "@/components/barber-bits";
import { Gallery } from "@/components/gallery";
import { MoreHorizontal, Share } from "@/components/hi";
import { MemberMenu } from "@/components/report-sheet";
import { Avatar, Button, Empty, Group, linkButton, LoadError, Row, Sheet, Skeleton } from "@/components/ui";
import { getBarber, mapsLink, payNames, rulesOf, specialtyName, whereText, type BarberDetail } from "@/lib/barbers";
import { dollars, shortDate } from "@/lib/format";
import { clockText, count, dateIn, DAY_KEYS, dayName, lengthText, t, weekday, whenText } from "@/lib/i18n";
import { bookHref } from "@/lib/links";
import { linkText, safeHref } from "@/lib/profile-fields";
import { SITE } from "@/lib/site";
import { useApp } from "@/lib/store";
import type { PublicProfile } from "@/lib/types";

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

/** The photos first, then who it is, what they cut and for how much, what people say, and where and when. */
function BarberPage({ b }: { b: BarberDetail }) {
  const { me, showToast, requireAccount } = useApp();
  const router = useRouter();
  const [menu, setMenu] = useState(false), [week, setWeek] = useState(false), [allReviews, setAllReviews] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const mine = b.id === me.id, live = b.status === "live", city = [b.city, b.state].filter(Boolean).join(", "), address = [b.shopName, b.address, city].filter(Boolean).join(", ");
  const share = async () => {
    const url = `${SITE}/@${b.username ?? b.id}`;
    if (navigator.share) { await navigator.share({ title: b.name, url }).catch(() => {}); return; }
    await navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(url));
  };
  const total = b.services.filter((s) => picked.includes(s.id)), price = total.reduce((n, s) => n + s.priceCents, 0), minutes = total.reduce((n, s) => n + s.minutes, 0);
  const bookIt = bookHref(b, picked.length ? `?s=${picked.join(",")}` : "");
  const today = weekday(dateIn(new Date(), b.timezone)), hoursOf = (d: (typeof DAY_KEYS)[number]) => { const h = b.hours[d]; return h ? `${clockText(h.from)} – ${clockText(h.to)}` : t("Closed"); };
  // Featured photos first, the same order as the card on the Barbers list.
  const photos = [...b.photos.filter((p) => p.featured), ...b.photos.filter((p) => !p.featured)], open = photo === null ? null : photos[photo];
  const reviews = allReviews ? b.reviewList : b.reviewList.slice(0, 3);
  const links = (["instagram", "tiktok", "facebook", "website"] as const).map((k) => [k, safeHref(b.links?.[k])] as const).filter(([, h]) => h);
  const round = "pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full bg-chip";
  const heading = "px-4 pt-8 text-title3";

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <div className="px-4 lg:sticky lg:top-[92px]">{photos.length ? <Gallery counter photos={photos.map((p) => p.url)} alt={t("A cut by {name}", { name: b.name })} onOpen={setPhoto} className="aspect-square w-full rounded-card" /> : <div className="panel p-4 text-subhead text-muted">{t("No photos yet.")}</div>}</div>
      <div className="min-w-0">
        <header className="px-4 pt-5 lg:pt-0">
          <div className="flex items-center gap-4">
            <Avatar person={b} size={72} />
            <div className="min-w-0 flex-1">
              <h1 className="text-title1 font-semibold [overflow-wrap:anywhere]">{b.name}</h1>
              <p className="mt-0.5 text-body">{b.reviews ? <a href="#reviews"><Rating b={b} /></a> : <Rating b={b} />}{b.years ? <span className="text-muted"> · {count(b.years, "{n} year cutting", "{n} years cutting")}</span> : null}</p>
              <p className="mt-0.5 text-subhead text-muted">{whereText(b)}</p>
            </div>
          </div>
          {!live && <p className="note-warn mt-4 text-subhead" role="status">{mine ? b.status === "paused" ? t("Your page is paused. Only you can see it.") : t("Only you can see this page until it's live.") : t("This barber isn't taking bookings right now.")}</p>}
          <div className="mt-4 flex gap-2">
            {mine ? <Link href="/dashboard?tab=setup" className={`${linkButton.tinted} flex-1`}>{t("Edit your page")}</Link> : <Button variant="tinted" className="flex-1" onClick={() => { if (requireAccount()) router.push(`/messages/new?to=${b.id}`); }}>{t("Message")}</Button>}
            {!mine && <SaveButton barber={b.id} saved={b.saved} className="!h-[50px] !w-[50px] shrink-0 bg-chip" />}
            <button type="button" aria-label={t("Share")} onClick={() => void share()} className={round}><Share className="h-6 w-6" /></button>
            {!mine && <button type="button" aria-label={t("More")} onClick={() => setMenu(true)} className={round}><MoreHorizontal className="h-6 w-6" /></button>}
          </div>
          {b.specialties.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{b.specialties.map((k) => <span key={k} className="tag">{specialtyName(k)}</span>)}</div>}
        </header>

        <h2 className={heading}>{t("Services")}</h2>
        <Group className="!pt-3" footer={<>{b.instant ? t("Booked right away.") : t("The barber confirms each request.")} {t("Free to cancel until {n} hours before.", { n: b.cancelHours })}</>}>
          {!b.services.length ? <p className="p-4 text-subhead text-muted">{t("No services yet.")}</p> : b.services.map((s) => {
            const on = picked.includes(s.id), body = <>
              {s.photoUrl && <img src={s.photoUrl} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-[14px] object-cover" />}
              <span className="min-w-0 flex-1"><span className="block text-headline">{s.name}</span>
                <span className="mt-0.5 block text-subhead text-muted">{lengthText(s.minutes)}{s.depositCents > 0 ? ` · ${t("{amount} deposit to book", { amount: dollars(s.depositCents) })}` : ""}</span>
                {s.description && <span className="mt-0.5 block text-subhead text-muted">{s.description}</span>}</span>
              <span className="shrink-0 text-headline tabular-nums">{dollars(s.priceCents)}</span></>;
            return live && !mine ? <button key={s.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="flex w-full items-start gap-3 p-4 text-left transition-colors active:bg-ink/5">{body}<Tick on={on} /></button> : <div key={s.id} className="flex items-start gap-3 p-4">{body}</div>;
          })}
        </Group>

        <h2 id="reviews" className={`${heading} scroll-mt-[76px]`}>{t("Reviews")}</h2>
        {!b.reviewList.length ? <p className="px-4 pt-1.5 text-subhead text-muted">{t("No reviews yet. Only people who had an appointment can leave one.")}</p> : <>
          <Group className="!pt-3">{reviews.map((r) => <div key={r.id} className="p-4">
            <div className="flex items-center justify-between gap-3"><span className="truncate text-headline">{r.author.split(" ")[0]}</span><Stars value={r.rating} /></div>
            {r.body && <p className="mt-1.5 text-body [overflow-wrap:anywhere]">{r.body}</p>}
            {r.photoUrl && <img src={r.photoUrl} alt={t("Photo from {name}", { name: r.author.split(" ")[0] })} loading="lazy" className="mt-3 max-h-[280px] rounded-[18px]" />}
            <p className="mt-1.5 text-footnote text-muted">{t("Verified appointment")} · {shortDate(r.createdAt)}</p></div>)}
            {b.reviewList.length > reviews.length && <Row label={t("See all {n} reviews", { n: b.reviewList.length })} onClick={() => setAllReviews(true)} chevron />}
          </Group></>}

        <h2 className={heading}>{t("Where and when")}</h2>
        <Group className="!pt-3">
          {b.place === "shop" ? <><Row label={b.shopName ?? t("Shop")} sub={[b.address, city, b.directions].filter(Boolean).join(", ")} /><a href={mapsLink(address)} target="_blank" rel="noopener noreferrer" className="block"><Row label={t("Directions")} chevron /></a></>
            : <Row label={[b.shopName, city].filter(Boolean).join(", ")} sub={b.place === "mobile" ? t("Comes to you, up to {n} miles from {city}.", { n: b.travelMiles ?? 0, city: b.city ?? "" }) : t("You get the address once your appointment is confirmed.")} />}
          {week ? [...DAY_KEYS.slice(1), DAY_KEYS[0]].map((d) => <Row key={d} label={<span className={d === today ? "font-semibold" : ""}>{dayName(d)}</span>} detail={hoursOf(d)} />)
            : <Row label={t("Today")} detail={hoursOf(today)} />}
          {!week && <Row label={t("All hours")} onClick={() => setWeek(true)} chevron />}
        </Group>

        <h2 className={heading}>{t("About")}</h2>
        <Group className="!pt-3">
          {b.bio && <p className="whitespace-pre-line p-4 text-body [overflow-wrap:anywhere]">{b.bio}</p>}
          {b.languages.length > 0 && <Row label={t("Speaks")} detail={b.languages.map((l) => t(l)).join(", ")} />}
          {b.payMethods.length > 0 && <Row label={t("Takes")} detail={payNames(b.payMethods)} />}
          {links.map(([k, h]) => <Row key={k} label={{ instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", website: t("Website") }[k]} detail={<a href={h!} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{linkText(h!)}</a>} />)}
        </Group>

        <h2 className={heading}>{t("Booking rules")}</h2>
        <Group className="!pt-3" footer={t("The barber confirmed they hold the license their state requires. We don't check it ourselves.")}>{rulesOf(b).map(([l, d]) => <Row key={l} label={l} sub={d} />)}</Group>

        {live && !mine && <div className="footer-fade sticky bottom-0 z-10 mt-4 px-4 pb-[calc(12px+var(--safe-bottom))] pt-8"><div className="glass flex items-center gap-3 rounded-[33px] py-2 pl-5 pr-2">
          <p className="min-w-0 flex-1" aria-live="polite"><span className="block truncate text-headline tabular-nums">{picked.length ? `${dollars(price)} · ${lengthText(minutes)}` : b.fromCents != null ? t("From {price}", { price: dollars(b.fromCents) }) : ""}</span><span className="block truncate text-footnote text-muted">{b.next ? t("Next: {when}", { when: whenText(b.next, b.timezone, undefined, true) }) : t("Fully booked for two weeks")}</span></p>
          <Link href={bookIt} className={`${linkButton.filled} shrink-0`}>{picked.length ? t("Pick a time") : t("Book")}</Link>
        </div></div>}
      </div>
      <Sheet open={Boolean(open)} onClose={() => setPhoto(null)} title={open?.caption || b.name}>{open && <div className="px-4"><Gallery key={photo} counter start={photo!} photos={photos.map((p) => p.url)} alt={t("A cut by {name}", { name: b.name })} className="aspect-[4/5] max-h-[70dvh] w-full rounded-card" /></div>}</Sheet>
      <MemberMenu open={menu} onClose={() => setMenu(false)} person={b} onShare={() => void share()} />
    </div>
  );
}

function Tick({ on }: { on: boolean }) {
  return <span aria-hidden className={`mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-footnote ${on ? "bg-ink text-paper" : "shadow-[inset_0_0_0_1.5px_var(--faint)]"}`}>{on ? "✓" : ""}</span>;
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

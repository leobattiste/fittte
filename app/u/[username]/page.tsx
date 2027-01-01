"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Rating, useSaved } from "@/components/barber-bits";
import { Gallery } from "@/components/gallery";
import { Check, Share } from "@/components/icons";
import { HeaderSlot } from "@/components/back";
import { MemberMenu } from "@/components/report-sheet";
import { ShareSheet } from "@/components/share-sheet";
import { Reviews } from "@/components/reviews";
import { PlansHere } from "@/components/subscriptions";
import { TabPanel, Tabs } from "@/components/tabs";
import { Avatar, Button, Empty, Group, linkButton, LoadError, Row, Sheet, Skeleton } from "@/components/ui";
import { byCategory, categoryName, getBarber, mapsLink, offerName, openText, payNames, photosOf, rulesOf, whereText, type BarberDetail } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { clockText, count, dateIn, DAY_KEYS, dayName, lengthText, t, weekday, whenText } from "@/lib/i18n";
import { bookHref, profileHref } from "@/lib/links";
import { dealLine, dealsFor, offText } from "@/lib/offers";
import { linkText, safeHref } from "@/lib/profile-fields";
import { SITE } from "@/lib/site";
import { useApp } from "@/lib/store";
import { far } from "@/lib/units";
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
  if (b) return <BarberPage b={b} onChange={() => void load()} />;
  return person ? <MemberPage p={person} /> : <Empty page title={t("This page isn't available")} text={t("The link may be old, or the barber may have closed their page.")} action={<Link href="/barbers" className={linkButton.tinted}>{t("Find a barber")}</Link>} />;
}

type Tab = "details" | "services" | "subscriptions" | "reviews";
/** The photos, who it is, and Book, Message and ···. Under them the tabs, open on what they offer: details (about, where, hours, policy, links), services, subscriptions when they sell any, and what people say. All photos have their own page. */
function BarberPage({ b, onChange }: { b: BarberDetail; onChange: () => void }) {
  const { me, requireAccount } = useApp();
  const router = useRouter();
  const [picks, setTab] = useState<Tab>("services"), sells = Boolean(b.sub || b.plans?.length), tab = picks === "subscriptions" && !sells ? "services" : picks;
  const [photo, setPhoto] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [saved, toggleSaved] = useSaved(b.id, b.saved);
  const mine = b.id === me.id, live = b.status === "live" && (b.taking !== false || b.id === me.id), city = [b.city, b.state].filter(Boolean).join(", "), address = [b.shopName, b.address, city].filter(Boolean).join(", ");
  const [sharing, setSharing] = useState(false);
  const total = b.services.filter((s) => picked.includes(s.id)), price = total.reduce((n, s) => n + s.priceCents, 0);
  const today = weekday(dateIn(new Date(), b.timezone)), hoursOf = (d: (typeof DAY_KEYS)[number]) => { const h = b.hours[d]; return h ? `${clockText(h.from)} – ${clockText(h.to)}` : t("Closed"); };
  const photos = photosOf(b), open = photo === null ? null : photos[photo];
  const links = (["instagram", "tiktok", "facebook", "website"] as const).map((k) => [k, safeHref(b.links?.[k])] as const).filter(([, h]) => h);
  const round = "pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full glass-ctl";
  const hours = openText(b);
  const bookButton = (className: string) => <Link href={bookHref(b, picked.length ? `?s=${picked.join(",")}` : "")} className={`${linkButton.filled} ${className} tabular-nums`}>{picked.length ? t("Book · {price}", { price: dollars(price) }) : t("Book")}</Link>;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start lg:gap-8">
      <HeaderSlot><button type="button" onClick={() => setSharing(true)} aria-label={t("Share {name}", { name: b.name })} className="glass pressable grid h-11 w-11 place-items-center rounded-full"><Share className="h-6 w-6" /></button></HeaderSlot>
      <ShareSheet open={sharing} onClose={() => setSharing(false)} name={b.name} url={`${SITE}/@${b.username ?? b.id}`} />
      <div className="lg:sticky lg:top-[92px]">{photos.length ? <Gallery photos={photos.map((p) => p.url)} alt={t("A cut by {name}", { name: b.name })} onOpen={setPhoto} onAll={() => router.push(`${profileHref(b)}/photos`)} photoClass="aspect-square" /> : <div className="panel mx-4 p-4 text-subhead text-muted">{t("No photos yet.")}</div>}</div>
      <div className="min-w-0">
        <header className="px-4 pt-5 lg:pt-0">
          <div className="flex items-center gap-4">
            <Avatar person={b} size={72} />
            <div className="min-w-0 flex-1">
              <h1 className="text-title1 font-semibold [overflow-wrap:anywhere]">{b.name}</h1>
              {(b.reviews > 0 || b.years) && <p className="mt-0.5 text-body">{b.reviews > 0 && <button type="button" onClick={() => setTab("reviews")}><Rating b={b} /></button>}<span className="text-muted">{b.reviews > 0 && b.years ? " · " : ""}{b.years ? count(b.years, "{n} year cutting", "{n} years cutting") : ""}</span></p>}
              <p className="mt-0.5 text-subhead text-muted">{whereText(b)}</p>
            </div>
          </div>
          {!live && <p className="note-warn mt-4 text-subhead" role="status">{mine ? b.status === "paused" ? t("Your page is paused. Only you can see it.") : t("Only you can see this page until it's live.") : t("This barber isn't taking bookings right now.")}</p>}
          <div className="mt-4 flex gap-2">
            {mine ? <><Link href="/dashboard?tab=setup" className={`${linkButton.filled} flex-1`}>{t("Edit your page")}</Link></> : <>
              {live && bookButton("min-w-0 flex-1")}
              <Button variant="tinted" className="min-w-0 flex-1" onClick={() => { if (requireAccount()) router.push(`/messages/new?to=${b.id}`); }}>{t("Message")}</Button>
              <MemberMenu person={b} saved={saved} onSave={() => void toggleSaved()} className={round} /></>}
          </div>
        </header>

        <div className="px-4 pt-5"><Tabs id="barber" label={t("About this barber")} value={tab} onChange={setTab} options={[{ value: "details", label: t("Details") }, { value: "services", label: t("Services") }, ...(sells ? [{ value: "subscriptions" as const, label: t("Subscriptions") }] : []), { value: "reviews", label: t("Reviews") }]} /></div>
        <TabPanel id="barber" value="details" selected={tab}>
        {(b.bio || b.languages.length > 0) && <Group className="!pt-4" header={t("About")}>
          {b.bio && <p className="whitespace-pre-line p-4 text-body [overflow-wrap:anywhere]">{b.bio}</p>}
          {b.languages.length > 0 && <Row label={t("Speaks")} detail={b.languages.map((l) => t(l)).join(", ")} />}
        </Group>}
        <Group className={b.bio || b.languages.length ? undefined : "!pt-4"} header={t("Where")}>
          {b.place === "shop" ? <><Row label={b.shopName ?? t("Shop")} sub={[b.address, city, b.directions].filter(Boolean).join(", ")} /><a href={mapsLink(address)} target="_blank" rel="noopener noreferrer" className="block"><Row label={t("Directions")} chevron /></a></>
            : <Row label={[b.shopName, city].filter(Boolean).join(", ")} sub={b.place === "mobile" ? t("Comes to you, up to {far} from {city}.", { far: far(b.travelMiles ?? 0), city: b.city ?? "" }) : t("You get the address once your appointment is confirmed.")} />}
        </Group>
        <Group header={t("Hours")}>
          {hours && <Row label={<span className="font-semibold">{hours.text}</span>} sub={live ? b.next ? t("Next opening: {when}", { when: whenText(b.next, b.timezone, undefined, true) }) : t("Fully booked for the next two weeks") : undefined} />}
          <dl className="px-4 py-3 text-body">{[...DAY_KEYS.slice(1), DAY_KEYS[0]].map((d) => <div key={d} className={`flex justify-between gap-4 py-1 ${d === today ? "font-semibold" : ""}`}><dt>{dayName(d)}</dt><dd className={`tabular-nums ${d === today ? "" : "text-muted"}`}>{hoursOf(d)}</dd></div>)}</dl>
        </Group>
        <Group header={t("Policy")} footer={t("The barber confirmed they hold the license their state requires. We don't check it ourselves.")}>
          {rulesOf(b).map(([l, d]) => <Row key={l} label={l} sub={d} />)}
          {b.payMethods.length > 0 && <Row label={t("Takes")} sub={payNames(b.payMethods)} />}
        </Group>
        {links.length > 0 && <Group header={t("Links")}>{links.map(([k, h]) => <Row key={k} label={{ instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", website: t("Website") }[k]} detail={<a href={h!} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{linkText(h!)}</a>} />)}</Group>}
        </TabPanel>
        <TabPanel id="barber" value="services" selected={tab}>
        {dealsFor(b).length > 0 && <Group className="!pt-4" header={t("Offers")}>{dealsFor(b).map((d) => <Row key={d.id} label={d.name} sub={dealLine(d, b.services, dateIn(new Date(), b.timezone))} detail={<span className="font-semibold">{offText(d, dollars)}</span>} />)}</Group>}
        {!b.services.length ? <p className="px-4 pt-4 text-subhead text-muted">{t("No services yet.")}</p> : byCategory(b.services).map(([c, list], i, all) => (
          <Group key={c} className={i || dealsFor(b).length ? "" : "!pt-4"} header={categoryName(c)} footer={i === all.length - 1 && <>{b.instant ? t("Booked right away.") : t("The barber confirms each request.")} {t("Free to cancel until {n} hours before.", { n: b.cancelHours })}</>}>{list.map((s) => {
            const on = picked.includes(s.id), body = <>
              {s.photoUrl && <img src={s.photoUrl} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-[14px] object-cover" />}
              <span className="min-w-0 flex-1"><span className="block text-headline">{offerName(s.name)}</span>
                <span className="mt-0.5 block text-subhead text-muted">{lengthText(s.minutes)}{s.depositCents > 0 ? ` · ${t("{amount} deposit to book", { amount: dollars(s.depositCents) })}` : ""}</span>
                {s.description && <span className="mt-0.5 block text-subhead text-muted">{s.description}</span>}</span>
              <span className="shrink-0 text-headline tabular-nums">{dollars(s.priceCents)}</span></>;
            return live && !mine ? <button key={s.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="flex w-full items-start gap-3 p-4 text-left transition-colors active:bg-ink/5">{body}<Tick on={on} /></button> : <div key={s.id} className="flex items-start gap-3 p-4">{body}</div>;
          })}</Group>))}
        {b.gifts && !mine && <Group><Row label={t("Gift card")} sub={t("Give a visit with {name}", { name: b.name })} href={`/gift/${b.username ?? b.id}`} /></Group>}
        {/* The list can be longer than the screen, so what's picked can be booked from its end too. */}
        {live && picked.length > 0 && <div className="flex px-4 pt-4">{bookButton("flex-1")}</div>}
        </TabPanel>
        {sells && <TabPanel id="barber" value="subscriptions" selected={tab}><PlansHere b={b} mine={mine} onChange={onChange} /></TabPanel>}
        <TabPanel id="barber" value="reviews" selected={tab}>
          <Reviews list={b.reviewList} barberId={b.id} />
        </TabPanel>
      </div>
      <Sheet open={Boolean(open)} onClose={() => setPhoto(null)} title={open?.caption || b.name}>{open && <Gallery key={photo} start={photo!} photos={photos.map((p) => p.url)} alt={t("A cut by {name}", { name: b.name })} photoClass="aspect-[4/5] max-h-[70dvh]" />}</Sheet>
    </div>
  );
}

function Tick({ on }: { on: boolean }) {
  return <span aria-hidden className={`mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-footnote ${on ? "bg-ink text-paper" : "shadow-[inset_0_0_0_1.5px_var(--faint)]"}`}>{on && <Check className="h-4 w-4" />}</span>;
}

/** Someone who isn't a barber: only a name and a photo, for the people they message or book. */
function MemberPage({ p }: { p: PublicProfile }) {
  const { me, requireAccount } = useApp();
  const router = useRouter();
  return (
    <div className="px-4">
      <div className="flex items-center gap-4"><Avatar person={p} size={88} /><div className="min-w-0"><h1 className="text-title1 [overflow-wrap:anywhere]">{p.name}</h1><p className="text-subhead text-muted">{[p.username && `@${p.username}`, p.city].filter(Boolean).join(" · ")}</p></div></div>
      {p.bio && <p className="mt-4 whitespace-pre-line text-body">{p.bio}</p>}
      <div className="mt-5 flex gap-2">{p.id === me.id ? <Link href="/settings/personal" className={linkButton.tinted}>{t("Edit profile")}</Link> : <><Button onClick={() => { if (requireAccount()) router.push(`/messages/new?to=${p.id}`); }}>{t("Message")}</Button><MemberMenu person={p} className="pressable grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full glass-ctl" /></>}</div>
    </div>
  );
}

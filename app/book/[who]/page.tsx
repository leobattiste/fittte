"use client";
import { far as farText } from "@/lib/units";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, X } from "@/components/icons";
import { AddGift } from "@/components/gift-cards";
import { DemoCheckout, PaySheet } from "@/components/in-app-checkout";
import { LocationInput } from "@/components/location";
import { TimePicker } from "@/components/time-picker";
import { AfterBooking } from "@/components/appointment";
import { Avatar, Button, Empty, Group, linkButton, LoadError, Row, Skeleton, Switch } from "@/components/ui";
import { freeUntil, getBarber, milesBetween, payNames, rulesOf, whereText, moveAppointment, myAppointments, minutesOf, offerName, serviceNames, type Appointment, type BarberDetail, type Where } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { dateIn, exactWhen, lengthText, t, whenText } from "@/lib/i18n";
import { profileHref } from "@/lib/links";
import { bookVisit, dayOf, giftState, myGifts, offText, quote, dealLine, dealsFor, usable, type GiftCard } from "@/lib/offers";
import { subCovers, subLeft, subRuns } from "@/lib/subs";
import { useApp } from "@/lib/store";

export default function Page() { return <Suspense><Book /></Suspense>; }

/** Services, then a time, then a note and the rules. The same page moves an appointment (?move=id) or repeats one (?s=ids). */
function Book() {
  const who = decodeURIComponent(String(useParams().who)), params = useSearchParams(), moveId = params.get("move");
  const { ready, requireAccount, showToast, uploadPhoto, me, signedIn } = useApp();
  const [b, setB] = useState<BarberDetail | null | undefined>(undefined);
  const [moving, setMoving] = useState<Appointment | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string[]>(() => (params.get("s") ?? "").split(",").filter(Boolean));
  const [time, setTime] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [spot, setSpot] = useState<Where | null>(null), [unit, setUnit] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [done, setDone] = useState<Appointment | null>(null);
  const [paying, setPaying] = useState<Appointment | null>(null), [gifts, setGifts] = useState<GiftCard[]>([]), [giftId, setGiftId] = useState<string | null>(null), [adding, setAdding] = useState(false), [useSub, setUseSub] = useState(true);
  const [demo, setDemo] = useState<Appointment | null>(null);
  const file = useRef<HTMLInputElement>(null), pending = useRef<Appointment | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const d = await getBarber(who);
      if (moveId) { const a = (await myAppointments()).find((x) => x.id === moveId) ?? null; setMoving(a); if (!a) { setB(null); return; } }
      setB(d?.status === "live" ? d : null);
      if (d) setPicked((p) => p.filter((id) => d.services.some((s) => s.id === id)));
    } catch { setFailed(true); }
  }, [who, moveId]);
  // Again after signing in: only then is it known whether this is their first visit, and which gift cards they have.
  useEffect(() => { if (ready) void load(); }, [ready, load, me.id]);
  const shop = b?.id;
  useEffect(() => { if (signedIn && shop && !moveId) void myGifts().then((l) => { const u = usable(l, shop); setGifts(u); setGiftId((x) => (u.some((g) => g.id === x) ? x : u[0]?.id ?? null)); }).catch(() => {}); }, [signedIn, shop, moveId]);

  const chosen = useMemo(() => b?.services.filter((s) => picked.includes(s.id)) ?? [], [b, picked]);
  const minutes = moving ? minutesOf(moving) : chosen.reduce((n, s) => n + s.minutes, 0), gift = gifts.find((g) => g.id === giftId) ?? null;
  // On by default: they already pay for it.
  const own = !moving && subRuns(b?.sub) && subCovers(b.sub, picked) ? b.sub : null, sub = own && own.visitsLeft > 0 && useSub ? own : null;
  const q = quote({ services: chosen, deals: b?.deals, day: dayOf(time, b?.timezone ?? "America/New_York"), isNew: b?.firstVisit !== false, gift, sub }), price = moving ? moving.priceCents : q.price, deposit = moving ? 0 : q.deposit;

  if (failed) return <LoadError text={t("We couldn't load this page. Check your connection and try again.")} onRetry={() => void load()} />;
  if (b === undefined) return <div className="px-4"><Skeleton className="h-[90px]" /><Skeleton className="mt-4 h-[320px]" /></div>;
  if (!b || (b.taking === false && b.id !== me.id && !moveId)) return <Empty page title={t("This barber isn't taking bookings right now")} text={t("Try again later, or find another barber near you.")} action={<Link href="/barbers" className={linkButton.filled}>{t("Find a barber")}</Link>} />;
  if (b.id === me.id) return <Empty page title={t("This is your booking page")} text={t("Clients pick a service and a time here. To add someone yourself, use Add walk-in in your Dashboard.")} action={<Link href="/dashboard" className={linkButton.filled}>{t("Dashboard")}</Link>} />;
  if (done) return <AfterBooking first={done} moved={Boolean(moving)} />;

  const mobile = b.place === "mobile", needsSpot = mobile && !moving && !spot;
  const far = mobile && spot && b.lat != null && b.lng != null && milesBetween({ lat: b.lat, lng: b.lng }, spot) > (b.travelMiles ?? 0);
  const submit = async () => {
    if (!time || !requireAccount()) return;
    setBusy(true);
    try {
      const a = moving ? await moveAppointment(moving.id, time) : await bookVisit({ barber: b.id, services: picked, starts: time, note, photo, price: q.price, gift: q.gift ? gift?.id : null, sub: sub?.id, where: mobile && spot ? { ...spot, address: [spot.address, unit.trim()].filter(Boolean).join(", ") } : null });
      if (a.status === "held" && a.demo) { pending.current = a; setDemo(a); return; }
      if (a.status === "held") { pending.current = a; setPaying(a); return; }
      setDone(a); window.scrollTo(0, 0);
    } catch (e) { showToast((e as Error).message); setReload((n) => n + 1); void load(); }
    finally { setBusy(false); }
  };
  const late = time != null && Date.parse(freeUntil({ startsAt: time, cancelHours: b.cancelHours })) <= Date.now();
  const label = moving ? t("Move appointment") : deposit ? (b.instant ? t("Pay {amount} deposit", { amount: dollars(deposit) }) : t("Send request")) : b.instant ? t("Book appointment") : t("Send request");

  return (
    <>
      <Link href={profileHref(b)} className="mx-4 flex items-center gap-3"><Avatar person={b} size={52} /><div className="min-w-0"><h1 className="truncate text-title2">{moving ? t("Move your appointment") : t("Book {name}", { name: b.name })}</h1><p className="truncate text-subhead text-muted">{whereText(b)}</p></div></Link>

      {moving ? <Group header={t("Now")}><Row label={serviceNames(moving)} sub={whenText(moving.startsAt, moving.timezone)} /></Group> : (
        <Group header={t("Services")}>{b.services.map((s) => { const on = picked.includes(s.id); return (
          <button key={s.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id].slice(-6))} className="flex w-full items-center gap-4 p-4 text-left">
            <span className="min-w-0 flex-1"><span className="block text-body">{offerName(s.name)}</span><span className="block text-subhead text-muted">{lengthText(s.minutes)}</span></span><span className="text-body tabular-nums">{dollars(s.priceCents)}</span>
            <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-footnote ${on ? "bg-ink text-paper" : "bg-chip"}`}>{on ? "✓" : ""}</span></button>); })}</Group>
      )}

      {!moving && dealsFor(b).length > 0 && <Group header={t("Offers")} footer={t("The best one comes off by itself.")}>{dealsFor(b).map((d) => <Row key={d.id} label={d.name} sub={dealLine(d, b.services, dateIn(new Date(), b.timezone))} detail={offText(d, dollars)} />)}</Group>}

      {mobile && !moving && <section className="space-y-4 px-4 pt-7">
        <div><p className="px-4 pb-2 text-subhead text-muted">{t("Your address")}</p><LocationInput address label={t("Your address")} placeholder="1200 W Colonial Dr, Orlando" value={spot?.address ?? ""} onError={showToast} onClear={() => setSpot(null)} onPick={(p) => { if (!p.street) return showToast(t("Pick a full street address from the list")); setSpot({ address: p.label, city: p.city, lat: p.lat, lng: p.lng }); }} />
          <p className={`px-4 pt-1.5 text-footnote ${far ? "text-danger" : "text-muted"}`} role="status">{far ? t("That address is outside the area this barber travels to") : t("{name} comes to you, up to {far} from {city}. They see your address once the appointment is confirmed.", { name: b.name, far: farText(b.travelMiles ?? 0), city: b.city ?? "" })}</p></div>
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Apartment or gate code, optional")}</span><input value={unit} onChange={(e) => setUnit(e.target.value.slice(0, 60))} className="field" /></label>
      </section>}

      {minutes > 0 && <section className="pt-7"><h2 className="px-8 pb-2 text-subhead text-muted">{t("Time")}</h2><TimePicker barber={b.id} minutes={minutes} timezone={b.timezone} value={time} onChange={setTime} moving={moving?.id} reload={reload} /></section>}

      {time && !moving && <section className="px-4 pt-7">
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Note for the barber, optional")}</span><textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={3} placeholder={t("What you'd like, or anything to know")} className="field-area" /></label>
        <div className="mt-2 flex items-center gap-3">
          {photo ? <span className="relative"><img src={photo} alt={t("Your example photo")} className="h-[72px] w-[72px] rounded-[18px] object-cover" /><button type="button" aria-label={t("Remove photo")} onClick={() => setPhoto(null)} className="glass-clear absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full"><X className="h-4 w-4" /></button></span>
            : <Button small variant="tinted" disabled={busy} onClick={() => { if (requireAccount()) file.current?.click(); }}><Camera className="h-5 w-5" />{t("Add an example photo")}</Button>}
          <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setBusy(true); setPhoto(await uploadPhoto(f)); setBusy(false); } }} />
        </div>
      </section>}

      {time && own && <Group header={t("Subscription")} footer={own.visitsLeft > 0 && q.cover > 0 && q.price > 0 ? t("It covers part of this visit. You pay the rest as usual.") : undefined}>
        <Row label={own.name} sub={subLeft(own)} right={own.visitsLeft > 0 ? <Switch label={t("Use my subscription")} checked={useSub} onChange={setUseSub} /> : undefined} />
      </Group>}

      {time && !moving && (b.gifts || gifts.length > 0) && <Group header={t("Gift card")}>
        {gifts.map((g) => <Row key={g.id} label={giftState(g, dollars)} sub={t("From {name}", { name: g.buyerName })} right={<Switch label={t("Use this gift card")} checked={g.id === giftId} onChange={(on) => setGiftId(on ? g.id : null)} />} />)}
        {adding ? <div className="p-3"><AddGift onAdded={(g) => { if (g.barberId !== b.id) { showToast(t("That gift card is for {name}", { name: g.barberName })); return; } setGifts((l) => [g, ...l.filter((x) => x.id !== g.id)]); setGiftId(g.id); setAdding(false); }} /></div> : <Row label={t("Add a gift card")} onClick={() => setAdding(true)} chevron />}
      </Group>}

      {time && <Group header={t("Review")} footer={moving ? t("Your services, price and deposit stay the same.") : deposit > 0 && late
          ? t("This is less than {n} hours away, so the deposit isn't refundable. If the barber cancels, you get it back.", { n: b.cancelHours })
          : deposit > 0 ? t("Cancel free until {when}. After that the barber keeps the deposit. If the barber cancels, you get it back.", { when: exactWhen(freeUntil({ startsAt: time, cancelHours: b.cancelHours }), b.timezone) })
          : late ? undefined : t("Free to cancel until {n} hours before.", { n: b.cancelHours })}>
        <Row label={t("When")} detail={exactWhen(time, b.timezone)} />
        <Row label={t("Where")} detail={moving ? moving.shop : mobile ? spot ? [spot.address, unit.trim()].filter(Boolean).join(", ") : t("Add your address") : [b.shopName, b.address, b.city].filter(Boolean).join(", ")} sub={b.place === "studio" ? t("You get the address once your appointment is confirmed.") : undefined} />
        <Row label={t("Length")} detail={lengthText(minutes)} />
        {!moving && (q.deal || q.cover > 0) ? <><Row label={t("Price")} detail={<span className="tabular-nums">{dollars(q.list)}</span>} />{q.cover > 0 && <Row label={sub!.name} detail={<span className="tabular-nums text-money">−{dollars(q.cover)}</span>} />}{q.deal && <Row label={q.deal.name} detail={<span className="tabular-nums text-money">−{dollars(q.deal.off)}</span>} />}<Row label={t("Total")} detail={<span className="tabular-nums">{dollars(price)}</span>} /></> : <Row label={t("Price")} detail={<span className="tabular-nums">{dollars(price)}</span>} />}
        {!moving && q.gift > 0 && <Row label={t("Gift card")} detail={<span className="tabular-nums">−{dollars(q.gift)}</span>} />}
        {deposit > 0 && <Row label={b.instant ? t("Deposit now") : t("Deposit once accepted")} detail={<span className="tabular-nums">{dollars(deposit)}</span>} />}
        {!moving && q.rest > 0 && <Row label={t("In person")} sub={payNames(b.payMethods) || undefined} detail={<span className="tabular-nums">{dollars(q.rest)}</span>} />}
      </Group>}
      {time && !moving && <Group header={t("Booking rules")}>{rulesOf(b).map(([l, d]) => <Row key={l} label={l} detail={d} />)}</Group>}

      <div className="footer-fade sticky bottom-0 z-10 mt-4 px-4 pb-[calc(12px+var(--safe-bottom))] pt-8"><Button className="w-full" disabled={!time || busy || needsSpot || Boolean(far)} onClick={() => void submit()}>{busy ? t("One moment…") : !minutes ? t("Pick a service") : !time ? t("Pick a time") : needsSpot ? t("Add your address") : label}</Button></div>
      <DemoCheckout a={demo} onClose={() => { setDemo(null); setDone(pending.current); }} />
      <PaySheet to={paying ? { kind: "deposit", id: paying.id, cents: paying.depositCents } : null} title={t("Pay your deposit")} onClose={() => { setPaying(null); setDone(pending.current); }} onPaid={() => { setTimeout(() => { setPaying(null); setDone(pending.current); window.scrollTo(0, 0); }, 900); }} />
    </>
  );
}

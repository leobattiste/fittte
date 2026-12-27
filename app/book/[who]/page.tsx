"use client";
import { far as farText } from "@/lib/units";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, X } from "@/components/icons";
import { DemoCheckout, InAppCheckout, type CheckoutSession } from "@/components/in-app-checkout";
import { LocationInput } from "@/components/location";
import { TimePicker } from "@/components/time-picker";
import { AfterBooking } from "@/components/appointment";
import { Avatar, Button, Empty, Group, linkButton, LoadError, Row, Skeleton } from "@/components/ui";
import { bookBarber, freeUntil, getBarber, milesBetween, payNames, rulesOf, whereText, moveAppointment, myAppointments, minutesOf, offerName, serviceNames, type Appointment, type BarberDetail, type Where } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { exactWhen, lengthText, t, whenText } from "@/lib/i18n";
import { profileHref } from "@/lib/links";
import { depositCheckout } from "@/lib/pay";
import { useApp } from "@/lib/store";

export default function Page() { return <Suspense><Book /></Suspense>; }

/** Services, then a time, then a note and the rules. The same page moves an appointment (?move=id) or repeats one (?s=ids). */
function Book() {
  const who = decodeURIComponent(String(useParams().who)), params = useSearchParams(), moveId = params.get("move");
  const { ready, requireAccount, showToast, uploadPhoto, me } = useApp();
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
  const [checkout, setCheckout] = useState<CheckoutSession | null>(null);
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
  useEffect(() => { if (ready) void load(); }, [ready, load]);

  const chosen = useMemo(() => b?.services.filter((s) => picked.includes(s.id)) ?? [], [b, picked]);
  const minutes = moving ? minutesOf(moving) : chosen.reduce((n, s) => n + s.minutes, 0), price = moving ? moving.priceCents : chosen.reduce((n, s) => n + s.priceCents, 0), deposit = moving ? 0 : chosen.reduce((n, s) => n + s.depositCents, 0);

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
      const a = moving ? await moveAppointment(moving.id, time) : await bookBarber(b.id, picked, time, note, photo, mobile && spot ? { ...spot, address: [spot.address, unit.trim()].filter(Boolean).join(", ") } : null);
      if (a.status === "held" && a.demo) { pending.current = a; setDemo(a); return; }
      if (a.status === "held") { try { const c = await depositCheckout(a.id); pending.current = a; setCheckout(c); return; } catch (e) { showToast((e as Error).message); } }
      setDone(a); window.scrollTo(0, 0);
    } catch (e) { showToast((e as Error).message); setReload((n) => n + 1); }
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

      {time && <Group header={t("Review")} footer={moving ? t("Your services, price and deposit stay the same.") : deposit > 0 && late
          ? t("This is less than {n} hours away, so the deposit isn't refundable. If the barber cancels, you get it back.", { n: b.cancelHours })
          : deposit > 0 ? t("Cancel free until {when}. After that the barber keeps the deposit. If the barber cancels, you get it back.", { when: exactWhen(freeUntil({ startsAt: time, cancelHours: b.cancelHours }), b.timezone) })
          : late ? undefined : t("Free to cancel until {n} hours before.", { n: b.cancelHours })}>
        <Row label={t("When")} detail={exactWhen(time, b.timezone)} />
        <Row label={t("Where")} detail={moving ? moving.shop : mobile ? spot ? [spot.address, unit.trim()].filter(Boolean).join(", ") : t("Add your address") : [b.shopName, b.address, b.city].filter(Boolean).join(", ")} sub={b.place === "studio" ? t("You get the address once your appointment is confirmed.") : undefined} />
        <Row label={t("Length")} detail={lengthText(minutes)} />
        <Row label={t("Price")} detail={<span className="tabular-nums">{dollars(price)}</span>} />
        {deposit > 0 && <Row label={b.instant ? t("Deposit now") : t("Deposit once accepted")} detail={<span className="tabular-nums">{dollars(deposit)}</span>} />}
        {!moving && price > deposit && <Row label={t("In person")} sub={payNames(b.payMethods) || undefined} detail={<span className="tabular-nums">{dollars(price - deposit)}</span>} />}
      </Group>}
      {time && !moving && <Group header={t("Booking rules")}>{rulesOf(b).map(([l, d]) => <Row key={l} label={l} detail={d} />)}</Group>}

      <div className="footer-fade sticky bottom-0 z-10 mt-4 px-4 pb-[calc(12px+var(--safe-bottom))] pt-8"><Button className="w-full" disabled={!time || busy || needsSpot || Boolean(far)} onClick={() => void submit()}>{busy ? t("One moment…") : !minutes ? t("Pick a service") : !time ? t("Pick a time") : needsSpot ? t("Add your address") : label}</Button></div>
      <DemoCheckout a={demo} onClose={() => { setDemo(null); setDone(pending.current); }} />
      <InAppCheckout session={checkout} title={t("Pay your deposit")} onClose={() => { setCheckout(null); setDone(pending.current); }} onComplete={() => { setTimeout(() => { setCheckout(null); setDone(pending.current); window.scrollTo(0, 0); }, 900); }} />
    </>
  );
}

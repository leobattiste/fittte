"use client";
import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DemoCheckout, PaySheet } from "@/components/in-app-checkout";
import { canCancelFree, canMove, calendarFile, depositText, freeUntil, inPerson, isUpcoming, lateAt, mapsLink, minutesOf, myAppointments, offerName, respond, serviceNames, statusText, type Appointment } from "@/lib/barbers";
import { dollars, shortDate } from "@/lib/format";
import { count, exactWhen, lengthText, t, timeOf, whenText } from "@/lib/i18n";
import { bookHref, profileHref } from "@/lib/links";
import { cancelGift } from "@/lib/offers";
import { cancelSub } from "@/lib/subs";
import { sendRefund } from "@/lib/pay";
import { SITE } from "@/lib/site";
import { useApp } from "@/lib/store";
import { openPass, useWallet } from "@/lib/wallet-link";
import { CalendarPlus, Chat, CheckCircle, Clock, Dots, Flag, MapPin, Phone, ReceiptIcon_, UserMinus, Wallet, XCircle } from "./icons";
import { PopMenu, type PopItem } from "./pop-menu";
import { MoveSheet } from "./barber-tools";
import { ReportSheet } from "./report-sheet";
import { ReviewSheet } from "./review-sheet";
import { far } from "@/lib/units";
import { Avatar, Button, linkButton, Sheet } from "./ui";

export function saveCalendarFile(a: Appointment) {
  const url = URL.createObjectURL(new Blob([calendarFile(a, SITE)], { type: "text/calendar" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "appointment.ics" });
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** One appointment as a card, for either side of the chair. */
export function AppointmentCard({ a, onChange, on }: { a: Appointment; onChange: () => void; on?: boolean }) {
  const { showToast } = useApp(), wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<null | "cancel" | "receipt" | "review" | "report" | "move" | "noshow">(null);
  const [paying, setPaying] = useState(false), [demo, setDemo] = useState(false);
  const barber = a.side === "barber", now = Date.now(), started = Date.parse(a.startsAt) <= now, upcoming = isUpcoming(a, now), free = canCancelFree(a, now), movable = canMove(a, now), waited = now >= lateAt(a);
  const act = async (action: Parameters<typeof respond>[1], done: string, reason = "") => {
    setBusy(true);
    try { const r = await respond(a.id, action, reason); if (r.refund) void sendRefund(a.id).then(onChange); setSheet(null); showToast(done); onChange(); }
    catch (e) { showToast((e as Error).message); onChange(); } finally { setBusy(false); }
  };
  const pay = () => { if (a.demo) setDemo(true); else setPaying(true); };
  const name = a.peer.name, canFinish = barber && started && ["confirmed", "completed", "no_show"].includes(a.status) && Date.parse(a.endsAt) > now - 3 * 864e5;

  const messageHref = `/messages/new?to=${a.peer.id}&name=${encodeURIComponent(name)}`;
  const canMessage = !barber && upcoming && a.status === "requested" && !!a.peer.id;
  const canReschedule = barber && !started && a.status === "confirmed";
  const canRate = !barber && a.status === "completed" && !a.reviewed && !!a.barberId;
  const canRebook = !barber && !!a.barberId && ["completed", "cancelled", "declined", "no_show"].includes(a.status);
  const canGetDirections = a.shop && (barber ? a.exact && a.place === "mobile" : a.place !== "mobile" && (a.exact || (upcoming && a.status === "confirmed")));

  const more: PopItem[] = [
    ...(barber && a.status === "requested" ? [
      { label: t("Accept"), icon: CheckCircle, disabled: busy, onClick: () => void act("accept", t("Accepted")) },
      { label: t("Decline"), icon: XCircle, danger: true, disabled: busy, onClick: () => void act("decline", t("Declined")) },
    ] : []),
    ...(!barber && a.status === "held" && upcoming ? [{ label: t("Pay {amount} deposit", { amount: dollars(a.depositCents) }), icon: Wallet, disabled: busy, onClick: pay }] : []),
    ...(barber && started && a.status === "confirmed" ? [{ label: t("Mark complete"), icon: CheckCircle, disabled: busy, onClick: () => void act("complete", t("Marked complete")) }] : []),
    ...(a.peer.id && !canMessage ? [{ label: t("Message"), icon: Chat, href: messageHref }] : []),
    ...(!barber && ["requested", "confirmed"].includes(a.status) && upcoming && !started ? [movable ? { label: t("Reschedule"), icon: Clock, href: bookHref(a.peer, `?move=${a.id}`) } : { label: t("Reschedule"), icon: Clock, sub: t("It's within {n} hours. Message your barber.", { n: a.moveHours }), disabled: true }] : []),
    ...(upcoming && ["confirmed", "held"].includes(a.status) ? [{ label: t("Add to calendar"), icon: CalendarPlus, onClick: () => saveCalendarFile(a) }] : []),
    ...(wallet && !barber && upcoming && a.status === "confirmed" ? [{ label: t("Add to Apple Wallet"), icon: Wallet, onClick: () => void openPass(a.id).catch((e) => showToast((e as Error).message)) }] : []),
    ...(canGetDirections ? [{ label: t("Directions"), icon: MapPin, href: mapsLink(a.shop) }] : []),
    ...(barber && a.phone ? [{ label: t("Call"), icon: Phone, sub: a.phone, onClick: () => { location.href = `tel:${a.phone!.replace(/[^\d+]/g, "")}`; } }] : []),
    { label: t("Receipt"), icon: ReceiptIcon_, onClick: () => setSheet("receipt") },
    ...(canFinish && (a.status === "confirmed" || (a.status === "completed" && !a.reviewed)) ? [waited ? { label: t("They didn't show up"), icon: UserMinus, onClick: () => setSheet("noshow") } : { label: t("They didn't show up"), icon: UserMinus, sub: t("Your rule is to wait {n} minutes.", { n: a.lateMin }), disabled: true }] : []),
    ...(canFinish && a.status === "no_show" ? [{ label: t("They did come: mark complete"), icon: CheckCircle, onClick: () => void act("complete", t("Marked complete")) }] : []),
    ...(a.peer.id && started ? [{ label: t("Report a problem"), icon: Flag, onClick: () => setSheet("report") }] : []),
    ...(["requested", "held", "confirmed"].includes(a.status) && (!started || barber) ? [{ label: a.status === "requested" && !barber ? t("Cancel request") : t("Cancel appointment"), icon: XCircle, danger: true, onClick: () => setSheet("cancel") }] : []),
  ];

  return (
    <article id={`a-${a.id}`} className={clsx("card relative scroll-mt-24 p-4", on && "card-on")}>
      <PopMenu label={t("More")} items={more} className="pressable absolute right-4 top-1.5 z-10 flex h-11 w-11 items-center justify-end"><Dots className="h-5 w-5" /></PopMenu>
      <div className="flex items-start gap-3">
        <Avatar person={{ ...a.peer, id: a.peer.id || a.id }} size={48} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate pr-11 text-headline">{a.peer.username || (a.peer.id && !barber) ? <Link href={profileHref(a.peer)}>{name}</Link> : name}{a.walkIn && <span className="font-normal text-muted"> · {t("Walk-in")}</span>}</h3>
          <p className="text-body">{whenText(a.startsAt, a.timezone)}</p>
          <p className="text-subhead text-muted [overflow-wrap:anywhere]">{serviceNames(a)} · {lengthText(minutesOf(a))}</p>
        </div>
      </div>
      <p className="mt-3 text-subhead"><span className={clsx("font-semibold", a.status === "requested" && "text-warn")}>{statusText(a, now)}</span>{depositText(a, dollars) && <span className="text-muted tabular-nums"> · {depositText(a, dollars)}</span>}</p>
      {a.status === "held" && a.holdUntil && Date.parse(a.holdUntil) > now && <p className="mt-1 text-subhead text-muted">{barber ? t("Held for them until {time}.", { time: whenText(a.holdUntil, a.timezone) }) : t("We're holding this time for you until {time}.", { time: whenText(a.holdUntil, a.timezone) })}</p>}
      {barber && a.visits != null && !a.walkIn && upcoming && <p className="mt-1 text-subhead text-muted">{a.visits ? count(a.visits, "{n} visit before", "{n} visits before") : t("First visit")}</p>}
      {a.place === "mobile" && barber && <p className="mt-1 text-subhead text-muted [overflow-wrap:anywhere]">{[a.shop, a.miles != null ? t("about {far} away", { far: far(a.miles )}) : null].filter(Boolean).join(", ")}{!a.exact && upcoming ? `. ${t("You get the address once it's confirmed.")}` : ""}</p>}
      {!barber && upcoming && a.place === "studio" && !a.exact && <p className="mt-1 text-subhead text-muted">{t("You get the address once your appointment is confirmed.")}</p>}
      {!barber && upcoming && a.directions && <p className="mt-1 text-subhead text-muted [overflow-wrap:anywhere]">{a.directions}</p>}
      {a.note && <p className="mt-2 whitespace-pre-line rounded-[18px] bg-chip px-3 py-2 text-subhead [overflow-wrap:anywhere]">{a.note}</p>}
      {a.photoUrl && <a href={a.photoUrl} target="_blank" rel="noopener noreferrer"><img src={a.photoUrl} alt={t("Example photo from the client")} loading="lazy" className="mt-2 h-[110px] rounded-[18px] object-cover" /></a>}
      {a.cancelReason && <p className="mt-1 text-subhead text-muted">{t(a.cancelReason)}</p>}

      {(canMessage || canReschedule || canRate || canRebook) && <div className="mt-4 flex gap-2">
        {canMessage && <Link href={messageHref} className={clsx(linkButton.tinted, "!min-h-[44px] flex-1")}>{t("Message")}</Link>}
        {canReschedule && <Button small variant="tinted" className="flex-1" onClick={() => setSheet("move")}>{t("Reschedule")}</Button>}
        {canRate && <Button small className="flex-1" onClick={() => setSheet("review")}>{t("Rate")}</Button>}
        {canRebook && <Link href={bookHref(a.peer, `?s=${a.services.map((s) => s.id).join(",")}`)} className={clsx(linkButton.tinted, "!min-h-[44px] flex-1")}>{t("Book again")}</Link>}
      </div>}

      <Sheet open={sheet === "cancel"} onClose={() => setSheet(null)} title={t("Cancel appointment")} detent="auto">
        <div className="px-4"><p className="px-4 text-body">{a.deposit !== "paid" ? t("The time opens up for someone else.")
          : barber ? t("{name} gets the {amount} deposit back.", { name, amount: dollars(a.depositCents) })
          : free ? t("You get your {amount} deposit back.", { amount: dollars(a.depositCents) })
          : t("It's within {n} hours of your appointment, so the barber keeps the {amount} deposit.", { n: a.cancelHours, amount: dollars(a.depositCents) })}</p>{cancelGift(a, free, dollars) && <p className="px-4 pt-2 text-body">{cancelGift(a, free, dollars)}</p>}{cancelSub(a, free) && <p className="px-4 pt-2 text-body">{cancelSub(a, free)}</p>}
          <CancelForm busy={busy} onSend={(reason) => void act("cancel", t("Cancelled"), reason)} /></div>
      </Sheet>
      <Sheet open={sheet === "noshow"} onClose={() => setSheet(null)} title={t("They didn't show up")} detent="auto">
        <div className="px-4"><p className="px-4 text-body">{a.deposit === "paid" && a.noShow === "refund" ? t("{name} gets the {amount} deposit back, as your rules say.", { name, amount: dollars(a.depositCents) }) : a.deposit === "paid" ? t("You keep the {amount} deposit. We tell {name} the appointment was missed.", { amount: dollars(a.depositCents), name }) : t("We tell {name} the appointment was missed.", { name })}{a.subUsed && ` ${a.noShow === "refund" ? t("The visit goes back to their subscription.") : t("The visit stays used on their subscription.")}`}</p><Button className="mt-4 w-full" disabled={busy} onClick={() => void act("no_show", t("Marked as missed"))}>{t("Mark as missed")}</Button></div>
      </Sheet>
      <Sheet open={sheet === "receipt"} onClose={() => setSheet(null)} title={t("Receipt")} detent="auto"><Receipt a={a} /></Sheet>
      {sheet === "move" && <MoveSheet a={a} onClose={() => setSheet(null)} onDone={onChange} />}
      {sheet === "review" && <ReviewSheet a={a} onClose={() => setSheet(null)} onDone={onChange} />}
      {a.peer.id && <ReportSheet open={sheet === "report"} onClose={() => setSheet(null)} name={name} subjectId={a.peer.id} appointmentId={a.id} />}
      <DemoCheckout a={demo ? a : null} onClose={() => setDemo(false)} />
      <PaySheet to={paying ? { kind: "deposit", id: a.id, cents: a.depositCents } : null} title={t("Pay your deposit")} onClose={() => { setPaying(false); onChange(); }} onPaid={() => setTimeout(() => { setPaying(false); onChange(); setTimeout(onChange, 2500); }, 1200)} />
    </article>
  );
}

function CancelForm({ busy, onSend }: { busy: boolean; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return <><label className="mt-4 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Reason, optional. They'll see it.")}</span><input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} className="field" /></label>
    <Button variant="danger" className="mt-4 w-full" disabled={busy} onClick={() => onSend(reason)}>{busy ? t("One moment…") : t("Cancel appointment")}</Button></>;
}

export function Receipt({ a }: { a: Appointment }) {
  const { me } = useApp();
  const paid = ["paid", "kept", "refund_due", "refunded"].includes(a.deposit);
  return (
    <div className="px-4 text-body">
      <p className="text-title3">{a.side === "client" ? a.peer.name : me.name}</p>
      <p className="text-subhead text-muted">{a.shop}</p>
      <p className="mt-3">{exactWhen(a.startsAt, a.timezone)}</p>
      <p className="text-subhead text-muted">{t("Client")}: {a.side === "client" ? me.name : a.peer.name}</p>
      <dl className="hairlines panel mt-4 px-4">
        {a.services.map((s) => <Line key={s.id} l={offerName(s.name)} v={dollars(s.priceCents)} />)}
        {a.subCents ? <Line l={a.subName || t("Subscription")} v={`−${dollars(a.subCents)}`} /> : null}
        {a.offCents ? <Line l={a.offer || t("Offer")} v={`−${dollars(a.offCents)}`} /> : null}
        <Line l={t("Total")} v={dollars(a.priceCents)} strong />
        {a.giftCents ? <Line l={t("Gift card")} v={dollars(a.giftCents)} /> : null}
        {a.giftCents && a.giftLeft != null && a.giftLeft < a.giftCents ? <Line l={t("Back on the gift card")} v={`−${dollars(a.giftCents - a.giftLeft)}`} /> : null}
        {paid && <Line l={`${t("Deposit paid by card")}${a.paidAt ? `, ${shortDate(a.paidAt)}` : ""}`} v={dollars(a.depositCents)} />}
        {a.deposit === "refunded" && <Line l={t("Deposit refunded")} v={`−${dollars(a.depositCents)}`} />}
        {a.deposit === "refund_due" && <Line l={t("Refund on its way")} v={`−${dollars(a.depositCents)}`} />}
        {["confirmed", "completed", "held", "requested"].includes(a.status) && <Line l={t("In person")} v={dollars(inPerson({ ...a, deposit: a.deposit === "paid" ? "paid" : "none" }))} />}
      </dl>
      <p className="mt-3 text-footnote text-muted">{t("Reference")} {a.id.slice(0, 8).toUpperCase()}. {t("What's paid in person is between you and the barber.")}</p>
      <Button variant="tinted" className="mt-4 w-full print:hidden" onClick={() => window.print()}>{t("Print or save")}</Button>
    </div>
  );
}
const Line = ({ l, v, strong }: { l: string; v: string; strong?: boolean }) => <div className={clsx("flex justify-between gap-4 py-3", strong && "font-semibold")}><dt>{l}</dt><dd className="shrink-0 tabular-nums">{v}</dd></div>;

/** The page right after booking. When a deposit was just paid, it waits for Stripe to confirm. */
export function AfterBooking({ first, moved }: { first: Appointment; moved: boolean }) {
  const [a, setA] = useState(first), wallet = useWallet(), { showToast } = useApp();
  const check = useCallback(async () => { const x = (await myAppointments().catch(() => [])).find((y) => y.id === first.id); if (x) setA(x); return x; }, [first.id]);
  useEffect(() => {
    if (first.status !== "held") return;
    let n = 0; const timer = setInterval(async () => { const x = await check(); if (x?.status === "confirmed" || ++n > 12) clearInterval(timer); }, 2000);
    return () => clearInterval(timer);
  }, [first.status, check]);
  const title = moved ? t("Your appointment moved") : a.status === "confirmed" ? t("You're booked") : a.status === "held" ? t("Finish with your deposit") : t("Request sent");
  const text = a.status === "requested" ? t("{name} will accept or suggest another time. We'll tell you right away.", { name: a.peer.name }) : a.status === "held" ? t("If you just paid, this updates in a moment. Otherwise we're holding this time until {time}.", { time: timeOf(a.holdUntil!, a.timezone) }) : t("We'll remind you the day before.");
  return (
    <>
      <div className="px-4"><h1 className="text-title3 font-semibold">{title}</h1><p className="mt-1 text-body text-muted" role="status">{text}</p></div>
      <div className="px-4 pt-5"><AppointmentCard a={a} onChange={() => void check()} /></div>
      {a.status !== "held" && Date.parse(freeUntil(a)) > Date.now() && <p className="px-8 pt-3 text-footnote text-muted">{t("Free to cancel until {when}.", { when: exactWhen(freeUntil(a), a.timezone) })}</p>}
      <div className="flex gap-2 px-4 pt-6">{a.status === "confirmed" && <Button variant="tinted" className="flex-1" onClick={() => saveCalendarFile(a)}>{t("Add to calendar")}</Button>}{wallet && a.status === "confirmed" && <Button variant="tinted" className="flex-1" onClick={() => void openPass(a.id).catch((e) => showToast((e as Error).message))}>{t("Apple Wallet")}</Button>}<Link href="/appointments" className={`${linkButton.filled} flex-1`}>{t("Appointments")}</Link></div>
    </>
  );
}

"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useApp } from "@/lib/store";
import { Avatar, Button, Sheet } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { METHOD_LABEL } from "@/lib/companions-catalog";
import { InAppCheckout, type CheckoutSession } from "@/components/in-app-checkout";
import { ReportSheet } from "@/components/report-sheet";
import { BOOKING_STATUS, completeBooking, leaveReview, payBooking, refundBooking, respondBooking, stopSeries, type Booking } from "@/lib/bookings-api";

const usd = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const UPCOMING = new Set(["requested", "accepted", "paid", "disputed"]);

/** Bookings from one side: what you booked as a customer, or what clients booked with you as a partner. */
export function BookingList({ side, list, load, highlight }: { side: "client" | "partner"; list: Booking[] | null; load: () => Promise<unknown>; highlight?: string | null }) {
  const { showToast } = useApp();
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [review, setReview] = useState<Booking | null>(null);
  const [reporting, setReporting] = useState<Booking | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Preview mode accepts requests after a moment; refresh so it shows.
  useEffect(() => { const t = setInterval(() => { if (list?.some((b) => b.status === "requested")) load(); }, 3000); return () => clearInterval(t); }, [list, load]);

  const act = async (b: Booking, fn: () => Promise<unknown>, done: string) => {
    setBusy(b.id);
    try { await fn(); showToast(done); await load(); } catch (e) { showToast((e as Error).message); } finally { setBusy(null); }
  };
  const [checkout, setCheckout] = useState<CheckoutSession | null>(null);
  // Stripe confirms by webhook; refresh a few times so the booking flips to Paid without leaving the app.
  const paid = () => { setCheckout(null); showToast("Paid. You're booked."); void load(); setTimeout(() => void load(), 2500); setTimeout(() => void load(), 6000); };
  const pay = async (b: Booking) => {
    setBusy(b.id);
    try { const session = await payBooking(b.id); if (session) { setCheckout(session); return; } showToast("Paid. You're booked."); await load(); }
    catch (e) { showToast((e as Error).message); } finally { setBusy(null); }
  };

  const shown = (list ?? []).filter((b) => (tab === "upcoming") === UPCOMING.has(b.status));

  return (
    <div className="min-w-0">
      <div className="mx-4 mt-2"><Tabs id={`bookings-${side}`} label="Bookings" value={tab} onChange={setTab} options={[{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Past" }]} /></div>

      {list === null ? (
        <div className="mt-4 space-y-2.5 px-4">{[0, 1].map((i) => <div key={i} className="h-[150px] animate-pulse rounded-[20px] bg-cream-200" />)}</div>
      ) : shown.length === 0 ? (
        <div className="mt-6 px-4">
          <h2 className="text-title3 font-semibold">{tab === "upcoming" ? "No upcoming bookings" : "No past bookings"}</h2>
          <p className="mt-1 max-w-[520px] text-body text-charcoal-60">{tab === "past" ? "Completed and cancelled bookings show up here." : side === "client" ? "Find a fitness partner and book them here." : "When clients book you, the requests show up here."}</p>
          {tab === "upcoming" && side === "client" && <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/partners" className="inline-flex h-[46px] items-center rounded-full bg-forest px-5 text-body text-cream">Find a partner</Link>
          </div>}
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5 px-4">
          {shown.map((b) => {
            const client = side === "client";
            const start = Date.parse(b.startsAt), started = start <= Date.now(), ended = start + b.hours * 3600e3 <= Date.now();
            const btn = "pressable inline-flex h-[40px] items-center rounded-full border px-4 text-body disabled:opacity-60";
            return (
              <li key={b.id} className={clsx("rounded-[20px] border p-4", highlight === b.id ? "border-forest" : "border-line")}>
                <div className="flex items-start gap-3">
                  {b.peer && <Link href={`/@${b.peer.username || b.peer.id}`} aria-label={b.peer.name}><Avatar person={{ id: b.peer.id, name: b.peer.name, avatarUrl: b.peer.avatarUrl }} size={44} /></Link>}
                  <div className="min-w-0 flex-1">
                    <p className="text-subhead text-charcoal-60">{client ? "You booked" : "Booked by"} {b.peer?.name || "a former member"}</p>
                    <p className="text-headline font-semibold">{b.activity}</p>
                    <p className="mt-1 text-body">{when(b.startsAt)} · {b.hours} hr · {METHOD_LABEL[b.method]}</p>
                    {b.seriesId && <p className="text-subhead text-charcoal-60">{b.seriesStatus === "ended" ? "Weekly series, stopped" : b.seriesStatus === "requested" ? "Weekly, starts once accepted" : client && b.cardSaved ? "Every week · card charged about a day before" : "Every week"}</p>}
                    {client && b.status === "accepted" && b.chargeError && <p className="mt-1 text-subhead text-[#B42318]">{b.chargeError}</p>}
                    {b.location && <p className="text-body text-charcoal-60">{b.location}</p>}
                    {b.note && <p className="mt-1 text-body text-charcoal-60">“{b.note}”</p>}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
                  <span className="text-subhead text-charcoal-60">{BOOKING_STATUS[b.status]}</span>
                  <span className="text-headline font-semibold">{usd(client ? b.amountCents : b.amountCents - b.feeCents)}{!client && <span className="text-subhead font-normal text-charcoal-60"> you earn</span>}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!client && b.status === "requested" && <>
                    <button disabled={busy === b.id} className={clsx(btn, "border-forest bg-forest text-cream")} onClick={() => act(b, () => respondBooking(b.id, "accept"), "Accepted")}>Accept</button>
                    <button disabled={busy === b.id} className={clsx(btn, "border-line")} onClick={() => act(b, () => respondBooking(b.id, "decline"), "Declined")}>Decline</button>
                  </>}
                  {client && b.status === "accepted" && <button disabled={busy === b.id} className={clsx(btn, "border-forest bg-forest text-cream")} onClick={() => pay(b)}>Pay {usd(b.amountCents)}</button>}
                  {b.status === "paid" && ended && <button disabled={busy === b.id} className={clsx(btn, "border-forest bg-forest text-cream")} onClick={() => act(b, () => completeBooking(b.id), client ? "Marked complete. You can leave a review." : "Marked complete")}>Mark complete</button>}
                  {client && b.status === "completed" && !b.reviewed && <button className={clsx(btn, "border-forest bg-forest text-cream")} onClick={() => setReview(b)}>Leave a review</button>}
                  {(b.status === "requested" || b.status === "accepted") && !started && <button disabled={busy === b.id} className={clsx(btn, "border-line")} onClick={() => act(b, () => respondBooking(b.id, "cancel"), "Cancelled")}>Cancel</button>}
                  {client && b.status === "paid" && !started && <button disabled={busy === b.id} className={clsx(btn, "border-line")}
                    onClick={() => { if (confirm("Cancel this session and get a full refund?")) act(b, () => refundBooking(b.id), "Cancelled and refunded"); }}>Cancel and refund</button>}
                  {!client && (b.status === "paid" || b.status === "completed") && <button disabled={busy === b.id} className={clsx(btn, "border-line")}
                    onClick={() => { if (confirm(`Refund ${usd(b.amountCents)} to ${b.peer?.name ?? "your client"}? It comes out of your Stripe balance.`)) act(b, () => refundBooking(b.id), "Refunded"); }}>Refund client</button>}
                  {client && started && (b.status === "paid" || b.status === "completed") && b.peer && <button className={clsx(btn, "border-line")} onClick={() => setReporting(b)}>Report a problem</button>}
                  {b.seriesId && b.seriesStatus !== "ended" && <button disabled={busy === b.id} className={clsx(btn, "border-line")}
                    onClick={() => { if (confirm("Stop the weekly series? Unpaid upcoming sessions are cancelled.")) act(b, () => stopSeries(b.seriesId!), "Weekly series stopped"); }}>Stop weekly</button>}
                  {b.peer && <Link href={`/messages/new?to=${b.peer.id}&name=${encodeURIComponent(b.peer.name)}`} className={clsx(btn, "border-line")}>Message</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ReviewSheet b={review} onClose={() => setReview(null)} onDone={load} />
      {reporting?.peer && <ReportSheet open onClose={() => setReporting(null)} name={reporting.peer.name} subjectId={reporting.peer.id} bookingId={reporting.id} />}
      <InAppCheckout session={checkout} title="Pay for your session" onClose={() => { setCheckout(null); void load(); }} onComplete={paid} />
    </div>
  );
}

function ReviewSheet({ b, onClose, onDone }: { b: Booking | null; onClose: () => void; onDone: () => void }) {
  const { showToast } = useApp();
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRating(5); setBody(""); }, [b?.id]);
  return (
    <Sheet open={!!b} onClose={onClose} title="Leave a review" detent="auto">
      {b && <div className="px-4 pb-[calc(20px+var(--safe-bottom))] pt-1">
        <p className="text-body text-charcoal-60">{b.activity} with {b.peer?.name}</p>
        <div className="mt-4 flex gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)}
            className={clsx("grid h-11 w-11 place-items-center text-[28px]", n <= rating ? "text-forest" : "text-line")}>★</button>)}
        </div>
        <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, 1000))} rows={3} placeholder="How did it go?" aria-label="Review"
          className="mt-3 w-full resize-none rounded-[20px] border border-line p-4 text-body focus:outline-none" />
        <Button className="mt-3 w-full" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await leaveReview(b.id, rating, body.trim()); showToast("Thanks for your review"); onClose(); onDone(); }
          catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
        }}>Post review</Button>
      </div>}
    </Sheet>
  );
}

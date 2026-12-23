"use client";
import { errText, getSupabase } from "./supabase";
import type { Method } from "./companions-catalog";
import type { Companion } from "./companions";
import { stripeFee } from "./partner-draft";

export type BookingStatus = "requested" | "accepted" | "declined" | "paid" | "completed" | "cancelled" | "disputed" | "refunded";
export const BOOKING_STATUS: Record<BookingStatus, string> = {
  requested: "Requested", accepted: "Accepted, waiting for payment", declined: "Declined", paid: "Paid and confirmed",
  completed: "Completed", cancelled: "Cancelled", disputed: "In dispute", refunded: "Refunded",
};
export interface Booking {
  id: string; activity: string; method: Method; seriesId: string | null; seriesStatus: "requested" | "active" | "ended" | null; cardSaved: boolean;
  clientId: string; partnerId: string; startsAt: string; hours: number; rateCents: number; location: string | null; note: string;
  amountCents: number; feeCents: number; status: BookingStatus; createdAt: string; reviewed: boolean; chargeError: string | null;
  peer: { id: string; name: string; username: string; avatarUrl: string | null } | null;
}
export interface BookingInput { activity: string; method: Method; startsAt: string; hours: number; location: string; note: string; weekly: boolean }

type Row = Record<string, unknown>;
const toBooking = (r: Row): Booking => {
  const p = r.peer as Row | null;
  return {
    id: String(r.id), activity: String(r.activity ?? ""), method: (r.method as Method) ?? "in_person",
    seriesId: (r.series_id as string) ?? null, seriesStatus: (r.series_status as Booking["seriesStatus"]) ?? null, cardSaved: Boolean(r.card_saved),
    clientId: String(r.client_id), partnerId: String(r.student_id), startsAt: String(r.starts_at), hours: Number(r.hours ?? 1), rateCents: Number(r.rate_cents ?? 0),
    location: (r.location as string) ?? null, note: String(r.note ?? ""),
    amountCents: Number(r.amount_cents ?? 0), feeCents: Number(r.fee_cents ?? 0), status: (r.status as BookingStatus) ?? "requested",
    createdAt: String(r.created_at ?? ""), reviewed: Boolean(r.reviewed), chargeError: (r.charge_error as string) ?? null,
    peer: p ? { id: String(p.id), name: String(p.name ?? ""), username: String(p.username ?? ""), avatarUrl: (p.avatar_url as string) ?? null } : null,
  };
};

/** What a partner receives for a payment: the price minus Stripe's card fee, which partners cover. */
export const partnerNet = (amountCents: number) => stripeFee(amountCents).netCents;
export const totalFor = (rateCents: number, hours: number) => Math.max(Math.round(rateCents * Math.max(hours, 0.5)), 500);

/* ---------- preview (demo) storage ---------- */
const KEY = "fittte:bookings:v2"; // preview mode only
type DemoBooking = Booking & { me: "client" | "partner" };
const load = (): DemoBooking[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as DemoBooking[]; } catch { return []; } };
const store = (b: DemoBooking[]) => { try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* ignore */ } };
const patch = (id: string, p: Partial<DemoBooking>) => store(load().map((b) => (b.id === id ? { ...b, ...p } : b)));

/* ---------- API ---------- */
export async function requestBooking(c: Companion, me: { id: string }, input: BookingInput): Promise<string> {
  const sb = getSupabase();
  const rate = c.rates[input.method];
  if (rate == null) throw new Error("They don't offer that meeting method");
  if (!sb) {
    const id = `b-${Date.now()}`;
    const seriesId = input.weekly ? `s-${Date.now()}` : null;
    store([{ id, activity: input.activity, method: input.method, seriesId, seriesStatus: seriesId ? "requested" : null, cardSaved: false,
      clientId: me.id, partnerId: c.userId, startsAt: input.startsAt, hours: input.hours, rateCents: rate, location: input.location || null, note: input.note,
      amountCents: totalFor(rate, input.hours), feeCents: 0, status: "requested", createdAt: new Date().toISOString(), reviewed: false, chargeError: null,
      peer: { id: c.person.id, name: c.person.name, username: c.person.username, avatarUrl: c.person.avatarUrl }, me: "client" }, ...load()]);
    // Preview: the partner accepts a moment later so the whole flow can be tried.
    setTimeout(() => patch(id, { status: "accepted", seriesStatus: seriesId ? "active" : null }), 2500);
    return id;
  }
  const { data, error } = await sb.rpc("request_companion_booking", { p_student: c.userId, p_activity: input.activity, p_method: input.method, p_starts: input.startsAt,
    p_hours: input.hours, p_location: input.location, p_note: input.note, p_weekly: input.weekly,
    // Weekly sessions keep the same clock time when daylight saving changes.
    p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null });
  if (error) throw new Error(errText(error));
  return String(data);
}

export async function myBookings(): Promise<Booking[]> {
  const sb = getSupabase();
  if (!sb) return load();
  const { data, error } = await sb.rpc("my_bookings");
  if (error) throw new Error(errText(error));
  return ((data as Row[]) ?? []).map(toBooking);
}

export async function respondBooking(id: string, action: "accept" | "decline" | "cancel"): Promise<void> {
  const sb = getSupabase();
  if (!sb) { patch(id, { status: action === "accept" ? "accepted" : action === "decline" ? "declined" : "cancelled" }); return; }
  const { error } = await sb.rpc("respond_companion_booking", { p_booking: id, p_action: action });
  if (error) throw new Error(errText(error));
}

async function call(path: string, bookingId: string): Promise<Record<string, unknown>> {
  const sb = getSupabase()!;
  const { data } = await sb.auth.getSession();
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify({ bookingId }) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? "Something went wrong. Try again."));
  return body;
}

/** Starts in-app Checkout for an accepted booking (on the partner's account). Null in preview (marked paid). */
export async function payBooking(id: string): Promise<{ clientSecret: string; publishableKey: string; stripeAccount: string | null } | null> {
  if (!getSupabase()) { patch(id, { status: "paid" }); return null; }
  const body = await call("/api/bookings/pay", id);
  if (typeof body.clientSecret !== "string" || typeof body.publishableKey !== "string") throw new Error("Payments aren't available right now. Try again.");
  return { clientSecret: body.clientSecret, publishableKey: body.publishableKey, stripeAccount: typeof body.stripeAccount === "string" ? body.stripeAccount : null };
}

/** Client confirms the session happened (the partner was already paid at checkout); this opens reviews. */
export async function completeBooking(id: string): Promise<void> {
  if (!getSupabase()) { patch(id, { status: "completed" }); return; }
  await call("/api/bookings/complete", id);
}

/** Cancels a paid booking and refunds the client. */
export async function refundBooking(id: string): Promise<void> {
  if (!getSupabase()) { patch(id, { status: "refunded" }); return; }
  await call("/api/bookings/refund", id);
}

export async function leaveReview(id: string, rating: number, body: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) { patch(id, { reviewed: true }); return; }
  const { error } = await sb.rpc("leave_review", { p_booking: id, p_rating: rating, p_body: body });
  if (error) throw new Error(errText(error));
}

/** Stops a weekly series. Unpaid upcoming sessions are cancelled; paid ones stay (refund them one by one). */
export async function stopSeries(seriesId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) { store(load().map((b) => (b.seriesId === seriesId ? { ...b, seriesStatus: "ended", status: ["requested", "accepted"].includes(b.status) && new Date(b.startsAt) > new Date() ? "cancelled" : b.status } : b))); return; }
  const { error } = await sb.rpc("stop_series", { p_series: seriesId });
  if (error) throw new Error(errText(error));
}

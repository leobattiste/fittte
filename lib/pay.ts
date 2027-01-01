"use client";
import { getSupabase } from "./supabase";
import { t } from "./i18n";
import type { Every } from "./plans";
import type { CheckoutSession } from "@/components/in-app-checkout";

/** Calls one of our own server routes as the signed-in member. */
export async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const { data } = await getSupabase()!.auth.getSession();
  let res: Response;
  try { res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify(body) }); }
  catch { throw new Error(t("Check your connection and try again.")); }
  const out = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(t(out.error ?? "Something went wrong. Try again."));
  return out;
}
/** What's being paid for: a deposit that's held for them, or a gift card they just filled in. */
export interface PayFor { kind: "deposit" | "gift"; id: string; cents: number }
export interface SavedCard { id: string; brand: string; last4: string; month: number; year: number; /** The one that's picked at first. */ first: boolean }
export type Send = <T>(path: string, body: unknown) => Promise<T>;
type Answer = Partial<CheckoutSession> & { paid?: boolean; confirm?: CheckoutSession & { intent: string } };
/** With nothing extra it opens Stripe's form; with a saved card it pays; with an intent it checks a payment the bank just confirmed. */
export const startPayment = (send: Send, p: PayFor, how: { card?: string; attempt?: string; intent?: string } = {}) => send<Answer>(p.kind === "gift" ? "/api/gifts" : "/api/appointments/pay", { id: p.id, ...(p.kind === "gift" ? { action: "pay" } : {}), ...how });
export const cards = <T = { cards: SavedCard[] }>(action: "list" | "add" | "added" | "remove" | "first", card?: string, send: Send = post) => send<T>("/api/cards", { action, ...(card ? { card } : {}) });
const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", american_express: "American Express", discover: "Discover", diners: "Diners Club", diners_club: "Diners Club", jcb: "JCB", unionpay: "UnionPay", union_pay: "UnionPay" };
export const cardName = (c: SavedCard) => `${BRANDS[c.brand] ?? t("Card")} ${c.last4}`;
export const cardEnds = (c: SavedCard) => `${String(c.month).padStart(2, "0")}/${String(c.year).slice(-2)}`;
export const cardOver = (c: SavedCard, now = new Date()) => c.year * 12 + c.month < now.getFullYear() * 12 + now.getMonth() + 1;
/** Fills in a gift card, so it can be paid for. */
export const startGift = (g: { barber: string; cents: number; name: string; email: string; message: string }) => post<{ id: string }>("/api/gifts", { action: "start", ...g });
export const refundGift = (id: string) => post("/api/gifts", { action: "refund", id });
export type SubStart = Partial<CheckoutSession> & { id?: string; session?: string; done?: boolean };
/** Everything about a subscription to a barber that Stripe has to know. Opening checkout gives a form to show; "finish" and "finish_card" check it. */
export const subAction = <T = SubStart>(action: "start" | "finish" | "cancel" | "keep" | "card" | "finish_card" | "receipts" | "stop" | "end", more: { id?: string; plan?: string; session?: string }) => post<T>("/api/subscriptions", { action, ...more });
/** A barber's own address for their website. */
export interface DomainState { /** Only for "test": Vercel accepts the token. */ works?: boolean; /** False until it's set up on our side. */ on: boolean; username: string | null; domain: string | null; live: boolean; lines: { type: string; name: string; value: string }[] }
export const ownDomain = (action: "check" | "add" | "remove" | "test", domain?: string) => post<DomainState>("/api/barber/domain", { action, domain });
/** Starts the refund now. If this fails, the daily job sends it. */
export const sendRefund = (id: string) => post("/api/appointments/refund", { id }).catch(() => {});
export type PlanStart = Partial<CheckoutSession> & { session?: string; done?: boolean };
/** Everything a barber does with their plan. Opening checkout gives a form to show; the rest is done when it answers. */
export const planAction = <T = PlanStart>(action: "start" | "finish" | "refresh" | "cancel" | "cancel_checkout" | "resume" | "switch" | "card" | "receipts", more: { every?: Every; session?: string } = {}) => post<T>("/api/barber/plan", { action, ...more });

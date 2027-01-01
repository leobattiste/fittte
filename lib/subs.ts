import { call, type Appointment } from "./barbers";
import { count, t } from "./i18n";

/*
 * Subscriptions a barber sells to clients: a price a month for a number of visits. For the site and the iPhone app
 * (expo/lib/subs.ts is the same file). Paying, cancelling and changing the card go through our server (/api/subscriptions).
 */
export interface ClientPlan { id: string; name: string; priceCents: number; /** A month. */ visits: number; serviceIds: string[]; active: boolean; /** How many clients have it. Only for the barber. */ people?: number }
export interface ClientSub {
  id: string; side: "barber" | "client"; planId: string | null; name: string; priceCents: number; visits: number; visitsLeft: number; serviceIds: string[]; /** The names of the ones they can still book. */ services: string[];
  status: "active" | "past_due" | "ended"; /** It stops when the month that's paid is over. */ ending: boolean; /** The client can take that back. */ canKeep: boolean;
  paidUntil: string; startedAt: string; endedAt: string | null; peer: { id: string; name: string; username: string | null; avatarUrl: string | null };
}
export interface MyClientPlans { payouts: boolean; plans: ClientPlan[]; subs: ClientSub[] }
export type PlanPatch = Partial<Pick<ClientPlan, "id" | "name" | "priceCents" | "visits" | "serviceIds" | "active">>;
export const SUB_MIN = 500, SUB_MAX = 100000, SUB_VISITS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const mySubs = () => call<ClientSub[]>("my_subs");
export const myClientPlans = () => call<MyClientPlans | null>("my_client_plans");
export const saveClientPlan = (p: PlanPatch) => call<MyClientPlans>("save_client_plan", { p: Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v])) });
export const removeClientPlan = (id: string) => call<MyClientPlans>("remove_client_plan", { p_id: id });

export const visitsText = (n: number) => count(n, "{n} visit a month", "{n} visits a month");
/** It can pay for something right now. */
export const subRuns = (s: ClientSub | null | undefined): s is ClientSub => Boolean(s && s.status === "active" && Date.parse(s.paidUntil) > Date.now());
/** What they can use it on, out of what they picked. */
export const subCovers = (s: Pick<ClientSub, "serviceIds"> | null | undefined, services: string[]) => Boolean(s && services.some((id) => s.serviceIds.includes(id)));
/** "Renews Fri, Jan 9", and what else there is to know. `day` writes the date. */
export function subState(s: ClientSub, day: (iso: string) => string): string {
  if (s.status === "ended") return s.endedAt ? t("Ended {day}", { day: day(s.endedAt) }) : t("Ended");
  if (s.status === "past_due") return t("The last payment didn't go through");
  return s.ending ? t("Ends {day}", { day: day(s.paidUntil) }) : t("Renews {day}", { day: day(s.paidUntil) });
}
export const subLeft = (s: ClientSub) => count(s.visitsLeft, "{n} visit left this month", "{n} visits left this month");
/** What they agree to, next to the button that subscribes. */
export const subTerms = (p: Pick<ClientPlan, "priceCents">, money: (c: number) => string) =>
  t("You pay {price} today and {price} every month until you cancel. Cancel anytime in Profile, Payments, Subscriptions, and keep it until the end of the month you paid for.", { price: money(p.priceCents) });

/** What happens to the visit if this appointment is cancelled now. */
export function cancelSub(a: Pick<Appointment, "side" | "status" | "subUsed">, free: boolean): string | null {
  if (!a.subUsed) return null;
  if (a.side === "barber") return t("The visit goes back to their subscription.");
  return a.status === "confirmed" && !free ? t("It's too late to get this visit back on your subscription.") : t("The visit goes back to your subscription.");
}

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
export const depositCheckout = (id: string) => post<CheckoutSession>("/api/appointments/pay", { id });
/** Starts the refund now. If this fails, the daily job sends it. */
export const sendRefund = (id: string) => post("/api/appointments/refund", { id }).catch(() => {});
export type PlanStart = Partial<CheckoutSession> & { session?: string; done?: boolean };
/** Everything a barber does with their plan. Opening checkout gives a form to show; the rest is done when it answers. */
export const planAction = <T = PlanStart>(action: "start" | "finish" | "refresh" | "cancel" | "resume" | "switch" | "card" | "receipts", more: { every?: Every; session?: string } = {}) => post<T>("/api/barber/plan", { action, ...more });

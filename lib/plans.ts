import { dateIn, fullDay, lang, t } from "./i18n";

/** What barbers pay. The server charges these amounts; the pages show them. (expo/lib/plans.ts is the same file.) */
export const PLANS = { month: { cents: 1400, price: "$14" }, year: { cents: 14000, price: "$140" } } as const;
export type Every = keyof typeof PLANS;
export const TRIAL_DAYS = 7;
export const isEvery = (v: unknown): v is Every => v === "month" || v === "year";
/** `status` is Stripe's own word. `ok`: the page may be public. */
export interface Plan { ok: boolean; /** Given by an admin: nothing to pay. */ free: boolean; status: string; every: Every | null; renewsAt: string | null; trialEnd: string | null; /** Ends at `renewsAt` instead of renewing. */ cancels: boolean; trialUsed: boolean; live: boolean | null }
export const planRuns = (p: Pick<Plan, "status">) => ["trialing", "active", "past_due"].includes(p.status);
/** The plan in a few words, for a row in Setup. */
export const planLine = (p: Plan) => p.free ? t("Free plan") : !planRuns(p) ? (p.status === "none" ? t("Not started") : t("Ended. Your page is hidden.")) : p.status === "past_due" ? t("Your last payment didn't go through.")
  : t(p.cancels ? "Ends {date}" : p.status === "trialing" ? "Free until {date}" : p.every === "year" ? "Yearly, renews {date}" : "Monthly, renews {date}", { date: p.renewsAt ? fullDay(dateIn(p.renewsAt, Intl.DateTimeFormat().resolvedOptions().timeZone), lang(), true) : "" });

/** The whole deal in one line, next to every button that starts it. */
export const planTerms = (every: Every, trial: boolean) => {
  const v = { price: PLANS[every].price };
  return trial ? every === "month" ? t("7 days free, then {price} a month until you cancel. Cancel in the free days and you pay nothing.", v) : t("7 days free, then {price} a year until you cancel. Cancel in the free days and you pay nothing.", v)
    : every === "month" ? t("{price} today and every month until you cancel.", v) : t("{price} today and every year until you cancel.", v);
};

"use client";
import { t } from "@/lib/i18n";
import { PLANS, type Every } from "@/lib/plans";
import { Group, Row } from "./ui";

/** Monthly or yearly, one of them picked. */
export function PlanPicker({ every, onPick, footer }: { every: Every; onPick: (e: Every) => void; footer?: React.ReactNode }) {
  const dot = (on: boolean) => <span aria-hidden className={`grid h-6 w-6 place-items-center rounded-full ${on ? "bg-ink" : "glass-ctl"}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-paper" />}</span>;
  return (
    <Group header={t("Your plan")} footer={footer}>
      <Row label={t("Monthly")} sub={t("{price} a month", { price: PLANS.month.price })} right={dot(every === "month")} onClick={() => onPick("month")} selected={every === "month"} />
      <Row label={t("Yearly")} sub={t("{price} a year, 2 months free", { price: PLANS.year.price })} right={dot(every === "year")} onClick={() => onPick("year")} selected={every === "year"} />
    </Group>
  );
}
/** The whole deal in one line, next to every button that starts it. */
export const planTerms = (every: Every, trial: boolean) => {
  const v = { price: PLANS[every].price };
  return trial ? every === "month" ? t("7 days free, then {price} a month until you cancel. Cancel in the free days and you pay nothing.", v) : t("7 days free, then {price} a year until you cancel. Cancel in the free days and you pay nothing.", v)
    : every === "month" ? t("{price} today and every month until you cancel.", v) : t("{price} today and every year until you cancel.", v);
};

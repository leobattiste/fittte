"use client";
import { useState } from "react";
import { filterReviews, reviewFilters, type Review, type ReviewFilter } from "@/lib/barbers";
import { reviewSummary } from "@/lib/assist";
import { shortDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Stars } from "./barber-bits";
import { ReportSheet } from "./report-sheet";
import { Dropdown, Group } from "./ui";

/** What people say after an appointment, with a way to narrow it down and to report one. */
export function Reviews({ list, barberId }: { list: Review[]; barberId: string }) {
  const { requireAccount } = useApp();
  const [f, setF] = useState<ReviewFilter>("all");
  const [reporting, setReporting] = useState<Review | null>(null);
  if (!list.length) return <p className="px-4 pt-4 text-subhead text-muted">{t("No reviews yet. Only people who had an appointment can leave one.")}</p>;
  const sum = reviewSummary(list);
  return (
    <>
      {sum && <p className="px-8 pt-5 text-body">{sum}</p>}
      <div className="px-4 pt-4"><Dropdown label={t("Show")} value={f} onPick={setF} options={reviewFilters(list)} /></div>
      <Group className="!pt-3">{filterReviews(list, f).map((r) => { const name = r.author.split(" ")[0]; return (
        <div key={r.id} className="p-4">
          <div className="flex items-center justify-between gap-3"><span className="truncate text-headline">{name}</span><Stars value={r.rating} /></div>
          {r.body && <p className="mt-1.5 text-body [overflow-wrap:anywhere]">{r.body}</p>}
          {r.photoUrl && <img src={r.photoUrl} alt={t("Photo from {name}", { name })} loading="lazy" className="mt-3 max-h-[280px] rounded-[18px]" />}
          <div className="-mb-3 flex items-center justify-between gap-3 text-footnote text-muted"><span>{t("Verified appointment")} · {shortDate(r.createdAt)}</span>
            <button type="button" aria-label={t("Report the review from {name}", { name })} onClick={() => { if (requireAccount()) setReporting(r); }} className="-mr-2 min-h-[44px] px-2 underline underline-offset-4">{t("Report")}</button></div>
        </div>); })}</Group>
      <ReportSheet open={Boolean(reporting)} onClose={() => setReporting(null)} name={reporting?.author.split(" ")[0] ?? ""} subjectId={barberId} reviewId={reporting?.id} />
    </>
  );
}

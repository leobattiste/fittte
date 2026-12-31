"use client";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { Person } from "@/lib/types";
import { Bookmark, Dots, Flag, Prohibit } from "./icons";
import { PopMenu } from "./pop-menu";
import { Group, Row, Sheet } from "./ui";

const VISIT = ["They didn't show up", "The cut or price wasn't as agreed", "Cleanliness or safety", "Deposit problem", "Something else"];
const REVIEW = ["Hate, threats or harassment", "Not about an appointment", "False or misleading", "Shares private information", "Something else"];
const PERSON = ["Harassment or unwanted messages", "Not a licensed barber", "Photos that aren't their work", "Scam or fake page", "Something else"];

/** Report a person or, with appointmentId, a problem with a visit, or, with reviewId, what someone wrote. The reason is stored in English so the review team reads one language. */
export function ReportSheet({ open, onClose, name, subjectId, appointmentId, reviewId }: { open: boolean; onClose: () => void; name: string; subjectId: string; appointmentId?: string; reviewId?: string }) {
  const { report } = useApp();
  const [details, setDetails] = useState("");
  useEffect(() => { if (open) setDetails(""); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={appointmentId ? t("Report a problem") : reviewId ? t("Report this review") : t("Report {name}", { name })}>
      <p className="px-8 pb-2 text-center text-subhead text-muted">{t("Reports are private. We read every one.")}</p>
      <label className="block px-4 pb-1 pt-2"><span className="mb-2 block px-4 text-subhead text-muted">{t("What happened? Optional.")}</span><textarea value={details} onChange={(e) => setDetails(e.target.value.slice(0, 1000))} rows={3} className="field-area" /></label>
      <Group header={t("Choose a reason to send")}>{(appointmentId ? VISIT : reviewId ? REVIEW : PERSON).map((r) => <Row key={r} label={t(r)} chevron onClick={() => { onClose(); void report({ subjectId, reason: r, details, appointmentId, reviewId }); }} />)}</Group>
      <p className="px-8 pt-4 text-center text-footnote text-muted">{t("If you're in danger, call 911.")}</p>
    </Sheet>
  );
}

/** The ··· menu on someone's page: save a barber, report or block anyone. */
export function MemberMenu({ person, saved, onSave, className, dots = "h-6 w-6" }: { person: Person; saved?: boolean; onSave?: () => void; className?: string; /** The dots' own size and place. */ dots?: string }) {
  const { requireAccount, setBlocked, blocked, showToast } = useApp();
  const [reporting, setReporting] = useState(false);
  const is = blocked.includes(person.id);
  return <>
    <PopMenu label={t("More")} className={className} items={[
      ...(onSave ? [{ label: saved ? t("Remove from bookmarks") : t("Bookmark"), icon: Bookmark, onClick: onSave }] : []),
      { label: t("Report"), icon: Flag, onClick: () => { if (requireAccount()) setReporting(true); } },
      { label: is ? t("Unblock") : t("Block"), icon: Prohibit, danger: !is, onClick: async () => { if (requireAccount() && await setBlocked(person.id, !is)) showToast(is ? t("Unblocked") : t("Blocked")); } },
    ]}><Dots className={dots} /></PopMenu>
    <ReportSheet open={reporting} onClose={() => setReporting(false)} name={person.name} subjectId={person.id} />
  </>;
}

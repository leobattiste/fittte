"use client";
import { useApp } from "@/lib/store";
import { Sheet, Group, Row } from "./ui";

const BOOKING_REASONS = ["They didn't show up", "The session wasn't as agreed", "Safety concern", "Payment problem", "Something else"];
const PERSON_REASONS = ["Harassment or unwanted messages", "Romantic or sexual solicitation", "Scam or payment outside the app", "Fake or misleading profile", "Something else"];

/** Report a person, or (with bookingId) a problem with a session. A booking report holds off automatic completion while we review. */
export function ReportSheet({ open, onClose, name, subjectId, bookingId }: { open: boolean; onClose: () => void; name: string; subjectId: string; bookingId?: string }) {
  const { report } = useApp();
  return (
    <Sheet open={open} onClose={onClose} title={bookingId ? "Report a problem" : `Report ${name}`} detent="large">
      <p className="px-8 pb-2 text-center text-subhead text-charcoal-60">{bookingId ? `About your session with ${name}. Our team reviews every report and may ask for a refund.` : "Reports are confidential. Our team reviews every one."}</p>
      <Group>
        {(bookingId ? BOOKING_REASONS : PERSON_REASONS).map((r) => <Row key={r} label={r} chevron onClick={() => { onClose(); report({ subjectId, reason: r, bookingId }); }} />)}
      </Group>
      <p className="px-8 pt-4 text-center text-footnote text-charcoal-60">If you&apos;re in immediate danger, call 911.</p>
    </Sheet>
  );
}

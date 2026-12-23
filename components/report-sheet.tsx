"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/lib/store";
import { Sheet, Group, Row } from "./ui";

const BOOKING_REASONS = ["They didn't show up", "The session wasn't as agreed", "Safety concern", "Payment problem", "Something else"];
const POST_REASONS = ["Sexual or inappropriate photo", "Harassment or hate", "Photo used without permission", "Spam or misleading", "Something else"];
const PERSON_REASONS = ["Harassment or unwanted messages", "Romantic or sexual solicitation", "Scam or payment outside the app", "Fake or misleading profile", "Something else"];

/** Report a person, a post, or (with bookingId) a problem with a session. A booking report holds off automatic completion while we review. */
export function ReportSheet({ open, onClose, name, subjectId, bookingId, postId }: { open: boolean; onClose: () => void; name: string; subjectId: string; bookingId?: string; postId?: string }) {
  const { report } = useApp();
  const [details, setDetails] = useState("");
  useEffect(() => { if (open) setDetails(""); }, [open]);
  const send = (reason: string) => {
    onClose();
    void report({ subjectId, reason, bookingId, details: [details.trim(), postId ? `Post: ${location.origin}/p/${postId}` : ""].filter(Boolean).join("\n") });
  };
  return (
    <Sheet open={open} onClose={onClose} title={bookingId ? "Report a problem" : postId ? "Report post" : `Report ${name}`} detent="large">
      <p className="px-8 pb-2 text-center text-subhead text-charcoal-60">{bookingId ? `About your session with ${name}. Our team reviews every report and may ask for a refund.` : "Reports are confidential. Our team reviews every one."}</p>
      <label className="block px-4 pb-1 pt-2">
        <span className="mb-2 block text-headline">What happened? <span className="font-normal text-charcoal-60">Optional</span></span>
        <textarea value={details} onChange={(e) => setDetails(e.target.value.slice(0, 1000))} rows={3} placeholder="Anything that helps us review it"
          className="w-full resize-none rounded-[20px] border border-line bg-transparent p-4 text-body placeholder:text-charcoal-60 focus:outline-none" />
      </label>
      <Group header="Choose a reason to send">
        {(bookingId ? BOOKING_REASONS : postId ? POST_REASONS : PERSON_REASONS).map((r) => <Row key={r} label={r} chevron onClick={() => send(r)} />)}
      </Group>
      <p className="px-8 pt-4 text-center text-footnote text-charcoal-60">If you&apos;re in immediate danger, call 911.</p>
    </Sheet>
  );
}

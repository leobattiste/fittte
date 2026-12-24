"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, ScrollText, Users, LogOut, Gauge, LifeBuoy, Trash2 } from "@/components/hi";
import { useApp } from "@/lib/store";
import { Group, Row, Sheet, Button } from "@/components/ui";

export default function GeneralSettings() {
  const { me, signOut, showToast, mode, deleteAccount } = useApp();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  return <>
      <Group header="Help and legal">
        <Row icon={<LifeBuoy className="h-6 w-6" />} label="FAQs and help" href="/help" />
        <Row icon={<Users className="h-6 w-6" />} label="Community guidelines" href="/legal/guidelines" />
        <Row icon={<LifeBuoy className="h-6 w-6" />} label="Trust &amp; safety" href="/legal/safety" />
        <Row icon={<ScrollText className="h-6 w-6" />} label="Terms of service" href="/legal/terms" />
        <Row icon={<FileText className="h-6 w-6" />} label="Privacy policy" href="/legal/privacy" />
      </Group>

      {(me.isAdmin || mode === "preview") && (
        <Group header="Admin">
          <Row icon={<Gauge className="h-6 w-6" />} label="Review reports" href="/admin" />
        </Group>
      )}

      <Group>
        <Row destructive icon={<LogOut className="h-6 w-6" />} label="Sign out" onClick={() => void signOut().then(() => { showToast("Signed out"); router.push("/partners"); })} />
        <Row destructive icon={<Trash2 className="h-6 w-6" />} label="Delete account" onClick={() => { setTyped(""); setConfirmDelete(true); }} />
      </Group>
      {mode === "preview" && <p className="px-4 pt-4 text-footnote text-muted">Preview mode: sample partners, nothing is charged, data stays on this device.</p>}

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete account" detent="auto">
        <div className="px-4 pb-[calc(20px+var(--safe-bottom))] pt-1">
          <p className="text-subhead text-muted">This permanently deletes your profile, partner profile, photos, posts and messages. Completed bookings stay with the people who were part of them. This can&apos;t be undone.</p>
          <p className="mt-4 text-body">Type <b>DELETE</b> to confirm.</p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE to confirm"
            className="field mt-3" />
          <Button variant="danger" className="mt-3 w-full" disabled={typed !== "DELETE" || deleting}
            onClick={async () => { setDeleting(true); const done = await deleteAccount(); setDeleting(false); if (done) { setConfirmDelete(false); router.push("/partners"); } }}>{deleting ? "Deleting…" : "Delete my account"}</Button>
        </div>
      </Sheet>
  </>;
}

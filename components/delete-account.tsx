"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Button, Sheet } from "./ui";

/** Deleting an account asks for a typed word first. */
export function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me, deleteAccount } = useApp(), router = useRouter(), [typed, setTyped] = useState(""), [busy, setBusy] = useState(false), word = t("DELETE");
  useEffect(() => { if (open) setTyped(""); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={t("Delete account")} detent="auto">
      <div className="px-4"><p className="text-body">{me.barber ? t("This removes your barber page, photos, reviews and messages for good. Past appointments stay with the people who had them, with your name.") : t("This removes your profile and messages for good. Past appointments stay with your barber, with your name.")}</p>
        {me.barber && <p className="mt-3 text-subhead text-muted">{t("To stop future charges for an Apple membership, cancel it in your Apple subscriptions.")}</p>}
        <label className="mt-4 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Type {word} to confirm", { word })}</span><input value={typed} autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} className="field" /></label>
        <Button variant="danger" className="mt-3 w-full" disabled={typed.trim().toUpperCase() !== word || busy} onClick={async () => { setBusy(true); const ok = await deleteAccount(); setBusy(false); if (ok) router.push("/barbers"); }}>{busy ? t("One moment…") : t("Delete my account")}</Button></div>
    </Sheet>
  );
}

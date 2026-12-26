"use client";
import { useRef, useState } from "react";
import { reviewBarber, type Appointment } from "@/lib/barbers";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Stars } from "./barber-bits";
import { Camera } from "./icons";
import { Button, Sheet } from "./ui";

export function ReviewSheet({ a, onClose, onDone }: { a: Appointment; onClose: () => void; onDone: () => void }) {
  const { showToast, uploadPhoto } = useApp();
  const [stars, setStars] = useState(0), [body, setBody] = useState(""), [photo, setPhoto] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const send = async () => { setBusy(true); try { await reviewBarber(a.id, stars, body, photo); showToast(t("Thanks for your review")); onClose(); onDone(); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } };
  return (
    <Sheet open onClose={onClose} title={t("Review {name}", { name: a.peer.name })} detent="auto">
      <div className="px-4">
        <div className="flex justify-center"><Stars value={stars} onChange={setStars} /></div>
        <label className="mt-4 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("How was it? Optional.")}</span><textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, 1000))} rows={4} className="field-area" /></label>
        <div className="mt-2">{photo ? <span className="flex items-center gap-3"><img src={photo} alt={t("Your photo")} className="h-[72px] w-[72px] rounded-[18px] object-cover" /><Button small variant="tinted" onClick={() => setPhoto(null)}>{t("Remove photo")}</Button></span> : <Button small variant="tinted" disabled={busy} onClick={() => file.current?.click()}><Camera className="h-5 w-5" />{t("Add a photo of your cut")}</Button>}</div>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setBusy(true); setPhoto(await uploadPhoto(f)); setBusy(false); } }} />
        <p className="px-4 pt-3 text-footnote text-muted">{t("Your first name shows with your review.")}</p>
        <Button className="mt-4 w-full" disabled={!stars || busy} onClick={() => void send()}>{busy ? t("Sending…") : t("Send review")}</Button>
      </div>
    </Sheet>
  );
}

"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { centsOf, GiftCodeBox, GiftFace } from "@/components/gift-cards";
import { PaySheet } from "@/components/in-app-checkout";
import { Avatar, Button, Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import { getBarber, whereText, type BarberDetail } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { t } from "@/lib/i18n";
import { profileHref } from "@/lib/links";
import { GIFT_AMOUNTS, GIFT_MAX, GIFT_MIN, myGifts, type GiftCard } from "@/lib/offers";
import { startGift, type PayFor } from "@/lib/pay";
import { useApp } from "@/lib/store";

/** Buying a gift card for one barber: how much, who it's for, pay. */
export default function BuyGift() {
  const who = decodeURIComponent(String(useParams().who)), { ready, me, requireAccount, showToast } = useApp();
  const [b, setB] = useState<BarberDetail | null | undefined>(undefined), [failed, setFailed] = useState(false);
  const [cents, setCents] = useState<number | null>(5000), [other, setOther] = useState<string | null>(null), [name, setName] = useState(""), [email, setEmail] = useState(""), [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false), [pay, setPay] = useState<PayFor | null>(null), [bought, setBought] = useState<GiftCard | "wait" | null>(null);
  const load = useCallback(() => { setFailed(false); getBarber(who).then(setB).catch(() => setFailed(true)); }, [who]);
  useEffect(() => { if (ready) load(); }, [ready, load]);
  if (failed) return <LoadError text={t("We couldn't load this page. Check your connection and try again.")} onRetry={load} />;
  if (b === undefined) return <div className="px-4"><Skeleton className="h-[90px]" /><Skeleton className="mt-4 h-[320px]" /></div>;
  if (bought) return <div className="px-4">
    <h1 className="text-title3 font-semibold">{t("Your gift card is ready")}</h1>
    <p className="mt-1 text-body text-muted" role="status">{bought === "wait" ? t("It shows up in a moment.") : bought.toEmail ? t("We emailed it to {email}. You can also send the code yourself.", { email: bought.toEmail }) : t("Send it, or keep the code to give in person.")}</p>
    {bought === "wait" ? <Skeleton className="mt-5 h-[200px]" /> : <><div className="mt-5"><GiftFace g={bought} /></div><GiftCodeBox g={bought} /></>}
    <Link href="/settings/gifts" className={`${linkButton.tinted} mt-2.5 w-full`}>{t("Gift cards")}</Link>
  </div>;
  if (!b || !b.gifts || b.id === me.id) return <Empty page title={t("No gift cards here right now")} text={b?.id === me.id ? t("Clients buy your gift cards here. Turn them on in your Dashboard, under Gift cards.") : t("This barber isn't selling gift cards right now")} action={b ? <Link href={profileHref(b)} className={linkButton.tinted}>{t("See {name}'s page", { name: b.name })}</Link> : undefined} />;
  const typed = other !== null ? centsOf(other) : cents, bad = typed === null || typed < GIFT_MIN || typed > GIFT_MAX || typed % 100 !== 0, mailOk = !email.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const buy = async () => {
    if (bad || !mailOk || !requireAccount()) return;
    setBusy(true);
    try { const { id } = await startGift({ barber: b.id, cents: typed!, name: name.trim(), email: email.trim(), message: message.trim() }); setPay({ kind: "gift", id, cents: typed! }); }
    catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };
  const paid = async () => {
    const id = pay!.id; setTimeout(() => setPay(null), 700); setBought("wait"); window.scrollTo(0, 0);
    for (let i = 0; i < 15; i++) { const g = (await myGifts().catch(() => [])).find((x) => x.id === id); if (g) { setBought(g); return; } await new Promise((r) => setTimeout(r, 1500)); }
  };
  const label = (s: string) => <span className="block px-4 pb-2 text-subhead text-muted">{s}</span>;
  return <>
    <Link href={profileHref(b)} className="mx-4 flex items-center gap-3"><Avatar person={b} size={52} /><div className="min-w-0"><h1 className="truncate text-title2">{t("Gift card for {name}", { name: b.name })}</h1><p className="truncate text-subhead text-muted">{whereText(b)}</p></div></Link>
    <div className="space-y-5 px-4 pt-7">
      <div role="group" aria-label={t("Amount")}>{label(t("Amount"))}<div className="flex flex-wrap gap-2">
        {GIFT_AMOUNTS.map((c) => <button key={c} type="button" aria-pressed={other === null && cents === c} onClick={() => { setCents(c); setOther(null); }} className={`pick tabular-nums ${other === null && cents === c ? "pick-on" : ""}`}>{dollars(c)}</button>)}
        <button type="button" aria-pressed={other !== null} onClick={() => setOther(other ?? "")} className={`pick ${other !== null ? "pick-on" : ""}`}>{t("Other")}</button></div>
        {other !== null && <><input autoFocus inputMode="numeric" aria-label={t("Another amount")} placeholder="$60" value={other} onChange={(e) => setOther(e.target.value.replace(/[^\d$]/g, "").slice(0, 5))} className="field mt-2.5 tabular-nums" /><p className="px-4 pt-1.5 text-footnote text-muted">{t("Whole dollars, from {min} to {max}.", { min: dollars(GIFT_MIN), max: dollars(GIFT_MAX) })}</p></>}</div>
      <label className="block">{label(t("Who it's for, optional"))}<input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} className="field" /></label>
      <label className="block">{label(t("Their email, optional"))}<input type="email" value={email} maxLength={200} autoComplete="off" onChange={(e) => setEmail(e.target.value)} className="field" /><span className={`block px-4 pt-1.5 text-footnote ${mailOk ? "text-muted" : "text-danger"}`}>{mailOk ? t("We email it to them right after you pay. Leave it empty to send it yourself.") : t("Check the email address")}</span></label>
      <label className="block">{label(t("Message, optional"))}<textarea rows={3} value={message} maxLength={300} onChange={(e) => setMessage(e.target.value)} className="field-area" /></label>
    </div>
    <p className="px-8 pt-5 text-footnote text-muted">{t("Only good with {name}, who gets the money now. It doesn't expire. For a refund, ask them.", { name: b.name })}</p>
    <div className="footer-fade sticky bottom-0 z-10 mt-4 px-4 pb-[calc(12px+var(--safe-bottom))] pt-8"><Button className="w-full tabular-nums" disabled={busy || bad || !mailOk} onClick={() => void buy()}>{busy ? t("One moment…") : bad ? t("Pick an amount") : t("Buy for {amount}", { amount: dollars(typed!) })}</Button></div>
    <PaySheet to={pay} title={t("Pay {amount}", { amount: dollars(pay?.cents ?? 0) })} onClose={() => setPay(null)} onPaid={() => void paid()} />
  </>;
}

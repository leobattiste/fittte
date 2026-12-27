"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dollars, shortDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { bookHref } from "@/lib/links";
import { giftCode, giftLink } from "@/lib/notification-email";
import { claimGift, giftState, myGifts, redeemGift, type GiftCard } from "@/lib/offers";
import { qrPath, qrSquares } from "@/lib/qr";
import { useApp } from "@/lib/store";
import { Copy, Share } from "./icons";
import { Avatar, Button, Group, linkButton, LoadError, Row, Sheet, Skeleton } from "./ui";

/** What the person typed as dollars, in cents. Null until it's a real amount. */
export const centsOf = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return v.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null; };

/** The card itself: who it's for and what's left on it. */
export function GiftFace({ g }: { g: GiftCard }) {
  return <div className="rounded-card bg-ink p-5 text-paper">
    <div className="flex items-center gap-3"><Avatar person={{ id: g.barberId ?? g.id, name: g.barberName, avatarUrl: g.barberAvatar }} size={44} /><p className="min-w-0 truncate text-headline">{g.barberName}</p></div>
    <p className="mt-8 text-[40px] font-semibold leading-none tracking-[-.02em] tabular-nums">{dollars(g.status === "active" ? g.balanceCents : 0)}</p>
    <p className="mt-2 text-subhead opacity-70">{t("Gift card")}{g.status !== "active" || g.balanceCents < g.amountCents ? ` · ${giftState(g, dollars)}` : ""}</p>
  </div>;
}
/** The code, big enough to read out, with a square the barber can scan. */
export function GiftCodeBox({ g }: { g: GiftCard }) {
  const { showToast } = useApp(), url = giftLink(g.code!), code = useMemo(() => { const s = qrSquares(url); return { d: qrPath(s), n: s.length }; }, [url]);
  const [canShare] = useState(() => typeof navigator !== "undefined" && Boolean(navigator.share));
  const copy = () => void navigator.clipboard.writeText(giftCode(g.code!)).then(() => showToast(t("Code copied"))).catch(() => showToast(giftCode(g.code!)));
  return <>
    <div className="mx-auto mt-5 w-full max-w-[200px] rounded-card bg-white p-4"><svg viewBox={`0 0 ${code.n} ${code.n}`} role="img" aria-label={t("QR code for this gift card")} shapeRendering="crispEdges" className="block w-full text-[#191919]"><path d={code.d} fill="currentColor" /></svg></div>
    <button type="button" onClick={copy} aria-label={t("Copy the code")} className="glass-ctl pressable mt-4 flex h-[50px] w-full items-center gap-3 rounded-full px-4 text-body"><span className="min-w-0 flex-1 truncate text-left tabular-nums tracking-[.04em]">{giftCode(g.code!)}</span><Copy className="h-5 w-5 shrink-0" /></button>
    {!g.taken && g.side === "buyer" && <Button variant="tinted" className="mt-2.5 w-full" onClick={() => { const text = t("A {amount} gift card for {barber}", { amount: dollars(g.amountCents), barber: g.barberName }); if (canShare) void navigator.share({ title: text, text, url }).catch(() => {}); else void navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(url)); }}><Share className="h-5 w-5" />{t("Send it")}</Button>}
  </>;
}
export const History = ({ g }: { g: GiftCard }) => g.uses.length || g.refundedCents ? <Group header={t("History")} className="!px-0">
  {g.refundedCents > 0 && <Row label={t("Refunded")} detail={<span className="tabular-nums">−{dollars(g.refundedCents)}</span>} />}
  {g.uses.map((u) => <Row key={u.id} label={u.visit ? t("Appointment") : t("At the shop")} sub={shortDate(u.at)} detail={<span className="tabular-nums">−{dollars(u.cents)}</span>} />)}
  <Row label={t("Bought")} sub={shortDate(g.paidAt)} detail={<span className="tabular-nums">{dollars(g.amountCents)}</span>} />
</Group> : null;

/** Typing in a code someone was given. */
export function AddGift({ onAdded, start = "" }: { onAdded: (g: GiftCard) => void; start?: string }) {
  const { showToast, requireAccount } = useApp(), [code, setCode] = useState(start), [busy, setBusy] = useState(false), ok = code.replace(/[^a-z0-9]/gi, "").length === 12;
  return <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!ok || !requireAccount()) return; setBusy(true); try { const g = await claimGift(code); setCode(""); showToast(t("Gift card added")); onAdded(g); } catch (x) { showToast((x as Error).message); } finally { setBusy(false); } }}>
    <input aria-label={t("Gift card code")} placeholder="ABCD-EFGH-JKLM" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 14))} className="field min-w-0 flex-1" />
    <Button type="submit" variant="tinted" disabled={busy || !ok}>{t("Add")}</Button>
  </form>;
}

/** Settings, Payments, Gift cards: the ones they have, the ones they gave, and a place to type a code. */
export function MyGiftCards() {
  const { signedIn, showToast } = useApp(), [list, setList] = useState<GiftCard[] | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => { setFailed(false); myGifts().then(setList).catch(() => setFailed(true)); }, []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} />;
  if (!list) return <div className="px-4 pt-3" aria-busy="true" aria-label={t("Loading")}><Skeleton className="h-[220px]" /></div>;
  const mine = list.filter((g) => g.mine), gave = list.filter((g) => !g.mine), shown = list.find((g) => g.id === open);
  const rows = (l: GiftCard[]) => l.map((g) => <Row key={g.id} label={g.barberName} sub={[giftState(g, dollars), !g.mine && g.toName ? t("For {name}", { name: g.toName }) : null].filter(Boolean).join(" · ")} detail={<span className="tabular-nums">{dollars(g.mine ? g.balanceCents : g.amountCents)}</span>} onClick={() => setOpen(g.id)} chevron />);
  return <>
    <div className="px-4 pt-1"><p className="px-4 pb-2 text-subhead text-muted">{t("Got a gift card? Type its code.")}</p><AddGift onAdded={(g) => { load(); setOpen(g.id); }} /></div>
    {mine.length > 0 && <Group header={t("Yours")} footer={t("Pick it when you book, or show the code at the shop.")}>{rows(mine)}</Group>}
    {gave.length > 0 && <Group header={t("You gave")}>{rows(gave)}</Group>}
    {!list.length && <p className="px-8 pt-6 text-subhead text-muted">{t("To give one, open a barber's page and choose Gift card.")}</p>}
    <Sheet open={Boolean(shown)} onClose={() => setOpen(null)} title={t("Gift card")}>{shown && <div className="px-4">
      <GiftFace g={shown} />
      {shown.message && <p className="mt-4 whitespace-pre-line px-1 text-body [overflow-wrap:anywhere]">{shown.message}</p>}
      {shown.code && shown.status === "active" && shown.balanceCents > 0 && <GiftCodeBox g={shown} />}
      {shown.mine && shown.status === "active" && shown.balanceCents > 0 && shown.barberId && <Link href={bookHref({ id: shown.barberId, username: shown.barberUsername })} className={`${linkButton.filled} mt-2.5 w-full`}>{t("Book")}</Link>}
      {!shown.mine && !shown.taken && shown.status === "active" && <Button variant="tinted" className="mt-2.5 w-full" onClick={() => void claimGift(shown.code!).then(() => { showToast(t("Gift card added")); load(); }).catch((e) => showToast((e as Error).message))}>{t("Keep it for myself")}</Button>}
      <History g={shown} />
      <p className="px-1 pt-4 text-footnote text-muted">{t("It doesn't expire. For a refund, ask {name}: they have the money.", { name: shown.barberName })}</p>
    </div>}</Sheet>
  </>;
}

/** The barber takes money off a card someone shows them. */
export function UseGift({ code: given = "", left, onDone }: { code?: string; left?: number; onDone: (g: GiftCard) => void }) {
  const { showToast } = useApp(), [code, setCode] = useState(given), [amount, setAmount] = useState(""), [busy, setBusy] = useState(false), cents = centsOf(amount), ok = code.replace(/[^a-z0-9]/gi, "").length === 12 && cents !== null;
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (!ok) return; setBusy(true); try { const g = await redeemGift(code, cents!); showToast(t("{amount} taken off. {left} left.", { amount: dollars(cents!), left: dollars(g.balanceCents) })); setAmount(""); onDone(g); } catch (x) { showToast((x as Error).message); } finally { setBusy(false); } }}>
    {!given && <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Gift card code")}</span><input placeholder="ABCD-EFGH-JKLM" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 14))} className="field" /></label>}
    <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("How much to take off")}</span><input inputMode="decimal" placeholder="$35" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.$]/g, "").slice(0, 8))} className="field tabular-nums" />{left != null && <span className="block px-4 pt-1.5 text-footnote text-muted">{t("{amount} left", { amount: dollars(left) })}</span>}</label>
    <Button type="submit" className="w-full" disabled={busy || !ok}>{busy ? t("One moment…") : t("Use gift card")}</Button>
  </form>;
}

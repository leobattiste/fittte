"use client";
import { useCallback, useEffect, useState } from "react";
import { History, UseGift } from "@/components/gift-cards";
import { Button, Empty, Group, LoadError, Row, Sheet, Skeleton, Switch } from "@/components/ui";
import { dollars, shortDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { giftState, sellGifts, soldGifts, undoGiftUse, type GiftCard, type SoldGifts } from "@/lib/offers";
import { refundGift } from "@/lib/pay";
import { useApp } from "@/lib/store";

/** The barber's side of gift cards: sell them or not, use one at the shop, and give the money back. */
export default function Gifts() {
  const { ready, signedIn, showToast } = useApp(), [s, setS] = useState<SoldGifts | null | undefined>(undefined), [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null), [using, setUsing] = useState(false), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(() => { setFailed(false); return soldGifts().then(setS).catch(() => setFailed(true)); }, []);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load]);
  const h1 = <h1 className="sr-only">{t("Gift cards")}</h1>;
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => void load()} />;
  if (s === undefined) return <div className="px-4"><Skeleton className="h-[90px]" /><Skeleton className="mt-4 h-[220px]" /></div>;
  if (!s) return <Empty page title={t("This is for barbers")} text={t("Start your barber application first.")} />;
  const run = async (f: () => Promise<unknown>, said: string) => { setBusy(true); try { await f(); showToast(said); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); await load(); } };
  const shown = s.list.find((g) => g.id === open), owed = s.list.filter((g) => g.status === "active").reduce((n, g) => n + g.balanceCents, 0);
  const row = (g: GiftCard) => <Row key={g.id} label={g.toName || g.buyerName} sub={`${giftState(g, dollars)} · ${shortDate(g.paidAt)}`} detail={<span className="tabular-nums">{dollars(g.amountCents)}</span>} onClick={() => setOpen(g.id)} chevron />;
  return <>{h1}
    <Group className="!pt-0" footer={s.payouts ? t("Clients buy them on your page. The money goes to your balance right away, less Stripe's card fee, 2.9% + 30¢. We take nothing.") : t("Set up payouts first, so the money reaches your bank")}>
      <Row label={t("Sell gift cards")} right={<Switch label={t("Sell gift cards")} checked={s.on} disabled={busy || (!s.payouts && !s.on)} onChange={(on) => void run(() => sellGifts(on), on ? t("Clients can buy your gift cards") : t("You stopped selling gift cards"))} />} />
      {!s.payouts && <Row label={t("Payouts")} sub={t("Set up")} href="/dashboard/payouts" />}</Group>
    {s.list.length > 0 && <>
      <div className="px-4 pt-6"><Button className="w-full" onClick={() => setUsing(true)}>{t("Use a gift card")}</Button></div>
      <Group header={t("Sold")} footer={owed ? t("{amount} is still waiting to be used. Keep it in mind: you already have that money.", { amount: dollars(owed) }) : undefined}>{s.list.map(row)}</Group></>}
    {!s.list.length && s.on && <p className="px-8 pt-6 text-subhead text-muted">{t("None sold yet. They're on your page and your website.")}</p>}
    <Sheet open={using} onClose={() => setUsing(false)} title={t("Use a gift card")} detent="auto"><div className="px-4"><UseGift onDone={() => { setUsing(false); void load(); }} /><p className="px-4 pt-3 text-footnote text-muted">{t("Or scan the square on their gift card with your phone's camera.")}</p></div></Sheet>
    <Sheet open={Boolean(shown)} onClose={() => { setOpen(null); setAsk(false); }} title={t("Gift card")} detent="auto">{shown && <div className="px-4">
      <Group className="!px-0 !pt-0"><Row label={t("Left")} detail={<span className="tabular-nums">{dollars(shown.balanceCents)}</span>} />{shown.toName && <Row label={t("For")} detail={shown.toName} />}<Row label={t("Bought by")} detail={shown.buyerName} /><Row label={t("Code ends in")} detail={shown.last4} /></Group>
      <History g={shown} />
      {shown.uses.some((u) => u.canUndo) && <Button variant="tinted" className="mt-4 w-full" disabled={busy} onClick={() => void run(() => undoGiftUse(shown.uses.find((u) => u.canUndo)!.id), t("Put back on the card"))}>{t("Undo the last one at the shop")}</Button>}
      {shown.status === "active" && shown.balanceCents > 0 && (ask ? <><p className="px-1 pt-5 text-body">{t("{amount} goes back to the card that paid, and this gift card stops working. Stripe keeps its fee.", { amount: dollars(shown.balanceCents) })}</p><Button variant="danger" className="mt-3 w-full" disabled={busy} onClick={() => void run(() => refundGift(shown.id), t("Refund sent")).then(() => setOpen(null))}>{busy ? t("One moment…") : t("Refund {amount}", { amount: dollars(shown.balanceCents) })}</Button></>
        : <Button variant="tinted" className="mt-4 w-full" onClick={() => setAsk(true)}>{t("Refund what's left")}</Button>)}
    </div>}</Sheet>
  </>;
}

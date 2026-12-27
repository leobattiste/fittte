"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AddGift, GiftFace, UseGift } from "@/components/gift-cards";
import { Button, Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import { t } from "@/lib/i18n";
import { bookHref } from "@/lib/links";
import { claimGift, seeGift, type GiftCard } from "@/lib/offers";
import { useApp } from "@/lib/store";

/** Where a gift card's link leads. The code sits after the "#", so it never reaches a server's logs. The barber who scans it can use it right here. */
export default function GiftCardPage() {
  const { ready, signedIn, me, requireAccount, showToast } = useApp();
  const [code, setCode] = useState<string | null>(null), [g, setG] = useState<GiftCard | null | undefined>(undefined), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { const read = () => setCode(location.hash.slice(1).replace(/[^a-z0-9]/gi, "").toUpperCase()); read(); window.addEventListener("hashchange", read); return () => window.removeEventListener("hashchange", read); }, []);
  const load = useCallback(() => { if (!code) { setG(null); return; } setFailed(false); seeGift(code).then(setG).catch(() => setFailed(true)); }, [code]);
  useEffect(() => { if (ready && code !== null) load(); }, [ready, code, load, me.id]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} />;
  if (g === undefined) return <div className="px-4 pt-3"><Skeleton className="h-[200px]" /></div>;
  const h1 = <h1 className="sr-only">{t("Gift card")}</h1>;
  if (!g) return <>{h1}<div className="px-4"><p className="px-4 pb-2 text-subhead text-muted">{code ? t("We couldn't find that gift card. Check the code.") : t("Got a gift card? Type its code.")}</p><AddGift key={code} start={code ?? ""} onAdded={(x) => { history.replaceState(null, "", `#${x.code}`); setCode(x.code); setG(x); }} /></div></>;
  const left = g.status === "active" && g.balanceCents > 0, book = g.barberId && bookHref({ id: g.barberId, username: g.barberUsername });
  return <>{h1}<div className="px-4">
    <GiftFace g={g} />
    {(g.message || g.toName) && <div className="px-1 pt-5">{g.toName && <p className="text-headline">{t("For {name}", { name: g.toName })}</p>}{g.message && <p className="mt-1 whitespace-pre-line text-body [overflow-wrap:anywhere]">{g.message}</p>}</div>}
    <p className="px-1 pt-3 text-subhead text-muted">{t("From {name}", { name: g.buyerName })}</p>
    <div className="pt-6">
      {g.side === "barber" ? left ? <UseGift code={code!} left={g.balanceCents} onDone={setG} /> : null
        : !left ? <p className="text-body text-muted">{t("There's nothing left on this gift card")}</p>
        : g.mine ? <Link href={book || "/barbers"} className={`${linkButton.filled} w-full`}>{t("Book with {name}", { name: g.barberName })}</Link>
        : g.taken ? <Empty title={t("Already added")} text={t("Someone added this gift card to their account.")} />
        : <><Button className="w-full" disabled={busy} onClick={async () => { if (!requireAccount()) return; setBusy(true); try { setG(await claimGift(code!)); showToast(t("Gift card added")); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } }}>{t("Add to my account")}</Button><p className="px-4 pt-3 text-footnote text-muted">{signedIn ? t("Then pick it when you book.") : t("Sign in or create an account, then pick it when you book. You can also show the code at the shop.")}</p></>}
    </div>
  </div></>;
}

"use client";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { ownDomain, type DomainState } from "@/lib/pay";
import { useApp } from "@/lib/store";
import { Copy } from "./icons";
import { Button, Group, Row, Sheet } from "./ui";

/** A barber's own address (yourname.com) for their website: type it, paste the lines where they bought it, check. Not shown until it's set up on our side. */
export function OwnAddress({ on }: { /** Their website is up. */ on: boolean }) {
  const { signedIn, showToast } = useApp(), [d, setD] = useState<DomainState | null>(null), [typing, setTyping] = useState<string | null>(null), [open, setOpen] = useState(false), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { if (signedIn) void ownDomain("check").then(setD).catch(() => {}); }, [signedIn]);
  if (!d?.on) return null;
  const run = async (f: () => Promise<DomainState>, said?: (x: DomainState) => string) => { setBusy(true); try { const x = await f(); setD(x); if (said) showToast(said(x)); return true; } catch (e) { showToast((e as Error).message); return false; } finally { setBusy(false); } };
  const copy = (v: string) => void navigator.clipboard.writeText(v).then(() => showToast(t("Copied"))).catch(() => showToast(v));
  return <>
    <Group header={t("Your own address")} footer={d.domain ? undefined : t("Already have an address like yourname.com? Your website can open there too, at no extra charge.")}>
      {d.domain ? <Row label={<span className="break-all">{d.domain}</span>} sub={d.live ? on ? t("Connected") : t("Connected. Turn your website on to show it.") : t("Two steps left")} onClick={() => setOpen(true)} chevron /> : <Row label={t("Connect an address")} onClick={() => setTyping("")} chevron />}
    </Group>
    <Sheet open={typing !== null} onClose={() => setTyping(null)} title={t("Connect an address")} detent="auto"><form className="px-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => ownDomain("add", typing!))) { setTyping(null); setOpen(true); } }}>
      <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("The address you own")}</span><input type="text" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="yourname.com" value={typing ?? ""} onChange={(e) => setTyping(e.target.value.slice(0, 200))} className="field" /></label>
      <p className="px-4 pt-2 text-footnote text-muted">{t("You buy it yourself, from any company that sells them. We don't sell or renew it.")}</p>
      <Button type="submit" className="mt-4 w-full" disabled={busy || !/\.[a-z]{2,}/i.test(typing ?? "")}>{busy ? t("One moment…") : t("Continue")}</Button></form></Sheet>
    <Sheet open={open && Boolean(d.domain)} onClose={() => { setOpen(false); setAsk(false); }} title={d.domain ?? ""} detent="auto"><div className="px-4">
      {d.live ? <p className="px-4 text-body">{t("It's connected. Your website opens there.")}</p> : <>
        <p className="px-4 text-body">{t("1. Sign in where you bought it and open its DNS settings.")}</p>
        <p className="px-4 pt-2 text-body">{d.lines.length > 1 ? t("2. Add these lines. Remove any others with the same type and name.") : t("2. Add this line. Remove any other with the same type and name.")}</p>
        {d.lines.map((l) => <Group key={l.type + l.name} className="!px-0 !pt-4"><Row label={t("Type")} detail={l.type} /><Row label={t("Name")} detail={l.name} right={<Copy className="h-5 w-5 text-muted" />} onClick={() => copy(l.name)} /><Row label={t("Value")} sub={<span className="break-all">{l.value}</span>} right={<Copy className="h-5 w-5 text-muted" />} onClick={() => copy(l.value)} /></Group>)}
        <p className="px-4 pt-3 text-footnote text-muted">{t("It can take from a few minutes to a day to work.")}</p>
        <Button className="mt-4 w-full" disabled={busy} onClick={() => void run(() => ownDomain("check"), (x) => (x.live ? t("It's connected") : t("Not yet. Check the lines, or try again later.")))}>{busy ? t("Checking…") : t("Check now")}</Button></>}
      {ask ? <Button variant="danger" className="mt-2.5 w-full" disabled={busy} onClick={() => void run(() => ownDomain("remove"), () => t("Address removed")).then((ok) => { if (ok) { setOpen(false); setAsk(false); } })}>{t("Yes, disconnect it")}</Button> : <Button variant="tinted" className="mt-2.5 w-full" onClick={() => setAsk(true)}>{t("Disconnect")}</Button>}
    </div></Sheet>
  </>;
}

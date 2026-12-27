"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ShareSheet } from "@/components/share-sheet";
import { SiteView } from "@/components/site-view";
import { OwnAddress } from "@/components/own-address";
import { Swatches } from "@/components/swatches";
import { Button, Empty, Group, linkButton, LoadError, Row, Segmented, Skeleton, Switch } from "@/components/ui";
import { getBarber, SITE_LAYOUTS, SITE_SECTIONS, type BarberDetail, type BarberSite } from "@/lib/barbers";
import { t } from "@/lib/i18n";
import { SITE } from "@/lib/site";
import { useApp } from "@/lib/store";
import { useStudio } from "@/lib/use-studio";

/** A barber's website: on or off, how it looks, what it shows, and how it looks right now. What it says comes from their page. */
export default function Website() {
  const { me } = useApp(), { site, failed, load, change, live } = useStudio();
  const [b, setB] = useState<BarberDetail | null>(null), [sharing, setSharing] = useState(false);
  useEffect(() => { if (me.id) void getBarber(me.id).then(setB).catch(() => {}); }, [me.id]);
  if (failed) return <LoadError text={t("We couldn't load your website. Check your connection and try again.")} onRetry={() => void load()} />;
  if (site === null) return <Empty page title={t("Websites are for barbers")} text={t("Start your barber page and your website is made from it.")} action={<Link href="/apply" className={linkButton.filled}>{t("Become a barber")}</Link>} />;
  if (!site) return <div className="px-4"><Skeleton className="h-[120px]" /><Skeleton className="mt-4 h-[420px]" /></div>;
  const url = `${SITE}/${me.username ?? ""}`, up = site.on && live && Boolean(me.username), said = up ? t("Everyone can see it.") : !me.username ? t("Add a username first. It becomes your address.") : live ? t("Only you can see it.") : t("It goes public with your page.");
  const text = (key: "headline" | "phone", label: string, max: number, placeholder: string, type = "text") => <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{label}</span><input type={type} maxLength={max} placeholder={placeholder} className="field" value={site[key]} onChange={(e) => change({ [key]: e.target.value })} /></label>;
  return (
    <div className="lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-8">
      <h1 className="sr-only">{t("Your website")}</h1>
      <div>
        <Group className="!pt-0"><Row label={t("Your website")} sub={said} right={<Switch label={t("Your website")} checked={site.on} disabled={!me.username} onChange={(on) => change({ on })} />} />
          {me.username ? <Row label={url.replace(/^https:\/\/(www\.)?/, "")} onClick={up ? () => setSharing(true) : undefined} detail={up ? t("Share") : undefined} /> : <Row label={t("Add a username")} href="/profile?edit=1" />}</Group>
        <OwnAddress on={site.on && live} />
        <div className="space-y-5 px-4 pt-6">
          <div><p className="px-4 pb-2 text-subhead text-muted">{t("Style")}</p><Segmented label={t("Style")} value={site.layout} onChange={(layout) => change({ layout })} options={SITE_LAYOUTS.map(([value, label]) => ({ value, label: t(label) }))} /></div>
          <div><p className="px-4 pb-2 text-subhead text-muted">{t("Background")}</p><Segmented label={t("Background")} value={site.dark ? "dark" : "light"} onChange={(v) => change({ dark: v === "dark" })} options={[{ value: "light", label: t("Light") }, { value: "dark", label: t("Dark") }]} /></div>
          <div><p className="px-4 pb-2 text-subhead text-muted">{t("Color")}</p><Swatches value={site.accent} onPick={(accent) => change({ accent })} /></div>
          {text("headline", t("Line under your name"), 90, t("Fades, lineups and beards in Orlando"))}
          {text("phone", t("Phone (optional)"), 24, "(407) 555-0123", "tel")}
        </div>
        <Group header={t("What it shows")} footer={t("Your name, photos, prices, hours and reviews come from your page. Change them there and your website follows.")}>
          {SITE_SECTIONS.map(([k, label]) => { const on = site.sections.includes(k); return <Row key={k} label={t(label)} right={<Switch label={t(label)} checked={on} onChange={(v) => change({ sections: SITE_SECTIONS.map(([x]) => x).filter((x) => (x === k ? v : site.sections.includes(x))) })} />} />; })}
          <Row label={t("Phone")} right={<Switch label={t("Phone")} checked={site.showPhone && Boolean(site.phone)} disabled={!site.phone} onChange={(showPhone) => change({ showPhone })} />} />
        </Group>
      </div>
      <div className="px-4 pt-8 lg:sticky lg:top-[92px] lg:px-0 lg:pt-0">
        <p className="px-4 pb-2 text-subhead text-muted">{t("Preview")}</p>
        <div className="no-scrollbar h-[620px] overflow-y-auto rounded-card shadow-[inset_0_0_0_.5px_var(--edge),0_4px_24px_rgba(0,0,0,.1)]">{b ? <SiteView b={b} site={{ ...(site as BarberSite), phone: site.showPhone ? site.phone : "" }} preview /> : <Skeleton className="h-full !rounded-none" />}</div>
        {up && <a href={url} target="_blank" rel="noreferrer" className={`${linkButton.tinted} mt-3 w-full`}>{t("Open your website")}</a>}
        {!live && <Button variant="tinted" className="mt-3 w-full" onClick={() => { location.href = "/apply"; }}>{t("Finish your page")}</Button>}
      </div>
      <ShareSheet open={sharing} onClose={() => setSharing(false)} name={me.name} url={url} />
    </div>
  );
}

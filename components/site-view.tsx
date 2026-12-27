"use client";
import Link from "next/link";
import { ACCENTS, byCategory, categoryName, mapsLink, offerName, payNames, photosOf, whereText, type BarberDetail, type BarberSite } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { clockText, count, dateIn, DAY_KEYS, dayName, lengthText, t } from "@/lib/i18n";
import { bookHref } from "@/lib/links";
import { dealLine, offText } from "@/lib/offers";
import { safeHref } from "@/lib/profile-fields";
import { NAME } from "@/lib/site";
import { Star } from "./icons";
import { Avatar } from "./ui";

/** A lighter version of a color, so it reads on dark. */
const light = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.62 + 255 * 0.38).toString(16).padStart(2, "0")).join("")}`;

/** A barber's own website, made of what is on their page: who, services, photos, reviews, hours and place, and a way to book everywhere. */
export function SiteView({ b, site, preview, base = "" }: { b: BarberDetail; site: BarberSite; /** Our address, when the page is at another one. */ base?: string; /** In the builder: nothing leaves the page. */ preview?: boolean }) {
  const photos = photosOf(b), has = (s: BarberSite["sections"][number]) => site.sections.includes(s), hex = ACCENTS[site.accent], accent = hex ? (site.dark ? light(hex) : hex) : "rgb(var(--ink))";
  const fill = { background: accent, color: hex && !site.dark ? "#fff" : hex ? "#191919" : "rgb(var(--paper))" }, big = site.layout === "photo" && photos[0];
  const city = [b.city, b.state].filter(Boolean).join(", "), address = [b.shopName, b.address, city].filter(Boolean).join(", "), links = (["instagram", "tiktok", "facebook"] as const).map((k) => [k, safeHref(b.links?.[k])] as const).filter(([, h]) => h);
  const Book = ({ s = "", className = "", onPhoto, children }: { s?: string; className?: string; /** Black would get lost on a photo: white there. */ onPhoto?: boolean; children: React.ReactNode }) => preview ? <span className={className} style={s ? undefined : onPhoto && !ACCENTS[site.accent] ? { background: "#fff", color: "#191919" } : fill}>{children}</span> : <Link href={base + bookHref(b, s)} className={`pressable ${className}`} style={s ? undefined : onPhoto && !ACCENTS[site.accent] ? { background: "#fff", color: "#191919" } : fill}>{children}</Link>;
  const main = "inline-flex h-[54px] items-center justify-center rounded-full px-7 text-body font-semibold", wrap = "mx-auto w-full max-w-[860px] px-5", h2 = "text-[28px] font-semibold leading-[1.15] tracking-[-.02em]";
  const line = site.headline || (b.years ? count(b.years, "{n} year cutting", "{n} years cutting") : whereText(b));
  const rating = b.reviews > 0 && has("reviews") && <span className="inline-flex items-center gap-1.5"><Star filled className="h-4 w-4" aria-label={t("Rating")} />{Number(b.rating).toFixed(1)} ({b.reviews})</span>;
  return (
    <div className={`${site.dark ? "theme-dark" : "theme-light"} min-h-full bg-paper text-ink`} inert={preview || undefined}>
      {big ? (
        <header className={`relative flex ${preview ? "min-h-[460px]" : "min-h-[min(82dvh,760px)]"} items-end overflow-hidden bg-fill`}>
          <img src={photos[0].url} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_30%]" /><div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/25 to-black/85" />
          <div className={`${wrap} relative pb-10 pt-24 text-white`}><h1 className="text-[clamp(40px,9vw,72px)] font-bold leading-[1.02] tracking-[-.03em] [overflow-wrap:anywhere]">{b.name}</h1><p className="mt-3 text-[19px] leading-[1.4] text-white/85">{line}</p>
            <div className="mt-6 flex flex-wrap items-center gap-4"><Book className={main} onPhoto>{t("Book")}</Book><span className="text-body text-white/85">{rating || whereText(b)}</span></div></div>
        </header>
      ) : site.layout === "simple" ? (
        <header className={`${wrap} pb-4 pt-14`}><h1 className="text-[clamp(40px,9vw,72px)] font-bold leading-[1.02] tracking-[-.03em] [overflow-wrap:anywhere]">{b.name}</h1><p className="mt-3 text-[19px] leading-[1.4] text-muted">{line}</p><div className="mt-6 flex flex-wrap items-center gap-4"><Book className={main}>{t("Book")}</Book><span className="text-body text-muted">{rating || whereText(b)}</span></div></header>
      ) : (
        <header className={`${wrap} pb-4 pt-14 text-center`}><div className="mx-auto w-fit"><Avatar person={b} size={128} /></div><h1 className="mt-5 text-[clamp(34px,7vw,52px)] font-bold leading-[1.05] tracking-[-.03em] [overflow-wrap:anywhere]">{b.name}</h1><p className="mt-2 text-[19px] leading-[1.4] text-muted">{line}</p><div className="mt-6"><Book className={main}>{t("Book")}</Book></div>{rating && <p className="mt-4 text-body text-muted">{rating}</p>}</header>
      )}
      <main className={`${wrap} space-y-14 py-12`}>
        {has("about") && b.bio && <section><h2 className={h2}>{t("About")}</h2><p className="mt-3 whitespace-pre-line text-[17px] leading-[1.6] [overflow-wrap:anywhere]">{b.bio}</p>{b.languages.length > 0 && <p className="mt-3 text-body text-muted">{t("Speaks {list}", { list: b.languages.map((l) => t(l)).join(", ") })}</p>}</section>}
        {has("services") && b.services.length > 0 && <section><h2 className={h2}>{t("Services")}</h2>{(b.deals ?? []).length > 0 && <ul className="mt-5 space-y-2.5">{b.deals!.map((d) => <li key={d.id} className="card flex items-center gap-4 p-5"><div className="min-w-0 flex-1"><p className="text-headline">{d.name}</p><p className="mt-0.5 text-subhead text-muted">{dealLine(d, b.services, dateIn(new Date(), b.timezone))}</p></div><span className="shrink-0 text-headline" style={{ color: accent }}>{offText(d, dollars)}</span></li>)}</ul>}{byCategory(b.services).map(([c, list]) => <div key={c} className="mt-5"><h3 className="text-subhead font-semibold" style={{ color: accent }}>{categoryName(c)}</h3>
          <ul className="mt-1 divide-y divide-line">{list.map((s) => <li key={s.id} className="flex items-center gap-4 py-4"><div className="min-w-0 flex-1"><p className="text-headline">{offerName(s.name)}</p><p className="mt-0.5 text-subhead text-muted">{lengthText(s.minutes)}{s.description ? ` · ${s.description}` : ""}</p></div><span className="shrink-0 text-headline tabular-nums">{dollars(s.priceCents)}</span><Book s={`?s=${s.id}`} className="glass-ctl inline-flex h-11 shrink-0 items-center rounded-full px-4 text-body">{t("Book")}</Book></li>)}</ul></div>)}{b.gifts && <p className="mt-5 text-body">{preview ? <span className="underline underline-offset-4">{t("Give a gift card")}</span> : <Link href={`${base}/gift/${b.username ?? b.id}`} className="underline underline-offset-4">{t("Give a gift card")}</Link>}</p>}</section>}
        {has("photos") && photos.length > 0 && <section><h2 className={h2}>{t("Photos")}</h2><div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">{photos.slice(0, 12).map((p, i) => <img key={p.id} src={p.url} alt={p.caption || t("A cut by {name}", { name: b.name })} loading={i > 3 ? "lazy" : undefined} className="aspect-[2/3] w-full rounded-[20px] bg-fill object-cover" />)}</div></section>}
        {has("reviews") && b.reviewList.length > 0 && <section><h2 className={h2}>{t("Reviews")}</h2><div className="mt-5 grid gap-2.5 sm:grid-cols-2">{b.reviewList.filter((r) => r.body).slice(0, 6).map((r) => <figure key={r.id} className="card p-5"><div className="flex gap-0.5" role="img" aria-label={t("{n} out of 5 stars", { n: r.rating })} style={{ color: accent }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} filled={n <= r.rating} className="h-4 w-4" />)}</div><blockquote className="mt-3 text-body [overflow-wrap:anywhere]">{r.body}</blockquote><figcaption className="mt-3 text-subhead text-muted">{r.author.split(" ")[0]}</figcaption></figure>)}</div></section>}
        {has("visit") && <section><h2 className={h2}>{t("Hours and location")}</h2><div className="mt-5 grid gap-8 sm:grid-cols-2">
          <dl className="space-y-2.5">{DAY_KEYS.map((d) => { const h = b.hours[d]; return <div key={d} className="flex justify-between gap-4 text-body"><dt>{dayName(d)}</dt><dd className="tabular-nums text-muted">{h ? `${clockText(h.from)} – ${clockText(h.to)}` : t("Closed")}</dd></div>; })}</dl>
          <div className="space-y-3 text-body"><p className="[overflow-wrap:anywhere]">{b.place === "shop" ? address : whereText(b)}</p>{b.place === "shop" && b.address && <a href={mapsLink(address)} target="_blank" rel="noreferrer" className="inline-block underline underline-offset-4">{t("Open in Maps")}</a>}{site.phone && <p><a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`} className="underline underline-offset-4">{site.phone}</a></p>}{b.payMethods.length > 0 && <p className="text-muted">{t("Takes {list}", { list: payNames(b.payMethods) })}</p>}
            {links.length > 0 && <p className="flex flex-wrap gap-4">{links.map(([k, h]) => <a key={k} href={h!} target="_blank" rel="noreferrer nofollow" className="underline underline-offset-4">{{ instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" }[k]}</a>)}</p>}</div></div></section>}
        <section className="rounded-[28px] px-6 py-10 text-center" style={fill}><p className="text-[26px] font-semibold leading-[1.2] tracking-[-.02em]">{t("Ready for a fresh cut?")}</p>{preview ? <span className="mt-5 inline-flex h-[54px] items-center rounded-full bg-paper px-7 text-body font-semibold text-ink">{t("Pick a time")}</span> : <Link href={base + bookHref(b, "")} className="pressable mt-5 inline-flex h-[54px] items-center rounded-full bg-paper px-7 text-body font-semibold text-ink">{t("Pick a time")}</Link>}</section>
      </main>
      <footer className={`${wrap} pb-10 text-footnote text-muted`}>{preview ? <span>{t("Made with {name}", { name: NAME })}</span> : <Link href={`${base}/`}>{t("Made with {name}", { name: NAME })}</Link>}</footer>
    </div>
  );
}

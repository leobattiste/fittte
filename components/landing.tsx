"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BarberRow } from "@/components/barber-bits";
import { CaretDown, MapPin, Search } from "@/components/icons";
import { Logo } from "@/components/logo";
import { linkButton, Skeleton } from "@/components/ui";
import { browseBarbers, findBarbers, NO_FILTERS, type Barber } from "@/lib/barbers";
import { LANGS, lang, t } from "@/lib/i18n";
import { barberCta, barberHref, isBarber } from "@/lib/links";
import { NAME, SUPPORT_EMAIL } from "@/lib/site";
import { useApp } from "@/lib/store";

const wrap = "mx-auto w-full max-w-[1200px] px-4 sm:px-8";
const heading = "text-[32px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[42px]";

export const HOME_FAQS: [string, string][] = [
  ["Does it cost anything to book?", "No. Booking is free for clients. Some barbers ask for a deposit, which comes off your price."],
  ["How do I pay?", "In person, the way your barber prefers. If there's a deposit, you pay it here by card or Apple Pay and the rest in person."],
  ["Can I cancel?", "Yes. It's free until the barber's limit, usually 24 hours before. After that the barber keeps the deposit, if there was one."],
  ["Are the barbers licensed?", "Every barber confirms they hold the license their state requires. We don't check it ourselves, so feel free to ask to see it, and report anyone who isn't licensed."],
  ["What does it cost barbers?", "$14.99 a month or $140.99 a year, after 14 days free. That's your page, bookings, website and Studio. No commission on your appointments, and you can cancel anytime."],
  ["Where are you?", "We're starting in Orlando, Florida. More cities come next."],
];

export function Landing({ appStore = null }: { appStore?: string | null }) {
  const { signedIn, me, ready, lang: now, changeLang } = useApp();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [list, setList] = useState<Barber[] | null>(null);
  useEffect(() => { if (ready) browseBarbers().then((l) => setList(findBarbers(l, NO_FILTERS).slice(0, 6))).catch(() => setList([])); }, [ready]);
  const footer: [string, [string, string][]][] = [
    [NAME, [[t("Find a barber"), "/barbers"], [barberCta(me), barberHref(me)], [signedIn ? t("Appointments") : t("Sign in"), signedIn ? "/appointments" : "/sign-in"]]],
    [t("Help"), [[t("Help Center"), "/help"], [t("Contact us"), "/legal/contact"], [t("Trust and safety"), "/legal/safety"]]],
    [t("Legal"), [[t("Terms of service"), "/legal/terms"], [t("Privacy policy"), "/legal/privacy"], [t("Community rules"), "/legal/guidelines"]]],
  ];
  return (
    <div className="min-h-[100dvh] bg-paper text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-paper focus:p-3">{t("Skip to content")}</a>
      <header className="sticky top-0 z-40 pt-[var(--safe-top)]"><div className="header-fade" aria-hidden />
        <div className={`${wrap} relative flex min-h-[72px] items-center justify-between gap-3`}>
          <Logo write />
          <nav aria-label={t("Main")} className="flex items-center gap-5">
            <Link href={isBarber(me) ? "/dashboard" : "#for-barbers"} className="hidden min-h-[44px] items-center text-body sm:flex">{isBarber(me) ? t("Dashboard") : t("For barbers")}</Link>
            <Link href={signedIn ? "/home" : "/sign-in"} className="glass pressable inline-flex h-11 items-center whitespace-nowrap rounded-full px-5 text-body">{signedIn ? t("Open") : t("Sign in")}</Link>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className={`${wrap} grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16`}>
          <div className="min-w-0">
            <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em] md:text-[56px]">{t("Your barber, booked in a minute.")}</h1>
            <p className="mt-4 max-w-[540px] text-[17px] leading-[1.55] text-muted">{t("See real cuts, real prices and the next open time. Pick yours. No calls, no waiting around.")}</p>
            <form className="mt-7 flex max-w-[540px] gap-2" role="search" onSubmit={(e) => { e.preventDefault(); router.push(`/barbers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); }}>
              <label className="field-box flex h-[54px] min-w-0 flex-1 items-center gap-2.5 rounded-full glass-ctl px-4"><Search className="h-6 w-6 shrink-0 text-muted" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Try “fade under $30”")} aria-label={t("Search by name, city, service, price or day")} className="min-w-0 flex-1 bg-transparent text-body outline-none" /></label>
              <button type="submit" className="pressable h-[54px] shrink-0 rounded-full bg-ink px-6 text-body text-paper">{t("Find")}</button>
            </form>
            <Link href="/barbers?near=1" className="mt-3 inline-flex min-h-[44px] items-center gap-2 text-body"><MapPin className="h-5 w-5" />{t("Barbers near me")}</Link>
          </div>
          <HeroPanel />
        </section>

        {(list === null || list.length > 0) && <section className={`${wrap} py-10`}>
          <div className="flex items-end justify-between gap-4"><h2 className={heading}>{t("Barbers")}</h2><Link href="/barbers" className="shrink-0 pb-1 text-body underline underline-offset-4">{t("See all")}</Link></div>
          <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5 xl:grid-cols-3">{list ? list.map((b) => <BarberRow key={b.id} b={b} />) : [0, 1, 2].map((i) => <Skeleton key={i} className="h-[290px]" />)}</div>
        </section>}

        <Steps title={t("How booking works")} steps={[
          [t("Find your barber"), t("Search by city, service, price or language. Look through their cuts and reviews from people who really sat in the chair.")],
          [t("Pick a time that's open"), t("Every time you see is free right now. Nobody else can take it while you book.")],
          [t("Show up"), t("We remind you the day before. Pay in person, and leave a review after.")],
        ]} />

        <section id="for-barbers" className={`${wrap} scroll-mt-20 py-10`}>
          <div className="card grid gap-8 p-6 sm:p-10 lg:grid-cols-2 lg:items-center lg:gap-14">
            <div>
              <h2 className={heading}>{t("Barbers: fill your chair, keep every dollar.")}</h2>
              <p className="mt-4 text-[17px] leading-[1.55] text-muted">{t("Your own page with your cuts, prices and hours. Clients book themselves while you work.")}</p>
              <Link href={barberHref(me)} className={`${linkButton.filled} mt-6`}>{barberCta(me)}</Link>
            </div>
            <dl className="hairlines">
              {[[t("14 days free"), t("Then $14.99 a month or $140.99 a year. Cancel anytime. No commission.")], [t("Deposits"), t("Ask for $10 or the full price up front. If they cancel late or don't come, you keep it.")], [t("Your rules"), t("Your hours, your breaks, your notice. Book instantly or approve each request.")], [t("Your website and Studio"), t("Your own site in a minute, and business cards, menus, flyers and signs ready to print.")], [t("Your language"), t("English, Spanish or French, for you and for your clients.")]].map(([k, v]) => <div key={k} className="px-4 py-4"><dt className="text-headline">{k}</dt><dd className="mt-1 text-body text-muted">{v}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className={`${wrap} py-10`}><h2 className={heading}>{t("Questions")}</h2><div className="mt-6"><Faqs items={HOME_FAQS} /></div></section>
      </main>

      <footer className="mt-10 bg-card">
        <div className={`${wrap} grid gap-10 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]`}>
          <div><Logo /><p className="mt-3 max-w-[360px] text-body text-muted">{t("Find and book your barber.")}</p>
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label={t("Language")}>{LANGS.map(([k, l]) => <button key={k} type="button" lang={k} aria-pressed={now === k} onClick={() => changeLang(k)} className={now === k ? "pick-on" : "pick"}>{l}</button>)}</div>
            {appStore && <a href={appStore} className={`${linkButton.tinted} mt-5`}>{t("Get the iPhone app")}</a>}</div>
          <nav aria-label={t("Footer")} className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">{footer.map(([title, links]) => <div key={title}><h2 className="text-subhead text-muted">{title}</h2><ul className="mt-2">{links.map(([l, h]) => <li key={h}><Link href={h} className="inline-flex min-h-[44px] items-center text-body hover:underline">{l}</Link></li>)}</ul></div>)}</nav>
        </div>
        <div className="border-t border-line"><p className={`${wrap} pb-[calc(24px+var(--safe-bottom))] pt-6 text-subhead text-muted`}>© {new Date().getFullYear()} {NAME} · {SUPPORT_EMAIL}</p></div>
      </footer>
    </div>
  );
}

function Steps({ title, steps }: { title: string; steps: [string, string][] }) {
  return <section className={`${wrap} py-10`}><h2 className={heading}>{title}</h2><ol className="mt-6 grid gap-6 md:grid-cols-3 md:gap-10">{steps.map(([a, b], i) => <li key={a} className="flex gap-3 md:block"><span className="w-7 shrink-0 text-[17px] tabular-nums text-muted">{i + 1}</span><div className="md:mt-2"><h3 className="text-title3">{a}</h3><p className="mt-1 text-body text-muted">{b}</p></div></li>)}</ol></section>;
}

export function Faqs({ items }: { items: [string, string][] }) {
  return <div className="group-list">{items.map(([q, a]) => <details key={q} className="group"><summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-body [&::-webkit-details-marker]:hidden">{t(q)}<CaretDown className="h-5 w-5 shrink-0 text-faint transition-transform group-open:rotate-180" /></summary><p className="px-4 pb-5 text-body text-muted">{t(a)}</p></details>)}</div>;
}

/** What booking looks like: an example, said to be one. */
function HeroPanel() {
  const fr = lang() === "fr", times = fr ? ["9 h", "10 h 15", "11 h 30", "14 h", "15 h 15", "16 h 30"] : ["9:00 AM", "10:15 AM", "11:30 AM", "2:00 PM", "3:15 PM", "4:30 PM"];
  return (
    <figure className="card w-full p-5" aria-label={t("Example of a barber's booking page")}>
      <div aria-hidden>
        <div className="flex items-center gap-3"><span className="grid h-14 w-14 place-items-center rounded-full bg-ink text-title3 text-paper">JB</span><div><p className="text-headline">Jean Baptiste</p><p className="text-subhead text-muted">Orlando · 4.9 (38)</p></div></div>
        <div className="hairlines mt-4">{[[t("Haircut"), "$35"], [t("Haircut and beard"), "$45"], [t("Lineup"), "$15"]].map(([l, p], i) => <p key={l} className="flex justify-between py-3 text-body"><span>{l}</span><span className={i ? "text-muted" : "font-semibold"}>{p}</span></p>)}</div>
        <p className="mt-3 text-subhead text-muted">{t("Tomorrow")}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">{times.map((x, i) => <span key={x} className={`grid h-11 place-items-center rounded-full text-subhead tabular-nums ${i === 1 ? "bg-ink text-paper" : "glass-ctl"}`}>{x}</span>)}</div>
        <span className="mt-4 grid h-[50px] place-items-center rounded-full bg-ink text-body text-paper">{t("Book appointment")}</span>
      </div>
      <figcaption className="pt-3 text-center text-footnote text-muted">{t("Example")}</figcaption>
    </figure>
  );
}

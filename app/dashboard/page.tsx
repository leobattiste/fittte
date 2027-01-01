"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AppointmentCard } from "@/components/appointment";
import { AvailabilityEditor, BookingEditor, PersonalEditor, PhotosEditor, PlaceEditor, ProfileEditor, ServicesEditor, TimeOffEditor } from "@/components/barber-editors";
import { TimeOffSheet, WalkInSheet } from "@/components/barber-tools";
import { DayView } from "@/components/day-view";
import { CaretLeft, CaretRight, Copy } from "@/components/icons";
import { Tabs } from "@/components/tabs";
import { Button, Empty, Group, LoadError, Row, Segmented, Sheet, Skeleton } from "@/components/ui";
import { isUpcoming, pauseBarber, payNames, placeName, whereText, serviceNames, type Appointment, type MyBarber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { addDays, count, dateIn, dayLabel, fullDay, monthName, t, timeOf } from "@/lib/i18n";
import { isBarber, profileHref } from "@/lib/links";
import { HOST, SITE } from "@/lib/site";
import { planLine } from "@/lib/plans";
import { useApp } from "@/lib/store";
import { useAppointments } from "@/lib/use-appointments";
import { useMyBarber, type Editor } from "@/lib/use-my-barber";

type Tab = "today" | "calendar" | "setup" | "earnings";
const TABS: Tab[] = ["today", "calendar", "setup", "earnings"];
export default function Page() { return <Suspense><Dashboard /></Suspense>; }

function Dashboard() {
  const params = useSearchParams(), router = useRouter(), wanted = params.get("a");
  const { me, ready, signedIn } = useApp();
  const { b, failed, load, editor } = useMyBarber();
  const { list, failed: listFailed, load: loadList } = useAppointments("barber");
  const tab = (TABS as string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as Tab) : "today";
  const setTab = (x: Tab) => router.replace(x === "today" ? "/dashboard" : `/dashboard?tab=${x}`, { scroll: false });
  const [walkIn, setWalkIn] = useState<string | null>(null), [block, setBlock] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (ready && signedIn && !isBarber(me)) router.replace("/apply"); }, [ready, signedIn, me, router]);
  useEffect(() => { if (wanted) setOpen(wanted); }, [wanted]);
  const opened = list?.find((a) => a.id === open), again = () => { void loadList(); void load(); };

  if (failed) return <LoadError text={t("We couldn't load your Dashboard. Check your connection and try again.")} onRetry={() => void load()} />;
  if (!b || !editor || !isBarber(me)) return <div className="px-4"><Skeleton className="h-[60px]" /><Skeleton className="mt-4 h-[300px]" /></div>;
  const waiting = (list ?? []).filter((a) => a.status === "requested" && isUpcoming(a)).length;
  return (
    <>
      <h1 className="sr-only">{t("Dashboard")}</h1>
      <div className="mx-4"><Tabs id="dash" label={t("Dashboard")} value={tab} onChange={setTab} options={[{ value: "today", label: waiting ? `${t("Today")} (${waiting})` : t("Today") }, { value: "calendar", label: t("Calendar") }, { value: "setup", label: t("Setup") }, { value: "earnings", label: t("Earnings") }]} /></div>
      <div role="tabpanel" id={`dash-panel-${tab}`} aria-labelledby={`dash-tab-${tab}`}>
        {tab !== "setup" && listFailed ? <LoadError text={t("We couldn't load your appointments. Check your connection and try again.")} onRetry={() => void loadList()} />
          : tab !== "setup" && !list ? <Skeleton className="mx-4 mt-4 h-[300px]" />
          : tab === "today" ? <Today b={b} list={list!} again={again} onWalkIn={() => setWalkIn("")} onBlock={() => setBlock("")} e={editor} />
          : tab === "calendar" ? <Calendar b={b} list={list!} onOpen={(a) => setOpen(a.id)} onWalkIn={setWalkIn} onBlock={setBlock} />
          : tab === "setup" ? <Setup e={editor} /> : <Earnings b={b} list={list!} />}
      </div>
      {walkIn !== null && <WalkInSheet b={b} day={walkIn || undefined} onClose={() => setWalkIn(null)} onDone={again} />}
      {block !== null && <TimeOffSheet b={b} day={block || undefined} onClose={() => setBlock(null)} onDone={again} />}
      <Sheet open={Boolean(opened)} onClose={() => { setOpen(null); if (wanted) router.replace("/dashboard", { scroll: false }); }} title={t("Appointment")} detent="auto">{opened && <div className="px-4"><AppointmentCard a={opened} onChange={again} /></div>}</Sheet>
    </>
  );
}

function Today({ b, list, again, onWalkIn, onBlock, e }: { b: MyBarber; list: Appointment[]; again: () => void; onWalkIn: () => void; onBlock: () => void; e: Editor }) {
  const { me, showToast } = useApp();
  const today = dateIn(new Date(), b.timezone), first = (x: Appointment, y: Appointment) => +new Date(x.startsAt) - +new Date(y.startsAt);
  const requests = list.filter((a) => a.status === "requested" && isUpcoming(a)).sort(first);
  const day = list.filter((a) => dateIn(a.startsAt, b.timezone) === today && ["confirmed", "completed", "no_show", "held"].includes(a.status) && (a.status !== "held" || isUpcoming(a))).sort(first);
  const next = list.filter((a) => ["confirmed", "held"].includes(a.status) && isUpcoming(a) && dateIn(a.startsAt, b.timezone) > today).sort(first).slice(0, 3);
  const link = `${HOST.replace(/^www\./, "")}/@${me.username ?? me.id}`;
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-5">
      <div>
        {b.status === "paused" && <div className="note-warn mx-4 mt-4 flex items-center justify-between gap-3"><p className="text-subhead">{t("Your page is paused. Nobody new can book.")}</p><Button small variant="tinted" disabled={e.busy} onClick={() => void e.run(() => pauseBarber(false), t("Your page is live"))}>{t("Go live")}</Button></div>}
        <div className="flex gap-2 px-4 pt-4"><Button variant="tinted" className="flex-1" onClick={onWalkIn}>{t("Add walk-in")}</Button><Button variant="tinted" className="flex-1" onClick={onBlock}>{t("Block time")}</Button></div>
        {requests.length > 0 && <Section title={count(requests.length, "{n} request", "{n} requests")}>{requests.map((a) => <AppointmentCard key={a.id} a={a} onChange={again} />)}</Section>}
        <Section title={dayLabel(today, b.timezone)}>{day.length ? day.map((a) => <AppointmentCard key={a.id} a={a} onChange={again} />) : <p className="panel p-4 text-body text-muted">{t("No appointments today.")}</p>}</Section>
        {next.length > 0 && <Section title={t("Coming up")}>{next.map((a) => <AppointmentCard key={a.id} a={a} onChange={again} />)}</Section>}
      </div>
      <div className="lg:order-none">
        <Group header={t("Your booking link")} footer={t("Put it in your Instagram bio, or text it to clients.")}><Row label={<span className="break-all">{link}</span>} right={<Copy className="h-5 w-5 text-muted" />} onClick={async () => { const url = `${SITE}/@${me.username ?? me.id}`; if (navigator.share) { await navigator.share({ url }).catch(() => {}); } else await navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(url)); }} /><Row label={t("See your page")} href={profileHref(me)} /></Group>
      </div>
    </div>
  );
}
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="px-4 pt-6"><h2 className="px-4 pb-2 text-subhead text-muted">{title}</h2><div className="flex flex-col gap-3">{children}</div></section>;

function Calendar({ b, list, onOpen, onWalkIn, onBlock }: { b: MyBarber; list: Appointment[]; onOpen: (a: Appointment) => void; onWalkIn: (d: string) => void; onBlock: (d: string) => void }) {
  const today = dateIn(new Date(), b.timezone);
  const [view, setView] = useState<"day" | "week">("day"), [day, setDay] = useState(today);
  const step = view === "day" ? 1 : 7, days = Array.from({ length: 7 }, (_, i) => addDays(day, i));
  const on = (d: string) => list.filter((a) => dateIn(a.startsAt, b.timezone) === d && (isUpcoming(a) || ["confirmed", "completed", "no_show"].includes(a.status))).sort((x, y) => +new Date(x.startsAt) - +new Date(y.startsAt));
  const round = "pressable grid h-11 w-11 shrink-0 place-items-center rounded-full glass-ctl";
  return (
    <div className="px-4 pt-4">
      <div className="flex items-center gap-2">
        <button type="button" aria-label={t("Earlier")} onClick={() => setDay(addDays(day, -step))} className={round}><CaretLeft className="h-5 w-5" /></button>
        <button type="button" onClick={() => setDay(today)} className="min-w-0 flex-1 truncate text-headline">{view === "day" ? dayLabel(day, b.timezone) : `${fullDay(day, undefined, true)} – ${fullDay(days[6], undefined, true)}`}</button>
        <button type="button" aria-label={t("Later")} onClick={() => setDay(addDays(day, step))} className={round}><CaretRight className="h-5 w-5" /></button>
      </div>
      <div className="mx-auto mt-3 max-w-[320px]"><Segmented label={t("View")} value={view} onChange={setView} options={[{ value: "day", label: t("Day") }, { value: "week", label: t("Week") }]} /></div>
      {view === "day" ? <><div className="mt-4"><DayView b={b} list={list} day={day} onOpen={onOpen} /></div>
        {day >= today && <div className="mt-4 flex gap-2"><Button variant="tinted" className="flex-1" onClick={() => onWalkIn(day)}>{t("Add walk-in")}</Button><Button variant="tinted" className="flex-1" onClick={() => onBlock(day)}>{t("Block time")}</Button></div>}</>
        : <div className="mt-4 grid gap-3 lg:grid-cols-7 lg:gap-2">{days.map((d) => { const its = on(d); return (
          <section key={d} className="panel overflow-hidden"><button type="button" onClick={() => { setDay(d); setView("day"); }} className="flex w-full items-baseline justify-between px-4 pb-1 pt-3 text-left lg:px-3"><span className="text-headline">{fullDay(d, undefined, true)}</span><span className="text-subhead text-muted tabular-nums">{its.length || ""}</span></button>
            {its.length ? <ul className="pb-2">{its.map((a) => <li key={a.id}><button type="button" onClick={() => onOpen(a)} className="flex min-h-[44px] w-full items-baseline gap-3 px-4 py-2 text-left text-subhead lg:flex-col lg:gap-0 lg:px-3"><span className="w-[72px] shrink-0 tabular-nums text-muted lg:w-auto">{timeOf(a.startsAt, b.timezone)}</span><span className="min-w-0 truncate lg:w-full">{a.peer.name}<span className="text-muted lg:hidden"> · {serviceNames(a)}</span></span></button></li>)}</ul> : <p className="px-4 pb-3 text-subhead text-muted lg:px-3">{t("Nothing booked")}</p>}</section>); })}</div>}
    </div>
  );
}

type Part = "page" | "place" | "services" | "hours" | "off" | "photos" | "rules" | "me";
function Setup({ e }: { e: Editor }) {
  const [part, setPart] = useState<Part | null>(null), { b, run } = e, router = useRouter();
  const open = Object.keys(b.hours).length, off = b.timeOff.length;
  const rows: [Part, string, string][] = [
    ["page", t("Professional profile"), t("Photo, name, biography, specialties, links")],
    ["place", t("Where you work"), [placeName(b.place), whereText(b)].filter(Boolean).join(" · ")],
    ["services", t("Services and prices"), count(b.services.filter((s) => s.active).length, "{n} service", "{n} services")],
    ["hours", t("Availability"), count(open, "Open {n} day a week", "Open {n} days a week")],
    ["off", t("Time off"), off ? count(off, "{n} time blocked", "{n} times blocked") : t("None planned")],
    ["photos", t("Portfolio"), count(b.photos.length, "{n} photo", "{n} photos")],
    ["rules", t("Booking preferences"), [b.instant ? t("Books instantly") : t("You approve each request"), payNames(b.payMethods), t("free until {n} h before", { n: b.cancelHours })].filter(Boolean).join(" · ")],
    ["me", t("Personal information"), t("Only we see this")],
  ];
  return (
    <>
      <Group>{rows.map(([k, l, s]) => <Row key={k} label={l} sub={s} onClick={() => setPart(k)} chevron />)}</Group>
      <Group footer={b.payouts ? undefined : t("Needed only if you want to take deposits. Without it, clients pay you in person.")}><Row label={t("Payouts")} sub={b.payouts ? t("Ready. Deposits go to your bank.") : t("Set up")} href="/dashboard/payouts" /></Group>
      <Group><Row label={t("Offers")} sub={t("Money off for slow days or new clients.")} href="/dashboard/offers" /><Row label={t("Client subscriptions")} sub={t("One price a month for your regulars.")} href="/dashboard/subscriptions" /><Row label={t("Gift cards")} sub={t("Sell them on your page, use them at the shop.")} href="/dashboard/gifts" /></Group>
      <Group><Row label={t("Your website")} sub={t("Made from your page, with your own link.")} href="/dashboard/website" /><Row label={t("Studio")} sub={t("Cards, menus, flyers, posts and signs.")} href="/dashboard/studio" /><Row label={t("Plan")} sub={planLine(b.plan)} href="/dashboard/plan" /></Group>
      <Group footer={b.status === "live" ? t("Pausing hides your page. Appointments you already have stay.") : undefined}><Row label={b.status === "live" ? t("Pause my page") : t("Go live again")} onClick={() => void run(() => pauseBarber(b.status === "live"), b.status === "live" ? t("Your page is paused") : t("Your page is live"))} /></Group>
      <Sheet open={part !== null} onClose={() => { setPart(null); router.refresh(); }} title={rows.find(([k]) => k === part)?.[1] ?? ""}>
        {part === "page" && <ProfileEditor e={e} />}{part === "me" && <PersonalEditor e={e} />}{part === "place" && <PlaceEditor e={e} />}{part === "services" && <ServicesEditor e={e} />}{part === "hours" && <AvailabilityEditor e={e} />}{part === "off" && <TimeOffEditor e={e} />}{part === "photos" && <PhotosEditor e={e} />}{part === "rules" && <BookingEditor e={e} />}
      </Sheet>
    </>
  );
}

function Earnings({ b, list }: { b: MyBarber; list: Appointment[] }) {
  const [back, setBack] = useState(0);
  const [y, m] = useMemo(() => { const [yy, mm] = dateIn(new Date(), b.timezone).split("-").map(Number), n = yy * 12 + mm - 1 - back; return [Math.floor(n / 12), n % 12]; }, [b.timezone, back]);
  const key = `${y}-${String(m + 1).padStart(2, "0")}`, its = list.filter((a) => dateIn(a.startsAt, b.timezone).startsWith(key));
  const done = its.filter((a) => a.status === "completed"), sum = (l: Appointment[], f: (a: Appointment) => number) => l.reduce((n, a) => n + f(a), 0);
  const covered = sum(done, (a) => a.subCents ?? 0);
  const kept = its.filter((a) => ["paid", "kept"].includes(a.deposit)), returned = its.filter((a) => ["refund_due", "refunded"].includes(a.deposit)), money = its.filter((a) => ["paid", "kept", "refund_due", "refunded"].includes(a.deposit));
  const round = "pressable grid h-11 w-11 shrink-0 place-items-center rounded-full glass-ctl disabled:text-faint";
  return (
    <div>
      <div className="flex items-center gap-2 px-4 pt-4"><button type="button" aria-label={t("Earlier")} onClick={() => setBack(back + 1)} className={round}><CaretLeft className="h-5 w-5" /></button><p className="flex-1 text-center text-headline first-letter:uppercase">{monthName(m)} {y}</p><button type="button" aria-label={t("Later")} disabled={!back} onClick={() => setBack(back - 1)} className={round}><CaretRight className="h-5 w-5" /></button></div>
      <div className="mx-4 mt-4 card p-4"><p className="text-subhead text-muted">{t("Cuts done")}</p><p className="text-title1 tabular-nums text-money">{dollars(sum(done, (a) => a.priceCents))}</p><p className="text-subhead text-muted">{count(done.length, "{n} appointment, at your listed prices", "{n} appointments, at your listed prices")}</p>{covered > 0 && <p className="text-subhead text-muted">{t("Plus {amount} of cuts paid for by subscriptions.", { amount: dollars(covered) })}</p>}</div>
      <Group footer={t("Stripe's card fee, 2.9% + 30¢, comes out of each deposit. We take nothing.")}>
        <Row label={t("Deposits received")} detail={<span className="tabular-nums">{dollars(sum(kept, (a) => a.depositCents))}</span>} />
        <Row label={t("Kept from late cancels and missed visits")} detail={<span className="tabular-nums">{dollars(sum(its.filter((a) => a.deposit === "kept"), (a) => a.depositCents))}</span>} />
        <Row label={t("Refunded")} detail={<span className="tabular-nums">{dollars(sum(returned, (a) => a.depositCents))}</span>} />
        <Row label={t("Payouts and bank")} href="/dashboard/payouts" />
      </Group>
      {money.length ? <Group header={t("Deposits")}>{money.map((a) => <Row key={a.id} label={a.peer.name} sub={`${fullDay(dateIn(a.startsAt, b.timezone), undefined, true)} · ${serviceNames(a)}`} detail={<span className={`tabular-nums ${["refunded", "refund_due"].includes(a.deposit) ? "line-through" : ""}`}>{dollars(a.depositCents)}</span>} />)}</Group> : <Empty title={t("No deposits this month")} text={b.payouts ? t("Add a deposit to a service in Setup, and people are more likely to show up.") : t("Set up payouts to take deposits, so people are more likely to show up.")} />}
    </div>
  );
}

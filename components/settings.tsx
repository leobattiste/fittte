"use client";
import { ICON_CHOICES, setIconChoice, useIconChoice } from "@/lib/icon-choice";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AvailabilityEditor, BookingEditor, PersonalEditor, PhotosEditor, PlaceEditor, ProfileEditor, ServicesEditor, TimeOffEditor } from "@/components/barber-editors";
import { Receipt } from "@/components/appointment";
import { MyGiftCards } from "@/components/gift-cards";
import { MySubscriptions } from "@/components/subscriptions";
import { CheckoutForm, type CheckoutSession } from "@/components/in-app-checkout";
import { PopMenu } from "@/components/pop-menu";
import { ChangeEmail } from "@/components/change-email";
import { DeleteAccountSheet } from "@/components/delete-account";
import { ProfileForm } from "@/components/profile-form";
import { ShareSheet } from "@/components/share-sheet";
import { Bank, Bug, Bulb, Calendar, CalendarPlus, Camera, Chat, Check, Copy, Card, Envelope, Eye, FileText, IdCard, LinkIcon, Lock, MapPin, Pause, Phone, Prohibit, Gift, Dots, Percent, Plus, Star, Qr, Question, ReceiptIcon_, Renew, Scissors, Shield, Sliders, Trash, UserCircle, Users, Wallet } from "@/components/icons";
import { Avatar, Button, Empty, Group, LoadError, Row, Segmented, Sheet, Skeleton, Switch } from "@/components/ui";
import { isUpcoming, myAppointments, pauseBarber, serviceNames, takeBookings, type Appointment } from "@/lib/barbers";
import { useAlerts } from "@/lib/device-alerts";
import { dollars, shortDate } from "@/lib/format";
import { count, LANGS, t, whenText } from "@/lib/i18n";
import { isBarber, profileHref } from "@/lib/links";
import { appStoreLink, calendarAddress, myData, sendFeedback } from "@/lib/settings-links";
import { NAME, SITE, SUPPORT_EMAIL } from "@/lib/site";
import { useApp } from "@/lib/store";
import { myGifts, soldGifts } from "@/lib/offers";
import { cardEnds, cardName, cardOver, cards, type SavedCard } from "@/lib/pay";
import { getSupabase } from "@/lib/supabase";
import { setTheme, useThemeChoice, type ThemeChoice } from "@/lib/theme";
import type { NotificationPrefs, Person } from "@/lib/types";
import { chooseUnit, useUnit } from "@/lib/unit-choice";
import { useMyBarber, type Editor } from "@/lib/use-my-barber";
import { openPass, useWallet } from "@/lib/wallet-link";

const icon = "h-6 w-6";
const Wait = () => <div className="px-4 pt-3" aria-busy="true" aria-label={t("Loading")}><Skeleton className="h-[220px]" /></div>;

/* ───────── Account ───────── */
function Account() {
  const { me } = useApp();
  return <Group className="!pt-1">
    <Row icon={<UserCircle className={icon} />} label={t("Personal information")} sub={[me.name, me.username && `@${me.username}`].filter(Boolean).join(" · ")} href="/settings/personal" />
    <Row icon={<Envelope className={icon} />} label={t("Email address")} sub={<span className="break-all">{me.email}</span>} href="/settings/email" />
    <Row icon={<Phone className={icon} />} label={t("Phone number")} sub={me.phone || t("Not added")} href="/settings/phone" />
    <Row icon={<Lock className={icon} />} label={t("Password and security")} href="/profile/password" />
    <Row icon={<LinkIcon className={icon} />} label={t("Connected accounts")} href="/settings/connected" />
  </Group>;
}
function PhoneNumber() {
  const { me, updateProfile, showToast } = useApp(), router = useRouter(), [v, setV] = useState(me.phone), [busy, setBusy] = useState(false);
  const digits = v.replace(/\D/g, "").length, ok = !v.trim() || (digits >= 10 && digits <= 15);
  return <form className="px-4 pt-3" onSubmit={async (e) => { e.preventDefault(); if (!ok) return; setBusy(true); const done = await updateProfile({ phone: v }); setBusy(false); if (done) { showToast(t("Saved")); router.replace("/settings/account"); } }}>
    <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Phone number")}</span><input type="tel" autoComplete="tel" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d+()\-. ]/g, "").slice(0, 24))} className="field" /></label>
    <p className="px-4 pt-2 text-footnote text-muted">{!ok ? t("Enter a full phone number.") : t("Only your barber sees it, once your appointment is confirmed. Leave it empty to remove it.")}</p>
    <Button type="submit" className="mt-4 w-full" disabled={busy || !ok || v.trim() === me.phone}>{busy ? t("Saving…") : t("Save")}</Button>
  </form>;
}
function Connected() {
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => { void getSupabase()!.auth.getUser().then(({ data }) => setList((data.user?.identities ?? []).map((i) => i.provider))).catch(() => setList([])); }, []);
  if (!list) return <Wait />;
  return <Group className="!pt-1" footer={t("To connect Apple, choose Continue with Apple the next time you sign in, with the same email.")}>
    <Row label={t("Email and password")} detail={t("Connected")} />
    <Row label="Apple" detail={list.includes("apple") ? t("Connected") : t("Not connected")} />
  </Group>;
}

/* ───────── Preferences, notifications, privacy ───────── */
function AppIconChoices() {
  const chosen = useIconChoice();
  return <Group header={t("App icon")} footer={t("Used in this browser and for new Home Screen installs.")}>
    {ICON_CHOICES.map(([color, label]) => <Row key={color} label={<span className="flex items-center gap-4"><img src={`/icon-${color}.svg`} alt="" className="h-11 w-11 shrink-0 rounded-[11px]" /><span>{t(label)}</span></span>} selected={chosen === color} right={chosen === color ? <Check className="h-5 w-5" /> : undefined} onClick={() => setIconChoice(color)} />)}
  </Group>;
}
function Preferences() {
  const { lang, changeLang } = useApp(), theme = useThemeChoice(), unit = useUnit();
  return <>
    <div className="px-4 pt-1"><p className="px-4 pb-2 text-subhead text-muted">{t("Appearance")}</p><Segmented<ThemeChoice> label={t("Appearance")} value={theme} onChange={setTheme} options={[{ value: "system", label: t("System") }, { value: "light", label: t("Light") }, { value: "dark", label: t("Dark") }]} /></div>
    <AppIconChoices />
    <Group header={t("Language")} footer={t("Emails and alerts use this language too.")}>{LANGS.map(([k, l]) => <Row key={k} label={<span lang={k}>{l}</span>} selected={k === lang} right={k === lang ? <Check className="h-5 w-5" aria-hidden /> : undefined} onClick={() => changeLang(k)} />)}</Group>
    <div className="px-4 pt-7"><p className="px-4 pb-2 text-subhead text-muted">{t("Distance")}</p><Segmented label={t("Distance")} value={unit} onChange={chooseUnit} options={[{ value: "mi", label: t("Miles") }, { value: "km", label: t("Kilometers") }]} /></div>
  </>;
}
export function NotificationSettings() {
  const { me, updatePrefs, showToast } = useApp(), { state, busy, set } = useAlerts();
  const row = (k: keyof NotificationPrefs, label: string, sub: string) => <Row label={label} sub={sub} right={<Switch label={label} checked={me.prefs[k] !== false} onChange={(v) => void updatePrefs({ [k]: v })} />} />;
  const why = state === "install" ? t("On iPhone, add this site to your Home Screen first, then turn this on there. Or use the app.") : state === "blocked" ? t("Notifications are blocked. Allow them for this site in your browser settings.") : state === "unsupported" ? t("This browser can't get notifications") : t("You can accept or decline a booking right from the notification.");
  return <>
    <Group className="!pt-1" header={t("How we reach you")} footer={why}>
      <Row label={t("Push notifications")} sub={t("On this device")} right={<Switch label={t("Push notifications")} checked={state === "on"} disabled={busy || !["on", "off"].includes(state)} onChange={(on) => void set(on).catch((e) => showToast((e as Error).message))} />} />
      {row("email", t("Email notifications"), me.email)}
    </Group>
    <Group header={t("What about")} footer={t("Everything still shows on the Notifications page. This is only about emails and alerts.")}>
      {row("reminders", t("Appointment reminders"), t("The day before"))}
      {row("bookings", t("Booking updates"), t("Requests, changes, cancellations, deposits and gift cards"))}
      {row("messages", t("Messages"), t("When someone writes to you"))}
      {row("requests", t("Message requests"), t("When someone new writes to you"))}
      {isBarber(me) && row("reviews", t("Reviews"), t("When a client rates you"))}
      <Row label={t("Promotional offers")} sub={t("From barbers you've been to. Never by email.")} right={<Switch label={t("Promotional offers")} checked={me.prefs.offers === true} onChange={(offers) => void updatePrefs({ offers })} />} />
    </Group>
  </>;
}
function Privacy() {
  const { me, updateProfile, showToast } = useApp(), [where, setWhere] = useState<string | null>(null);
  useEffect(() => { void navigator.permissions?.query({ name: "geolocation" }).then((p) => setWhere(p.state)).catch(() => {}); }, []);
  const put = async (p: Parameters<typeof updateProfile>[0]) => { if (await updateProfile(p)) showToast(t("Saved")); };
  return <>
    {isBarber(me) ? <Group className="!pt-1"><Row icon={<Eye className={icon} />} label={t("Profile visibility")} sub={t("Your barber page is public while it's live.")} href="/settings/listing" /></Group>
      : <Group className="!pt-1" footer={me.isPrivate ? t("Only barbers you booked and people you talked with can open your profile.") : t("Anyone with the link can see your name and photo. You're never in search results.")}><Row icon={<Eye className={icon} />} label={t("Private profile")} right={<Switch label={t("Private profile")} checked={me.isPrivate} onChange={(isPrivate) => void put({ isPrivate })} />} /></Group>}
    <Group footer={t("Everyone can message you. When this is on, messages from new people wait in Requests until you answer.")}>
      <Row icon={<Chat className={icon} />} label={t("Send new messages to Requests")} right={<Switch label={t("Send new messages to Requests")} checked={me.newToRequests} onChange={(newToRequests) => void put({ newToRequests })} />} /></Group>
    <Group footer={t("We use it to show how far barbers are, and never save it. You change it in your browser's settings for this site.")}><Row icon={<MapPin className={icon} />} label={t("Location")} detail={where === "granted" ? t("Allowed") : where === "denied" ? t("Blocked") : t("Asks first")} /></Group>
    <Group><Row icon={<Prohibit className={icon} />} label={t("Blocked accounts")} href="/profile/blocked" /><Row icon={<Shield className={icon} />} label={t("Data and permissions")} href="/settings/data" /></Group>
  </>;
}
export function BlockedAccounts() {
  const { loadBlocked, setBlocked, showToast, blocked, ready } = useApp(), [list, setList] = useState<Person[] | null>(null), [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); loadBlocked().then(setList).catch(() => setFailed(true)); }, [loadBlocked]);
  useEffect(() => { if (ready) load(); }, [ready, load, blocked.length]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} />;
  if (!list) return <Wait />;
  if (!list.length) return <Empty title={t("No one blocked")} text={t("People you block can't message you or book you.")} />;
  return <Group className="!pt-1">{list.map((p) => <div key={p.id} className="flex items-center gap-3 px-4 py-3"><Avatar person={p} size={44} />
    <div className="min-w-0 flex-1"><p className="truncate text-body">{p.name}</p>{p.username && <p className="text-footnote text-muted">@{p.username}</p>}</div>
    <Button variant="tinted" small onClick={async () => { if (await setBlocked(p.id, false)) showToast(t("Unblocked")); }}>{t("Unblock")}</Button></div>)}</Group>;
}
function Data() {
  const { showToast } = useApp(), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const url = URL.createObjectURL(new Blob([JSON.stringify(await myData(), null, 2)], { type: "application/json" })); Object.assign(document.createElement("a"), { href: url, download: "haircutte-my-data.json" }).click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
    catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    <Group className="!pt-1" footer={t("One file with your profile, appointments, messages, reviews and saved barbers.")}><Row icon={<FileText className={icon} />} label={busy ? t("One moment…") : t("Download my data")} onClick={() => { if (!busy) void save(); }} chevron /></Group>
    <Group footer={t("Camera, photos, location and notifications are asked for only when you use them.")}><Row icon={<Shield className={icon} />} label={t("Privacy policy")} href="/legal/privacy" /></Group>
    <Group><Row destructive icon={<Trash className={icon} />} label={t("Delete account")} onClick={() => setAsk(true)} /></Group>
    <DeleteAccountSheet open={ask} onClose={() => setAsk(false)} />
  </>;
}

/* ───────── Payments ───────── */
function Payments() {
  return <Group className="!pt-1">
    <Row icon={<Card className={icon} />} label={t("Payment methods")} href="/settings/methods" />
    <Row icon={<Renew className={icon} />} label={t("Subscriptions")} href="/settings/subscriptions" />
    <Row icon={<Gift className={icon} />} label={t("Gift cards")} href="/settings/gifts" />
    <Row icon={<Bank className={icon} />} label={t("Transaction history")} href="/settings/transactions" />
    <Row icon={<ReceiptIcon_ className={icon} />} label={t("Receipts")} href="/settings/receipts" />
  </Group>;
}
function Methods() {
  const { showToast } = useApp(), [list, setList] = useState<SavedCard[] | null>(null), [failed, setFailed] = useState(false), [form, setForm] = useState<CheckoutSession | null>(null), [busy, setBusy] = useState(false);
  const load = useCallback(() => { setFailed(false); cards("list").then((r) => setList(r.cards)).catch(() => setFailed(true)); }, []);
  useEffect(load, [load]);
  const run = async (f: () => Promise<{ cards: SavedCard[] }>, said: string) => { setBusy(true); try { setList((await f()).cards); showToast(said); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } };
  const add = async () => { setBusy(true); try { setForm(await cards<CheckoutSession>("add")); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } };
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} />;
  if (!list) return <Wait />;
  return <>
    <Group className="!pt-1" footer={t("For deposits and gift cards. Stripe keeps the card, we never see the number. You can also use Apple Pay or Google Pay when you pay.")}>
      {list.map((c) => <Row key={c.id} icon={<Card className={icon} />} label={cardName(c)} sub={[cardOver(c) ? t("Expired") : t("Ends {when}", { when: cardEnds(c) }), c.first && list.length > 1 ? t("Used first") : null].filter(Boolean).join(" · ")} right={<PopMenu label={t("More about {card}", { card: cardName(c) })} className="pressable -mr-2 grid h-11 w-11 place-items-center rounded-full" items={[
        ...(c.first ? [] : [{ label: t("Use first"), icon: Star, onClick: () => void run(() => cards("first", c.id), t("Saved")) }]), { label: t("Remove card"), icon: Trash, danger: true, onClick: () => void run(() => cards("remove", c.id), t("Card removed")) }]}><Dots className="h-6 w-6" /></PopMenu>} />)}
      <Row icon={<Plus className={icon} />} label={busy && !form ? t("One moment…") : t("Add a card")} onClick={() => { if (!busy) void add(); }} chevron />
    </Group>
    <Group footer={t("You pay your barber in person, in the ways shown on their page.")}><Row label={t("The rest of the price")} detail={t("In person")} /></Group>
    <Sheet open={form !== null} onClose={() => { setForm(null); load(); }} title={t("Add a card")}>{form && <div className="px-3 pb-6"><CheckoutForm session={form} onComplete={() => { setTimeout(() => setForm(null), 600); void run(() => cards("added"), t("Card saved")); }} /></div>}</Sheet>
  </>;
}
const PAID = ["paid", "kept", "refund_due", "refunded"];
/** Money that went through the card form: deposits, and gift cards bought or sold. */
interface Paid { id: string; at: string; who: string; what: string; cents: number; a?: Appointment; sold?: boolean }
const aboutDeposit = (a: Appointment) => a.deposit === "refunded" ? t("Refunded") : a.deposit === "refund_due" ? t("Refund on its way") : a.deposit === "kept" ? t("Kept, late cancel or missed visit") : a.side === "client" ? t("Deposit paid") : t("Deposit received");
async function moneyList(all: boolean): Promise<Paid[]> {
  const [visits, bought, sold] = await Promise.all([myAppointments(), all ? [] : myGifts(), all ? null : soldGifts()]);
  return [
    ...visits.filter((a) => (all ? a.status === "completed" : false) || PAID.includes(a.deposit)).map((a) => ({ id: a.id, at: all ? a.startsAt : a.paidAt ?? a.startsAt, who: a.peer.name, what: all ? serviceNames(a) : aboutDeposit(a), cents: all ? a.priceCents : a.depositCents, a })),
    ...bought.filter((g) => g.side === "buyer" || g.toEmail).map((g) => ({ id: g.id, at: g.paidAt, who: g.barberName, what: g.status === "active" ? t("Gift card bought") : t("Gift card refunded"), cents: g.amountCents })),
    ...(sold?.list ?? []).map((g) => ({ id: g.id, at: g.paidAt, who: g.buyerName, what: g.status === "active" ? t("Gift card sold") : t("Gift card refunded"), cents: g.amountCents, sold: true })),
  ].sort((x, y) => +new Date(y.at) - +new Date(x.at));
}
function Money({ all }: { all: boolean }) {
  const [list, setList] = useState<Paid[] | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState<Appointment | null>(null);
  const load = useCallback(() => { setFailed(false); moneyList(all).then(setList).catch(() => setFailed(true)); }, [all]);
  useEffect(load, [load]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} />;
  if (!list) return <Wait />;
  if (!list.length) return all ? <Empty title={t("No receipts yet")} text={t("You get one for each appointment that's done.")} /> : <Empty title={t("No transactions yet")} text={t("Deposits and gift cards you pay for or sell show up here.")} />;
  return <>
    <Group className="!pt-1">{list.map((x) => <Row key={x.id} label={x.who} sub={<>{shortDate(x.at)} · {x.what}</>} detail={<span className="tabular-nums">{dollars(x.cents)}</span>} onClick={x.a ? () => setOpen(x.a!) : undefined} href={x.a ? undefined : x.sold ? "/dashboard/gifts" : "/settings/gifts"} chevron />)}</Group>
    <Sheet open={open !== null} onClose={() => setOpen(null)} title={t("Receipt")} detent="auto">{open && <Receipt a={open} />}</Sheet>
  </>;
}

/* ───────── Integrations ───────── */
function Integrations() {
  const wallet = useWallet();
  return <Group className="!pt-1" footer={t("Siri and Shortcuts are in the iPhone app.")}>
    <Row icon={<Calendar className={icon} />} label={t("Apple Calendar")} sub={t("Google Calendar and Outlook too")} href="/settings/calendar" />
    {wallet && <Row icon={<Wallet className={icon} />} label="Apple Wallet" href="/settings/wallet" />}
  </Group>;
}
function CalendarSync() {
  const { showToast } = useApp(), [url, setUrl] = useState<string | null>(null), [failed, setFailed] = useState(false), [ask, setAsk] = useState(false);
  const load = useCallback((again = false) => { setFailed(false); return calendarAddress(again).then(setUrl).catch(() => setFailed(true)); }, []);
  useEffect(() => { void load(); }, [load]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={() => void load()} />;
  if (!url) return <Wait />;
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(url.replace(/^https?:/, "webcal:"))}`;
  return <>
    <Group className="!pt-1" footer={t("Your confirmed appointments show up there and follow every change. Calendars check for news every few hours.")}>
      <a href={url.replace(/^https?:/, "webcal:")} className="block"><Row icon={<CalendarPlus className={icon} />} label={t("Add to Apple Calendar")} chevron /></a>
      <a href={google} target="_blank" rel="noopener noreferrer" className="block"><Row icon={<CalendarPlus className={icon} />} label={t("Add to Google Calendar")} chevron /></a>
      <Row icon={<Copy className={icon} />} label={t("Copy the calendar's address")} sub={t("For Outlook and others")} onClick={() => void navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(t("Something went wrong. Try again.")))} />
    </Group>
    <Group footer={t("Anyone with this address can see your appointments. Get a new one if you shared it by mistake.")}><Row icon={<LinkIcon className={icon} />} label={t("Get a new address")} onClick={() => setAsk(true)} /></Group>
    <Sheet open={ask} onClose={() => setAsk(false)} title={t("Get a new address")} detent="auto"><div className="px-4"><p className="text-body">{t("Calendars that use the old one stop updating.")}</p><Button className="mt-4 w-full" onClick={() => { setAsk(false); void load(true).then(() => showToast(t("Done"))); }}>{t("Get a new address")}</Button></div></Sheet>
  </>;
}
function WalletPage() {
  const wallet = useWallet(), { showToast } = useApp(), [list, setList] = useState<Appointment[] | null>(null);
  useEffect(() => { void myAppointments().then((l) => setList(l.filter((a) => a.side === "client" && a.status === "confirmed" && isUpcoming(a)))).catch(() => setList([])); }, []);
  if (!list) return <Wait />;
  if (!wallet || !list.length) return <Empty title={t("Nothing to add yet")} text={t("Once an appointment is confirmed, you can add it to Wallet here or from the appointment.")} />;
  return <Group className="!pt-1">{list.map((a) => <Row key={a.id} label={a.peer.name} sub={whenText(a.startsAt, a.timezone)} detail={t("Add")} onClick={() => void openPass(a.id).catch((e) => showToast((e as Error).message))} />)}</Group>;
}

/* ───────── For barbers ───────── */
/** Loads the barber's page once, then shows the part that was asked for. */
const forBarber = (Part: (p: { e: Editor }) => React.ReactNode) => function ForBarber() {
  const { b, failed, load, editor } = useMyBarber();
  if (failed) return <LoadError text={t("We couldn't load your Dashboard. Check your connection and try again.")} onRetry={() => void load()} />;
  if (b === undefined) return <Wait />;
  if (!b || !editor) return <Empty title={t("This is for barbers")} text={t("Start your barber application first.")} />;
  return <Part e={editor} />;
};
const Business = ({ e: { b } }: { e: Editor }) => <Group className="!pt-1">
  <Row icon={<UserCircle className={icon} />} label={t("Professional profile")} sub={t("Photo, name, biography, specialties, links")} href="/settings/page" />
  <Row icon={<MapPin className={icon} />} label={t("Where you work")} href="/settings/place" />
  <Row icon={<Scissors className={icon} />} label={t("Services and prices")} sub={count(b.services.filter((s) => s.active).length, "{n} service", "{n} services")} href="/settings/services" />
  <Row icon={<Calendar className={icon} />} label={t("Availability")} sub={count(Object.keys(b.hours).length, "Open {n} day a week", "Open {n} days a week")} href="/settings/hours" />
  <Row icon={<Pause className={icon} />} label={t("Time off")} href="/settings/off" />
  <Row icon={<Camera className={icon} />} label={t("Portfolio")} sub={count(b.photos.length, "{n} photo", "{n} photos")} href="/settings/photos" />
  <Row icon={<IdCard className={icon} />} label={t("Personal information")} sub={t("Only we see this")} href="/settings/me" />
</Group>;
function Listing({ e: { b, run, busy } }: { e: Editor }) {
  const { me } = useApp(), live = b.status === "live", open = b.taking !== false;
  if (!isBarber(me)) return <Empty title={t("Your page isn't live yet")} text={t("Publish it first. Then you can pause or hide it here.")} />;
  return <>
    <Group className="!pt-1" footer={live ? t("Anyone can find your page in Barbers and in search engines.") : t("Only you can see your page.")}><Row icon={<Eye className={icon} />} label={t("Profile visibility")} detail={live ? t("Public") : t("Hidden")} href={profileHref(me)} /></Group>
    {live && <Group footer={t("When it's off, your page stays up and says you're not taking bookings. Appointments you already have stay.")}><Row icon={<Pause className={icon} />} label={t("Take new bookings")} right={<Switch label={t("Take new bookings")} checked={open} disabled={busy} onChange={(on) => void run(() => takeBookings(on), on ? t("Clients can book you again") : t("Bookings are paused"))} />} /></Group>}
    <Group footer={live ? t("Unpublishing hides your page. Appointments you already have stay, and your plan keeps running.") : undefined}><Row icon={<Sliders className={icon} />} label={live ? t("Unpublish profile") : t("Publish profile")} onClick={() => { if (!busy) void run(() => pauseBarber(live), live ? t("Your page is hidden") : t("Your page is live")); }} /></Group>
  </>;
}
function Tools() {
  const { me, showToast } = useApp(), [qr, setQr] = useState(false), url = `${SITE}/@${me.username ?? me.id}`;
  return <>
    <Group className="!pt-1">
      <Row icon={<FileText className={icon} />} label={t("Professional website")} sub={t("Made from your page, with your own link.")} href="/dashboard/website" />
      <Row icon={<IdCard className={icon} />} label={t("Digital business card")} href="/dashboard/studio/contact" />
      <Row icon={<LinkIcon className={icon} />} label={t("Booking link")} sub={<span className="break-all">{url.replace(/^https:\/\/(www\.)?/, "")}</span>} right={<Copy className="h-5 w-5 text-muted" />} onClick={() => void navigator.clipboard.writeText(url).then(() => showToast(t("Link copied"))).catch(() => showToast(url))} />
      <Row icon={<Qr className={icon} />} label={t("Booking QR code")} onClick={() => setQr(true)} chevron />
      <Row icon={<Calendar className={icon} />} label={t("Calendar synchronization")} href="/settings/calendar" />
      <Row icon={<Percent className={icon} />} label={t("Offers")} sub={t("Money off for slow days or new clients.")} href="/dashboard/offers" />
      <Row icon={<Renew className={icon} />} label={t("Client subscriptions")} sub={t("One price a month for your regulars.")} href="/dashboard/subscriptions" />
      <Row icon={<Gift className={icon} />} label={t("Gift cards")} sub={t("Sell them on your page, use them at the shop.")} href="/dashboard/gifts" />
      <Row icon={<Scissors className={icon} />} label={t("Studio")} sub={t("Cards, menus, flyers, posts and signs.")} href="/dashboard/studio" />
    </Group>
    <ShareSheet open={qr} onClose={() => setQr(false)} name={me.name} url={url} />
  </>;
}

/* ───────── Support, legal, about ───────── */
const Support = () => <Group className="!pt-1">
  <Row icon={<Question className={icon} />} label={t("Help Center")} href="/help" />
  <Row icon={<Envelope className={icon} />} label={t("Contact support")} sub={SUPPORT_EMAIL} href="/legal/contact" />
  <Row icon={<Bug className={icon} />} label={t("Report a problem")} href="/settings/problem" />
  <Row icon={<Bulb className={icon} />} label={t("Request a feature")} href="/settings/idea" />
</Group>;
function Feedback({ kind }: { kind: "problem" | "idea" }) {
  const { showToast } = useApp(), router = useRouter(), [text, setText] = useState(""), [busy, setBusy] = useState(false), idea = kind === "idea";
  return <form className="px-4 pt-1" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await sendFeedback(kind, text); showToast(t("Sent. Thank you.")); router.replace("/settings/support"); } catch (x) { showToast(t((x as Error).message)); } finally { setBusy(false); } }}>
    <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{idea ? t("What would make this better for you?") : t("What went wrong, and where?")}</span><textarea value={text} rows={7} onChange={(e) => setText(e.target.value.slice(0, 2000))} className="field-area" /></label>
    <p className="px-4 pt-2 text-footnote text-muted">{idea ? t("We read every one.") : t("We read every one. If it's about a person or an appointment, report it from their page or the appointment instead.")}</p>
    <Button type="submit" className="mt-4 w-full" disabled={busy || text.trim().length < 5}>{busy ? t("Sending…") : t("Send")}</Button>
  </form>;
}
const Legal = () => <Group className="!pt-1" footer={t("These are in English, so there is one version that counts. Questions? Write to us in any language.")}>
  <Row icon={<FileText className={icon} />} label={t("Terms of service")} href="/legal/terms" />
  <Row icon={<Shield className={icon} />} label={t("Privacy policy")} href="/legal/privacy" />
  <Row icon={<Users className={icon} />} label={t("Community guidelines")} href="/legal/guidelines" />
  <Row icon={<FileText className={icon} />} label={t("Cookie policy")} href="/legal/cookies" />
</Group>;
function About() {
  const [store, setStore] = useState<string | null>(null);
  useEffect(() => { void appStoreLink().then(setStore).catch(() => {}); }, []);
  return <><p className="px-8 pt-1 text-body text-muted">{t("Find and book a barber you'll come back to.")}</p>
    <Group><Row label={t("About us")} href="/legal/about" /><Row label={t("Trust and safety")} href="/legal/safety" />{store && <a href={store} target="_blank" rel="noopener noreferrer" className="block"><Row label={t("Get the iPhone app")} chevron /></a>}</Group>
    <p className="px-8 pt-3 text-footnote text-muted">© {new Date().getFullYear()} {NAME}</p></>;
}

/** Every settings page by its address, /settings/…, with its name for screen readers. */
export const SETTINGS: Record<string, { title: string; Page: React.ComponentType }> = {
  account: { title: "Account", Page: Account }, personal: { title: "Personal information", Page: function Personal() { const r = useRouter(); return <ProfileForm onSaved={() => r.replace("/settings/account")} />; } },
  email: { title: "Email address", Page: ChangeEmail }, phone: { title: "Phone number", Page: PhoneNumber }, connected: { title: "Connected accounts", Page: Connected },
  preferences: { title: "Preferences", Page: Preferences }, notifications: { title: "Notifications", Page: NotificationSettings },
  privacy: { title: "Privacy", Page: Privacy }, blocked: { title: "Blocked accounts", Page: BlockedAccounts }, data: { title: "Data and permissions", Page: Data },
  payments: { title: "Payments", Page: Payments }, methods: { title: "Payment methods", Page: Methods }, gifts: { title: "Gift cards", Page: MyGiftCards }, subscriptions: { title: "Subscriptions", Page: MySubscriptions }, transactions: { title: "Transaction history", Page: () => <Money all={false} /> }, receipts: { title: "Receipts", Page: () => <Money all /> },
  integrations: { title: "Integrations", Page: Integrations }, calendar: { title: "Calendar synchronization", Page: CalendarSync }, wallet: { title: "Apple Wallet", Page: WalletPage },
  business: { title: "Business", Page: forBarber(Business) }, page: { title: "Professional profile", Page: forBarber(ProfileEditor) }, place: { title: "Where you work", Page: forBarber(PlaceEditor) }, services: { title: "Services and prices", Page: forBarber(ServicesEditor) },
  hours: { title: "Availability", Page: forBarber(AvailabilityEditor) }, off: { title: "Time off", Page: forBarber(TimeOffEditor) }, photos: { title: "Portfolio", Page: forBarber(PhotosEditor) }, me: { title: "Personal information", Page: forBarber(PersonalEditor) },
  booking: { title: "Booking preferences", Page: forBarber(({ e }) => <BookingEditor e={e} part="booking" />) }, policies: { title: "Appointment policies", Page: forBarber(({ e }) => <BookingEditor e={e} part="policies" />) },
  listing: { title: "Listing", Page: forBarber(Listing) }, tools: { title: "Professional tools", Page: forBarber(Tools) },
  support: { title: "Support", Page: Support }, problem: { title: "Report a problem", Page: () => <Feedback kind="problem" /> }, idea: { title: "Request a feature", Page: () => <Feedback kind="idea" /> },
  legal: { title: "Legal", Page: Legal }, about: { title: "About", Page: About },
};

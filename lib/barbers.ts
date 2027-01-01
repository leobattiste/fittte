import { looksFor, plain, readSearch } from "./assist";
import { count, addDays, dateIn, fullDay, LANGS, moment, shortDay, shortTime, t, translate, weekday, type Day } from "./i18n";
import type { Plan } from "./plans";
import type { Deal } from "./offers";
import type { ClientPlan, ClientSub } from "./subs";
import { errText, getSupabase } from "./supabase";

/*
 * Barbers, their services and appointments, for the site and the iPhone app (expo/lib/barbers.ts is the same file).
 * The database decides everything that matters: prices, open times, who can do what, and that nobody gets a taken slot.
 */

/** Popular presets in the order shown by the service editor. */
export const POPULAR_SERVICES = [
  ["Beard shaping", "beard"],
  ["Line up", "lineups"],
  ["Head shave", "haircuts"],
  ["Men's haircut", "haircuts"],
  ["Eyebrow shaping", "treatments"],
  ["Edge up", "lineups"],
  ["Design", "lineups"],
  ["Skin fade", "haircuts"],
  ["Beard trim", "beard"],
  ["Buzz cut", "haircuts"],
  ["Beard shave", "beard"],
  ["Head shave & beard trim", "packages"],
  ["Full service", "packages"],
  ["Hot towel shave", "beard"],
  ["Straight razor shave", "beard"],
  ["Beard maintenance", "beard"],
  ["Beard grooming", "beard"],
  ["Hair wash", "treatments"],
  ["Shape up", "lineups"],
  ["Shaved head", "haircuts"],
  ["Facial", "treatments"],
] as const;
const popularIn = (category: string) => POPULAR_SERVICES.filter(([, k]) => k === category).map(([name]) => name);

/** What a service can be, with the usual ones under each. A barber can also type a name of their own. */
export const CATEGORIES = [
  ["haircuts", "Haircuts", ["Haircut", "Kid's haircut", "Adult haircut", "Kids haircut", "Senior haircut", "Hair transformation", ...popularIn("haircuts")]],
  ["beard", "Beard & shaving", ["Beard", "Beard trim and shaping", "Beard coloring", "Mustache trim", "Razor shave", ...popularIn("beard")]],
  ["lineups", "Line-ups & designs", ["Hairline line-up", "Beard line-up", "Hairline and beard line-up", "Hair designs", "Neckline clean-up", ...popularIn("lineups")]],
  ["color", "Coloring & enhancements", ["Hair coloring", "Bleaching", "Hair enhancements", "Gray coverage"]],
  ["braids", "Braids, twists & locs", ["Braiding", "Twists", "Loc installation", "Loc maintenance", "Loc styling"]],
  ["treatments", "Hair & facial treatments", ["Hair wash and conditioning", "Scalp treatment", "Facial treatment", "Eyebrow grooming", "Hot towel treatment", ...popularIn("treatments")]],
  ["packages", "Packages", ["Haircut & beard", "Haircut and beard", "Haircut and enhancements", "Haircut and design", "Full grooming package", "Family haircut package", ...popularIn("packages")]],
  ["other", "Other", ["Consultation", "Hair replacement", "Special occasion grooming", "Custom service"]],
] as const;
export type Category = (typeof CATEGORIES)[number][0];
export const categoryName = (c: string) => t(CATEGORIES.find(([k]) => k === c)?.[1] ?? "Other");
export const servicesIn = (c: string): readonly string[] => CATEGORIES.find(([k]) => k === c)?.[2] ?? [];
export const regularServicesIn = (c: Category) => servicesIn(c).filter((name) => !POPULAR_SERVICES.some(([n]) => n === name));
/** One of our own names in any language, as its English name; a barber's own name as they typed it. */
const known = new Map(CATEGORIES.flatMap(([, , names]) => names.flatMap((n) => LANGS.map(([l]) => [translate(l, n).toLowerCase(), n] as const))));
export const offerOf = (name: string): string => known.get(name.trim().toLowerCase()) ?? name;
/** A service's name in the reader's language when it's one of ours. */
export const offerName = (name: string) => t(offerOf(name));
/** Services under their categories, in the order of the list above. */
export const byCategory = <T extends { category: Category }>(list: T[]): [Category, T[]][] => CATEGORIES.map(([k]) => [k, list.filter((s) => s.category === k)] as [Category, T[]]).filter(([, l]) => l.length);
export const LANGUAGES = ["English", "Spanish", "French"] as const;
/** What a new barber usually offers; one tap adds it, prices can be changed. */
export const STARTERS: { name: string; category: Category; priceCents: number; minutes: number }[] = [
  { name: "Haircut", category: "haircuts", priceCents: 3500, minutes: 45 },
  { name: "Beard", category: "beard", priceCents: 1500, minutes: 20 },
  { name: "Haircut & beard", category: "packages", priceCents: 4500, minutes: 60 },
  { name: "Kid's haircut", category: "haircuts", priceCents: 2500, minutes: 30 },
];
/** What a barber is known for, up to six. */
export const SPECIALTIES = [["fades", "Fades"], ["tapers", "Tapers"], ["lineups", "Lineups"], ["scissor", "Scissor cuts"], ["beard", "Beard shaping"], ["razor", "Razor shaves"], ["afro", "Afro shaping"], ["waves", "360 waves"], ["locs", "Locs"], ["designs", "Designs"], ["kids", "Kids' haircuts"], ["color", "Hair coloring"]] as const;
export const specialtyName = (k: string) => t(SPECIALTIES.find(([x]) => x === k)?.[1] ?? k);
/** shop: the address is public. studio: only people with a confirmed appointment see it. mobile: the barber goes to the client. */
export const PLACES = [["shop", "Barbershop"], ["studio", "Private studio"], ["mobile", "Mobile"]] as const;
export type PlaceType = (typeof PLACES)[number][0];
export const placeName = (p: PlaceType | null) => t(PLACES.find(([k]) => k === p)?.[1] ?? "Barbershop");
/** How the rest is paid, in person. */
export const PAY_METHODS = [["cash", "Cash"], ["card", "Card"], ["applepay", "Apple Pay"], ["cashapp", "Cash App"], ["zelle", "Zelle"], ["venmo", "Venmo"]] as const;
export const payNames = (l: string[]) => PAY_METHODS.filter(([k]) => l.includes(k)).map(([, n]) => t(n)).join(", ");

export interface Service { id: string; name: string; description: string; category: Category; priceCents: number; minutes: number; depositCents: number; photoUrl?: string | null; active?: boolean }
export interface Photo { id: string; url: string; caption: string; featured?: boolean }
export interface DayHours { from: string; to: string; breaks: { from: string; to: string }[] }
export type Hours = Partial<Record<Day, DayHours>>;
export type BarberStatus = "draft" | "live" | "paused" | "removed";
export interface Barber {
  id: string; name: string; username: string | null; avatarUrl: string | null; coverUrl: string | null; /** The first photos, featured ones first. */ gallery?: string[]; status: BarberStatus;
  /** The address is empty and the spot is rounded unless it's a barbershop. */
  place: PlaceType | null; travelMiles: number | null; specialties: string[]; shopName: string | null; address: string | null; city: string | null; state: string | null; lat: number | null; lng: number | null; timezone: string;
  years: number | null; languages: string[]; instant: boolean; cancelHours: number; fromCents: number | null; categories: Category[];
  rating: number | null; reviews: number; miles: number | null; next: string | null; saved: boolean;
  hours?: Hours; /** When time off that covers this moment ends; "infinity" when it doesn't. */ awayUntil?: string | null;
  /** The names of their services. */ offers?: string[]; /** False while they paused bookings; the page stays. */ taking?: boolean; /** An example page: an admin can try booking it, and nothing is ever charged. */ demo?: boolean;
}
export interface Review { id: string; rating: number; body: string; photoUrl: string | null; author: string; createdAt: string }
/** Featured photos first, the same order as the card on the Barbers list. */
export const photosOf = (b: { photos: Photo[] }) => [...b.photos.filter((p) => p.featured), ...b.photos.filter((p) => !p.featured)];
/** What the Reviews tab can show: everything, one number of stars, or only reviews with a photo. */
export type ReviewFilter = "all" | "5" | "4" | "3" | "2" | "1" | "photo";
export const filterReviews = (list: Review[], f: ReviewFilter) => list.filter((r) => f === "all" || (f === "photo" ? Boolean(r.photoUrl) : r.rating === Number(f)));
/** Only what would find something, each with how many. */
export const reviewFilters = (list: Review[]): [ReviewFilter, string][] => (["all", "5", "4", "3", "2", "1", "photo"] as const).map((f) => [f, filterReviews(list, f).length] as const).filter(([f, n]) => f === "all" || n > 0)
  .map(([f, n]) => [f, `${f === "all" ? t("All reviews") : f === "photo" ? t("With photos") : count(Number(f), "{n} star", "{n} stars")} (${n})`]);
export interface BarberLinks { instagram?: string; tiktok?: string; facebook?: string; website?: string }
export interface BarberDetail extends Barber { bio: string; links: BarberLinks; directions: string; payMethods: string[]; moveHours: number; lateMin: number; noShow: "keep" | "refund"; hours: Hours; joined: string; services: Service[]; photos: Photo[]; reviewList: Review[]; /** Offers running now or soon. */ deals?: Deal[]; /** They haven't booked here yet. */ firstVisit?: boolean; /** Sells gift cards. */ gifts?: boolean; /** Subscriptions they sell. */ plans?: ClientPlan[]; /** The one this person has with them. */ sub?: ClientSub | null }

export type AppointmentStatus = "requested" | "held" | "confirmed" | "completed" | "no_show" | "cancelled" | "declined";
export type Deposit = "none" | "due" | "paid" | "refund_due" | "refunded" | "kept";
export interface Appointment {
  id: string; side: "barber" | "client"; barberId: string | null; clientId: string | null; walkIn: boolean; startsAt: string; endsAt: string; timezone: string;
  services: { id: string; name: string; priceCents: number; minutes: number }[]; /** After the offer. */ priceCents: number; depositCents: number; deposit: Deposit; paidAt: string | null;
  /** The offer that made it cheaper. */ offer?: string | null; offCents?: number; /** Taken from a gift card, and how much of that wasn't given back. */ giftCents?: number; giftLeft?: number; /** What the barber keeps of the gift card if a deposit would be kept. */ giftStake?: number;
  /** The subscription it was booked with, what that covers (already off the price), and whether the visit is still used. */ subName?: string | null; subCents?: number; subUsed?: boolean;
  status: AppointmentStatus; holdUntil: string | null; place: PlaceType; /** False while the exact place is still hidden: then `shop` is only the area. */ exact: boolean; shop: string; directions: string; miles: number | null;
  note: string; photoUrl: string | null; cancelHours: number; moveHours: number; lateMin: number; noShow: "keep" | "refund"; cancelReason: string | null; cancelledByMe: boolean | null;
  createdAt: string; reviewed: boolean; visits: number | null; /** The client's number, for the barber, once it's confirmed. */ phone?: string | null; refund?: boolean; demo?: boolean;
  peer: { id: string; name: string; username: string | null; avatarUrl: string | null };
}
export interface TimeOff { id: string; startsAt: string; endsAt: string; note: string }
export interface MyBarber {
  userId: string; status: BarberStatus; place: PlaceType | null; travelMiles: number | null; directions: string; specialties: string[]; shopName: string | null; address: string | null; city: string | null; state: string | null; lat: number | null; lng: number | null; timezone: string;
  years: number | null; hours: Hours; sameDay: boolean; instant: boolean; payMethods: string[]; deposit: "none" | "ten" | "full"; moveHours: number; lateMin: number; noShow: "keep" | "refund"; noticeMin: number; advanceDays: number; bufferMin: number; cancelHours: number;
  fullName: string | null; birthdate: string | null; phone: string | null; homeCity: string | null; homeState: string | null;
  /** They pressed Publish; the page goes live once a plan is started. */
  ready: boolean; /** False while bookings are paused; the page stays up. */ taking: boolean; plan: Plan; missing: string[]; payouts: boolean;
  services: (Service & { active: boolean })[]; photos: Photo[]; timeOff: TimeOff[];
}
export interface AdminBarber {
  id: string; name: string; username: string | null; avatarUrl: string | null; email: string; status: BarberStatus; fullName: string | null; birthdate: string | null; phone: string | null; place: PlaceType | null; travelMiles: number | null; shop: string;
  /** When they confirmed they hold the license their state requires. */ licenseAt: string | null; liveAt: string | null; plan: Plan; missing: number; payouts: boolean; photos: string[];
}
export interface AdminAppointment { id: string; barber: string; client: string; startsAt: string; status: AppointmentStatus; priceCents: number; depositCents: number; deposit: Deposit; paidAt: string | null; paymentIntent: string | null; live: boolean | null; services: string }

/** Database rows come as snake_case; the code reads camelCase. */
export function camel(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(camel);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()), camel(x)]));
  return v;
}
export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase()!.rpc(name, args);
  if (error) throw new Error(/fetch|network/i.test(error.message) ? t("Check your connection and try again.") : t(errText(error)));
  return camel(data) as T;
}

/** Like `call`, for an answer whose own words must stay as they were typed (`kit`). */
async function callRaw(name: string, args: Record<string, unknown> = {}): Promise<MySite | null> {
  const { data, error } = await getSupabase()!.rpc(name, args);
  if (error) throw new Error(/fetch|network/i.test(error.message) ? t("Check your connection and try again.") : t(errText(error)));
  return data ? { ...(camel({ ...data, kit: undefined }) as BarberSite), kit: ((data as { kit?: Kit }).kit ?? {}) } : null;
}

/* ───────── Reading ───────── */
export const browseBarbers = (near?: { lat: number; lng: number } | null) => call<Barber[]>("browse_barbers", { p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
export const getBarber = (who: string) => call<BarberDetail | null>("barber_detail", { p_who: who });
export const savedBarbers = () => call<Barber[]>("saved_barber_list");
export const openTimes = (barber: string, minutes: number, from: string, days = 7, moving?: string) =>
  call<string[]>("open_times", { p_barber: barber, p_minutes: minutes, p_from: from, p_days: days, p_except: moving ?? null });
export const myAppointments = () => call<Appointment[]>("my_appointments");
export const myBarber = () => call<MyBarber | null>("my_barber");

/* ───────── Booking ───────── */
/** `where` is the client's own address, only for barbers who travel. */
export interface Where { address: string; city: string | null; lat: number; lng: number }
export const bookBarber = (barber: string, services: string[], starts: string, note: string, photo: string | null, where?: Where | null) =>
  call<Appointment>("book_barber", { p_barber: barber, p_services: services, p_starts: starts, p_note: note, p_photo: photo, ...(where ? { p_address: where.address, p_city: where.city, p_lat: where.lat, p_lng: where.lng } : {}) });
export const moveAppointment = (id: string, starts: string) => call<Appointment>("move_appointment", { p_id: id, p_starts: starts });
export const respond = (id: string, action: "accept" | "decline" | "cancel" | "complete" | "no_show", reason = "") => call<Appointment>("respond_appointment", { p_id: id, p_action: action, p_reason: reason });
export const reviewBarber = (id: string, rating: number, body: string, photo: string | null) => call<void>("review_barber", { p_id: id, p_rating: rating, p_body: body, p_photo: photo });
export const saveMark = (barber: string, on: boolean) => call<void>("save_barber_mark", { p_barber: barber, p_on: on });
export const addWalkIn = (name: string, services: string[], starts: string) => call<Appointment>("add_walk_in", { p_name: name, p_services: services, p_starts: starts });

/* ───────── The barber's page ───────── */
const snake = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v]));
export type BarberPatch = Partial<Pick<MyBarber, "fullName" | "birthdate" | "phone" | "homeCity" | "homeState" | "place" | "directions" | "specialties" | "shopName" | "address" | "city" | "state" | "lat" | "lng" | "timezone" | "hours" | "sameDay" | "instant" | "payMethods" | "deposit" | "moveHours" | "lateMin" | "noShow" | "noticeMin" | "advanceDays" | "bufferMin" | "cancelHours">> & { years?: number | "" | null; travelMiles?: number | "" | null };
export const saveBarber = (p: BarberPatch) => call<MyBarber>("save_barber", { p: snake(p) });
/** Without a deposit, a new service follows the barber's own deposit rule. */
export const saveService = (s: Omit<Service, "id" | "depositCents"> & { id?: string; depositCents?: number }) => call<string>("save_barber_service", { p: snake(s) });
export const removeService = (id: string) => call<void>("remove_barber_service", { p_id: id });
export const addPhoto = (url: string, caption = "") => call<string>("add_barber_photo", { p_url: url, p_caption: caption });
export const savePhoto = (id: string, p: { caption?: string; featured?: boolean }) => call<void>("save_barber_photo", { p_id: id, p_caption: p.caption ?? null, p_featured: p.featured ?? null });
export const orderPhotos = (ids: string[]) => call<void>("order_barber_photos", { p_ids: ids });
export const removePhoto = (id: string) => call<void>("remove_barber_photo", { p_id: id });
export const addTimeOff = (from: string, to: string, note: string) => call<string>("add_time_off", { p_from: from, p_to: to, p_note: note });
export const removeTimeOff = (id: string) => call<void>("remove_time_off", { p_id: id });
/** Records both confirmations. Live now with a plan; otherwise picking one is next. */
export const publishBarber = (terms: boolean, license: boolean) => call<{ live: boolean; missing: string[] }>("publish_barber", { p_terms: terms, p_license: license });
/** Pausing bookings keeps the page up; `pauseBarber` takes it out of sight. */
export const takeBookings = (on: boolean) => call<void>("take_bookings", { p_on: on });
export const pauseBarber = (paused: boolean) => call<void>("pause_barber", { p_paused: paused });

/* ───────── Their own website, and Studio ───────── */
export const ACCENTS = { ink: null, red: "#C62F36", blue: "#1F6FD0", green: "#1A7A42", gold: "#9A6B12", orange: "#C2500C", purple: "#7440C4", pink: "#C22F78" } as const;
export type Accent = keyof typeof ACCENTS;
export const ACCENT_NAMES: Record<Accent, string> = { ink: "Black", red: "Red", blue: "Blue", green: "Green", gold: "Gold", orange: "Orange", purple: "Purple", pink: "Pink" };
export const SITE_SECTIONS = [["about", "About"], ["services", "Services"], ["photos", "Photos"], ["reviews", "Reviews"], ["visit", "Hours and location"]] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number][0];
export const SITE_LAYOUTS = [["photo", "Big photo"], ["classic", "Classic"], ["simple", "Simple"]] as const;
export interface BarberSite { on: boolean; headline: string; layout: (typeof SITE_LAYOUTS)[number][0]; dark: boolean; accent: Accent; sections: SiteSection[]; phone: string; showPhone: boolean; /** Their own address, once it works. */ domain?: string | null }
/** What a barber typed in Studio, kept so the next design starts from it. */
export type Kit = Partial<Record<string, string>>;
export type MySite = BarberSite & { kit: Kit };
export const mySite = () => callRaw("my_site");
export const saveSite = (p: Partial<MySite>) => callRaw("save_site", { p: { ...snake({ ...p, kit: undefined }), ...(p.kit ? { kit: p.kit } : {}) } });
export const barberSite = (who: string) => call<(BarberDetail & { site: BarberSite }) | null>("barber_site", { p_who: who });

/* ───────── Admin ───────── */
export const adminBarbers = () => call<AdminBarber[]>("admin_barbers");
export const adminAppointments = () => call<AdminAppointment[]>("admin_appointments");
export const manageBarber = (id: string, action: "waive" | "unlist" | "relist") => call<BarberStatus>("admin_manage_barber", { p_user: id, p_action: action });

/* ───────── What the pages say about an appointment ───────── */
export const minutesOf = (a: Pick<Appointment, "startsAt" | "endsAt">) => Math.round((Date.parse(a.endsAt) - Date.parse(a.startsAt)) / 6e4);
export const serviceNames = (a: Pick<Appointment, "services">) => a.services.map((s) => offerName(s.name)).join(", ");
/** Still ahead or happening: it belongs in Upcoming. */
export const isUpcoming = (a: Appointment, now = Date.now()) => ["requested", "held", "confirmed"].includes(a.status) && Date.parse(a.endsAt) > now;
/** Until this moment the client can cancel for free. */
export const freeUntil = (a: Pick<Appointment, "startsAt" | "cancelHours">) => new Date(Date.parse(a.startsAt) - a.cancelHours * 36e5).toISOString();
export const canCancelFree = (a: Appointment, now = Date.now()) => a.side === "barber" ? Date.parse(a.startsAt) > now : Date.parse(freeUntil(a)) > now;
export const canMove = (a: Appointment, now = Date.now()) => Date.parse(a.startsAt) - (a.side === "barber" ? 0 : a.moveHours * 36e5) > now;
/** From this moment a barber can mark someone as missed. */
export const lateAt = (a: Pick<Appointment, "startsAt" | "lateMin">) => Date.parse(a.startsAt) + a.lateMin * 6e4;
/** Straight-line miles, close enough to say whether an address is in a mobile barber's area. The database has the last word. */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 7917.5 * Math.asin(Math.sqrt(x));
}
/** Where it happens, in a few words: the shop and city, or that the barber comes to you. */
export const whereText = (b: Pick<Barber, "place" | "shopName" | "city">) => b.place === "mobile" ? [t("Comes to you"), b.city].filter(Boolean).join(", ") : [b.shopName || (b.place === "studio" ? t("Private studio") : null), b.city].filter(Boolean).join(", ");
/** The barber's rules, one sentence each, for their page and before booking. */
export const rulesOf = (b: Pick<BarberDetail, "cancelHours" | "moveHours" | "lateMin" | "noShow" | "services">): [string, string][] => {
  const dep = b.services.some((s) => s.depositCents > 0);
  return [[t("Cancel"), t("Free until {n} hours before", { n: b.cancelHours })], [t("Move"), t("Until {n} hours before", { n: b.moveHours })], [t("Running late"), t("They wait {n} minutes", { n: b.lateMin })],
    ...(dep ? [[t("Missed visit"), b.noShow === "keep" ? t("The barber keeps the deposit") : t("You get the deposit back")] as [string, string]] : [])];
};

export function statusText(a: Appointment, now = Date.now()): string {
  if (a.status === "requested") return a.side === "barber" ? t("Wants to book") : t("Waiting for your barber");
  if (a.status === "held") return a.side === "barber" ? t("Waiting for the deposit") : t("Pay the deposit to confirm");
  if (a.status === "confirmed") return Date.parse(a.endsAt) < now ? t("Finished") : Date.parse(a.startsAt) <= now ? t("Now") : t("Confirmed");
  return t({ completed: "Completed", no_show: "Missed", cancelled: "Cancelled", declined: "Declined" }[a.status]);
}
/** What's left to pay at the shop. */
export const inPerson = (a: Pick<Appointment, "priceCents" | "depositCents" | "deposit" | "giftCents">) => Math.max(0, a.priceCents - (["paid", "due"].includes(a.deposit) ? a.depositCents : 0) - (a.giftCents ?? 0));
export function depositText(a: Pick<Appointment, "deposit" | "depositCents" | "priceCents" | "status" | "giftCents" | "subName">, money: (c: number) => string): string | null {
  const rest = inPerson(a), v = { amount: money(a.depositCents), rest: money(rest) }, over = ["cancelled", "declined", "no_show"].includes(a.status), sub = Boolean(a.subName) && !over,
    gift = (sub ? `${t("Subscription visit")}, ` : "") + (a.giftCents && !over ? `${t("{amount} by gift card", { amount: money(a.giftCents) })}, ` : "");
  switch (a.deposit) {
    case "due": return a.status === "held" ? gift + t("{amount} deposit due", v) : null;
    case "paid": return gift + (rest === 0 ? t("{amount} paid", v) : t("{amount} deposit paid, {rest} in person", v));
    case "refund_due": return t("{amount} deposit is being refunded", v);
    case "refunded": return t("{amount} deposit refunded", v);
    case "kept": return t("{amount} deposit kept by the barber", v);
    default: return over ? null : sub && a.priceCents === 0 ? t("Covered by the subscription") : gift && rest === 0 ? t("Paid with a gift card") : gift + t("{amount} in person", { amount: money(rest) });
  }
}

/* ───────── Open or closed ───────── */
/** "Open until 7:00 PM", "Opens at 9:00 AM" or "Opens Tuesday at 9:00 AM", on the barber's clock. Breaks and time off count as closed. */
export function openText(b: Pick<Barber, "hours" | "awayUntil" | "timezone"> & { taking?: boolean }, now = new Date()): { open: boolean; text: string } | null {
  if (b.taking === false) return { open: false, text: t("Not taking bookings") };
  if (!b.hours) return null;
  const back = b.awayUntil ? Date.parse(b.awayUntil) : 0, from = new Date(Math.max(+now, back || 0)), closed = { open: false, text: t("Closed for now") };
  if (Number.isNaN(back)) return closed;
  const today = dateIn(now, b.timezone), first = dateIn(from, b.timezone);
  for (let i = 0; i < 8; i++) {
    const date = addDays(first, i), h = b.hours[weekday(date)];
    if (!h) continue;
    // The day's open stretches, around its breaks.
    const breaks = [...h.breaks].sort((x, y) => x.from.localeCompare(y.from)), starts = [h.from, ...breaks.map((x) => x.to)], ends = [...breaks.map((x) => x.from), h.to];
    for (const [k, start] of starts.entries()) {
      const s = moment(date, start, b.timezone), e = moment(date, ends[k], b.timezone);
      if (+e <= +from || +e <= +s) continue;
      if (+s <= +now && +from === +now) return { open: true, text: t("Open until {time}", { time: shortTime(e, b.timezone) }) };
      const time = shortTime(+s >= +from ? s : from, b.timezone);
      // Today and tomorrow need no day: it's simply the next time they open.
      if (date <= addDays(today, 1)) return { open: false, text: t("Opens {time}", { time }) };
      return { open: false, text: date < addDays(today, 7) ? t("Opens {time} {day}", { day: shortDay(weekday(date)), time }) : t("Opens {day}", { day: fullDay(date, undefined, true) }) };
    }
  }
  return closed;
}
/** Where a list says a barber is: a barbershop's street address, otherwise the area. */
export const addressText = (b: Pick<Barber, "place" | "address" | "city" | "shopName" | "travelMiles">) => (b.place === "shop" && b.address ? [b.address, b.city].filter(Boolean).join(", ") : whereText(b));

/* ───────── Finding a barber ───────── */
export interface Filters { q: string; category: Category | ""; /** One of the names under that category. */ offer: string; today: boolean; language: string; maxCents: number | null; sort: "recommended" | "near" | "price" | "rating" }
export const NO_FILTERS: Filters = { q: "", category: "", offer: "", today: false, language: "", maxCents: null, sort: "recommended" };
export const filterCount = (f: Filters) => Number(Boolean(f.category)) + Number(f.today) + Number(Boolean(f.language)) + Number(f.maxCents != null);
/** What the Sort button says. */
export function findBarbers(list: Barber[], f: Filters, now = new Date()): Barber[] {
  // "fade under $30 near me Saturday" narrows the list the same way the filters do.
  const u = readSearch(f.q, now), sort = f.sort !== "recommended" ? f.sort : u.near && list.some((b) => b.miles != null) ? "near" : u.sort || f.sort;
  const out = list.filter((b) => {
    const text = plain([b.name, b.username, b.shopName, b.city, b.state, ...b.categories.map((c) => CATEGORIES.find(([k]) => k === c)?.[1]), ...(b.offers ?? []).flatMap((n) => [n, offerName(n)]), ...b.specialties.flatMap((c) => { const n = SPECIALTIES.find(([k]) => k === c)?.[1]; return n ? [n, t(n)] : []; })].filter(Boolean).join(" "));
    return u.words.every((w) => looksFor(text, w)) && (!u.category || b.categories.includes(u.category)) && (u.maxCents == null || (b.fromCents ?? 0) <= u.maxCents) && (!u.day || Boolean(b.hours?.[u.day])) && (!u.place || b.place === u.place) && (!u.language || b.languages.includes(u.language)) && (!f.category || b.categories.includes(f.category)) && (!f.offer || (b.offers ?? []).some((n) => offerOf(n) === f.offer)) && (!f.language || b.languages.includes(f.language))
      && (f.maxCents == null || (b.fromCents ?? 0) <= f.maxCents) && (!(f.today || u.today) || (b.next != null && dateIn(b.next, b.timezone) === dateIn(now, b.timezone)));
  });
  // Recommended: barbers who can be booked, then the best rated (a few reviews count for less than many), then who's free first.
  const liked = (b: Barber) => (Number(b.rating ?? 0) * b.reviews + 4.5 * 3) / (b.reviews + 3);
  const far = Number.MAX_SAFE_INTEGER, soon = (b: Barber) => (b.next ? Date.parse(b.next) : far);
  return out.sort((a, b) => (sort === "near" ? (a.miles ?? far) - (b.miles ?? far) : sort === "price" ? (a.fromCents ?? far) - (b.fromCents ?? far)
    : sort === "rating" ? Number(b.rating ?? 0) - Number(a.rating ?? 0) || b.reviews - a.reviews : Number(b.next != null) - Number(a.next != null) || liked(b) - liked(a)) || soon(a) - soon(b));
}

/* ───────── Application ───────── */
/** Nine steps, in order. The last one shows everything, starts the plan and publishes. */
export const APPLY_STEPS: { key: "personal" | "profile" | "place" | "photos" | "services" | "hours" | "booking" | "payouts" | "publish"; title: string; about: string; needs: string[] }[] = [
  { key: "personal", title: "Personal information", about: "Clients never see your full name, birth date or phone.", needs: ["full_name", "birthdate", "phone", "home", "languages"] },
  { key: "profile", title: "Professional profile", about: "This is what clients see first.", needs: ["avatar", "username"] },
  { key: "place", title: "Where you work", about: "Clients find you by city and distance.", needs: ["place", "shop_name", "address", "city", "travel"] },
  { key: "photos", title: "Portfolio", about: "Your cuts sell you better than words.", needs: ["photos"] },
  { key: "services", title: "Services", about: "What you offer, your price and how long it takes.", needs: ["services"] },
  { key: "hours", title: "Availability", about: "Clients can only book inside these hours.", needs: ["hours"] },
  { key: "booking", title: "Booking preferences", about: "Clients see these rules before they book.", needs: ["pay_methods"] },
  { key: "payouts", title: "Payouts", about: "Optional. Only needed to take deposits online.", needs: [] },
  { key: "publish", title: "Review and publish", about: "Check everything, pick a plan and go live.", needs: [] },
];
export const MISSING: Record<string, string> = {
  full_name: "Your full name", birthdate: "Your birth date (18 or older)", phone: "Your phone number", home: "Your city", languages: "The languages you speak",
  avatar: "A profile photo", username: "A username", bio: "A few words about you (20 letters or more)", years: "Years of experience", specialties: "Your specialties",
  place: "Shop, studio or mobile", shop_name: "The business name", address: "The address", city: "The city you start from", travel: "How far you travel",
  photos: "At least 3 photos of your cuts", services: "At least one service", hours: "Your working hours", pay_methods: "How clients can pay you",
};
export const DEFAULT_HOURS: Hours = Object.fromEntries((["tue", "wed", "thu", "fri", "sat"] as Day[]).map((d) => [d, { from: "09:00", to: "18:00", breaks: [] }]));
/** Half hours from midnight to midnight. */
export const HALF_HOURS = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export const mapsLink = (place: string) => `https://maps.apple.com/?q=${encodeURIComponent(place)}`;
/** A calendar file for "Add to calendar". */
export const calendarFile = (a: Appointment, site: string) => calendarOf([a], site);
/** Several appointments as one calendar, for a calendar that follows the feed. */
export function calendarOf(list: Appointment[], site: string, name?: string) {
  const z = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, ""), esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Haircutte//EN", ...(name ? [`X-WR-CALNAME:${esc(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"] : []),
    ...list.flatMap((a) => ["BEGIN:VEVENT", `UID:${a.id}@haircutte.com`, `DTSTAMP:${z(new Date().toISOString())}`, `DTSTART:${z(a.startsAt)}`, `DTEND:${z(a.endsAt)}`,
      `SUMMARY:${esc(`${serviceNames(a)}, ${a.peer.name}`)}`, `LOCATION:${esc(a.shop)}`, `URL:${site}/appointments?a=${a.id}`, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
}

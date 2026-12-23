"use client";
import { errText, getSupabase } from "./supabase";
import { ACTIVITY_CATEGORIES, type Method, type Experience, type Goal, type Intensity, type Environment, type Gender } from "./companions-catalog";

/* ---------- availability ---------- */
export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export const DAYS: Day[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const DAY_LABEL: Record<Day, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
export const DAY_NAME: Record<Day, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
/** Hours on one day, 24-hour "HH:MM". */
export interface DayHours { from: string; to: string }
export interface Availability { days: Day[]; hours: Partial<Record<Day, DayHours>>; note?: string }

export function clock(v: string) {
  const [h, m] = v.split(":").map(Number);
  const hr = h % 12 || 12;
  return `${hr}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 || h === 24 ? "AM" : "PM"}`;
}
/** Half-hour steps from 6 AM to midnight. */
export const HOUR_OPTIONS: [string, string][] = Array.from({ length: 37 }, (_, i) => {
  const m = 360 + i * 30; const h = Math.floor(m / 60); const mm = m % 60;
  const v = `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  return [v, clock(v)];
});

export const availabilityLabel = (a: Availability) => {
  const days = DAYS.filter((d) => a.days.includes(d) && a.hours[d]);
  if (!days.length) return "Message to arrange a time";
  const range = (d: Day) => `${clock(a.hours[d]!.from)}–${clock(a.hours[d]!.to)}`;
  const same = days.every((d) => range(d) === range(days[0]));
  const list = days.length === 7 ? "Every day" : days.length === 5 && !days.includes("sat") && !days.includes("sun") ? "Weekdays"
    : days.length === 2 && days.includes("sat") && days.includes("sun") ? "Weekends" : days.map((d) => DAY_LABEL[d]).join(", ");
  return same ? `${list}, ${range(days[0])}` : days.map((d) => `${DAY_LABEL[d]} ${range(d)}`).join(" · ");
};

/* ---------- companions ---------- */
export type CompanionStatus = "draft" | "active" | "paused";
export type Rates = Record<Method, number | null>;
export interface CompanionPerson { id: string; name: string; username: string; avatarUrl: string | null; bio: string; languages: string[] }
export interface Companion {
  userId: string; person: CompanionPerson; status: CompanionStatus;
  rates: Rates; recurring: boolean; availability: Availability;
  city: string | null; state: string | null; lat: number | null; lng: number | null; radiusMiles: number;
  activities: string[];
  experience: Experience | null; goals: Goal[]; intensity: Intensity | null; environments: Environment[]; gender: Gender | null;
  /** What clients can book them for (partner_services slugs), shortest booking in hours, and notice needed in hours. */
  services: string[]; minHours: number; noticeHours: number;
  /** Passed the optional Stripe ID check (live mode). */
  idVerified: boolean;
  distanceMiles: number | null; rating: number | null; reviews: number; jobs: number; joined: string;
}
export interface Review { rating: number; body: string; author: string; createdAt: string }
export interface CompanionDetail extends Companion { reviewList: Review[] }
export type CompanionInput = Pick<Companion, "status" | "rates" | "recurring" | "availability" | "city" | "state" | "lat" | "lng" | "radiusMiles" | "activities" | "experience" | "goals" | "intensity" | "environments" | "gender" | "services" | "minHours" | "noticeHours">;

/** Lowest hourly rate across meeting methods. */
export const fromRate = (r: Rates) => r.in_person ?? Infinity;
export const dollarsPerHour = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0 })}/hr`;
/** Sessions are in person only; old video/audio rates are ignored. */
export const methodsOf = (r: Rates) => (["in_person"] as Method[]).filter((m) => r[m] != null);
/** Main categories a partner offers, in catalog order. */
export const categoriesOf = (list: string[]) => ACTIVITY_CATEGORIES.filter((c) => c.activities.some((a) => list.includes(a))).map((c) => c.name);

/** Activities grouped under their categories, in catalog order. */
export const groupActivities = (list: string[]) =>
  ACTIVITY_CATEGORIES.map((c) => ({ category: c, activities: c.activities.filter((a) => list.includes(a)) })).filter((g) => g.activities.length);

type Row = Record<string, unknown>;
const toCompanion = (r: Row): CompanionDetail => {
  const av = (r.availability as Partial<Availability>) ?? {};
  const rates = (r.rates as Row) ?? {};
  return {
    userId: String(r.user_id), status: (r.status as CompanionStatus) ?? "draft",
    person: { id: String(r.user_id), name: String(r.name ?? ""), username: String(r.username ?? ""), avatarUrl: (r.avatar_url as string) ?? null, bio: String(r.bio ?? ""),
      languages: (r.languages as string[]) ?? [] },
    rates: { in_person: rates.in_person == null ? null : Number(rates.in_person), video: rates.video == null ? null : Number(rates.video), audio: rates.audio == null ? null : Number(rates.audio) },
    recurring: r.recurring !== false, availability: { days: av.days ?? [], hours: av.hours ?? {}, note: av.note ?? "" },
    city: (r.city as string) ?? null, state: (r.state as string) ?? null, lat: r.lat == null ? null : Number(r.lat), lng: r.lng == null ? null : Number(r.lng),
    radiusMiles: Number(r.radius_miles ?? 10), activities: (r.activities as string[]) ?? [],
    experience: (r.experience as Experience) ?? null, goals: (r.goals as Goal[]) ?? [], intensity: (r.intensity as Intensity) ?? null,
    environments: (r.environments as Environment[]) ?? [], gender: (r.gender as Gender) ?? null,
    services: (r.services as string[]) ?? [], minHours: Number(r.min_hours ?? 1), noticeHours: Number(r.notice_hours ?? 1), idVerified: Boolean(r.id_verified),
    distanceMiles: r.distance_miles == null ? null : Number(r.distance_miles), rating: r.rating == null ? null : Number(r.rating),
    reviews: Number(r.reviews ?? 0), jobs: Number(r.jobs ?? 0), joined: String(r.joined ?? ""),
    reviewList: ((r.review_list as Row[]) ?? []).map((x) => ({ rating: Number(x.rating), body: String(x.body ?? ""), author: String(x.author ?? ""), createdAt: String(x.created_at) })),
  };
};

/* ---------- preview (demo) data ---------- */
const KEY = "fittte:partners:v3";
const wk = (from: string, to: string, days: Day[]): Availability => ({ days, hours: Object.fromEntries(days.map((d) => [d, { from, to }])), note: "" });
const seed = (): CompanionDetail[] => {
  const base = { status: "active" as CompanionStatus, recurring: true, radiusMiles: 15, distanceMiles: null, joined: "2026-12-01T12:00:00Z", reviewList: [] as Review[],
    services: ["companionship", "motivation"], minHours: 1, noticeHours: 2, idVerified: false };
  const person = (id: string, name: string, username: string, languages: string[], bio: string): CompanionPerson =>
    ({ id, name, username, avatarUrl: null, bio, languages });
  return [
    { ...base, userId: "u-nancy", person: person("u-nancy", "Nancy Jose", "nancy10", ["English", "Spanish"], "Nurse and early riser. Squats, 5Ks and Sunday yoga."),
      rates: { in_person: 2200, video: null, audio: null }, availability: wk("09:00", "13:00", ["sat", "sun"]), city: "Orlando", state: "FL", lat: 28.6, lng: -81.2,
      activities: ["Weightlifting", "Running", "Yoga", "Walking"], experience: "intermediate", goals: ["health", "endurance"], intensity: "moderate", environments: ["gym", "outdoors"], gender: "female", rating: 4.9, reviews: 12, jobs: 31 },
    { ...base, userId: "u-jaylen", person: person("u-jaylen", "Jaylen Brooks", "jaylen", ["English"], "Software engineer and gym regular. Heavy lifts, hoops and boxing."),
      rates: { in_person: 2500, video: null, audio: null }, availability: wk("17:00", "21:00", ["mon", "wed", "thu"]), city: "Orlando", state: "FL", lat: 28.54, lng: -81.38,
      activities: ["Powerlifting", "Bodybuilding", "Resistance training", "Basketball", "Boxing"], experience: "advanced", goals: ["muscle", "strength"], intensity: "high", environments: ["gym"], gender: "male", rating: 5, reviews: 8, jobs: 14 },
    { ...base, userId: "u-amara", person: person("u-amara", "Amara Okafor", "amara", ["English", "French"], "Illustrator and former swimmer. Pilates, barre, stretching and hikes."),
      rates: { in_person: 2000, video: null, audio: null }, recurring: false, availability: wk("10:00", "16:00", ["tue", "fri", "sat"]), city: "Winter Park", state: "FL", lat: 28.6, lng: -81.35,
      activities: ["Pilates", "Barre", "Stretching", "Hiking"], experience: "intermediate", goals: ["health"], intensity: "low", environments: ["studio", "outdoors"], gender: "female", rating: 4.8, reviews: 5, jobs: 9 },
  ];
};
const loadDemo = (): CompanionDetail[] => {
  try { const s = localStorage.getItem(KEY); if (s) return (JSON.parse(s) as CompanionDetail[]).map((c) => ({ ...{ services: [] as string[], minHours: 1, noticeHours: 1, idVerified: false }, ...c })); } catch { /* ignore */ }
  const s = seed(); saveDemo(s); return s;
};
const saveDemo = (s: CompanionDetail[]) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } };
const miles = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 3958.8, r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
};

/* ---------- API ---------- */
export async function browseCompanions(near?: { lat: number; lng: number } | null): Promise<Companion[]> {
  const sb = getSupabase();
  if (!sb) return loadDemo().filter((c) => c.status === "active").map((c) => ({ ...c, distanceMiles: near && c.lat != null && c.lng != null ? miles(near, { lat: c.lat, lng: c.lng }) : null }));
  const { data, error } = await sb.rpc("browse_companions", { p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
  if (error) throw new Error(errText(error));
  return ((data as Row[]) ?? []).map(toCompanion);
}

/** A partner's profile, or null if they don't have a live one (or it's yours and doesn't exist yet). */
export async function getCompanion(userId: string): Promise<CompanionDetail | null> {
  const sb = getSupabase();
  if (!sb) return loadDemo().find((c) => c.userId === userId) ?? null;
  const { data, error } = await sb.rpc("companion_detail", { p_user: userId });
  if (error) throw new Error(errText(error));
  return data ? toCompanion(data as Row) : null;
}

export async function saveCompanion(me: CompanionPerson, input: CompanionInput): Promise<void> {
  const sb = getSupabase();
  if (!sb) {
    const list = loadDemo(); const prev = list.find((c) => c.userId === me.id);
    const next: CompanionDetail = { ...(prev ?? { rating: null, reviews: 0, jobs: 0, joined: new Date().toISOString(), distanceMiles: null, reviewList: [], idVerified: false }), ...input, userId: me.id, person: me };
    saveDemo([next, ...list.filter((c) => c.userId !== me.id)]); return;
  }
  const { error } = await sb.rpc("save_companion", {
    p: { status: input.status, rate_in_person: input.rates.in_person, recurring: input.recurring,
      availability: input.availability, city: input.city, state: input.state, lat: input.lat, lng: input.lng, radius_miles: input.radiusMiles,
      experience: input.experience, goals: input.goals, intensity: input.intensity, environments: input.environments, gender: input.gender,
      services: input.services ?? [], min_hours: input.minHours ?? 1, notice_hours: input.noticeHours ?? 1 },
    p_activities: input.activities,
  });
  if (error) throw new Error(errText(error));
}

/** Photos a partner added in their application, newest first. */
export interface GalleryPhoto { id: string; url: string }
export async function listGallery(userId: string): Promise<GalleryPhoto[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("profile_photos").select("id, url").eq("user_id", userId).order("created_at", { ascending: false }).limit(60);
  if (error) throw new Error(errText(error));
  return (data ?? []) as GalleryPhoto[];
}
export async function removeGalleryPhoto(id: string): Promise<void> {
  const { error } = await getSupabase()!.from("profile_photos").delete().eq("id", id);
  if (error) throw new Error(errText(error));
}

export async function setCompanionStatus(userId: string, status: "active" | "paused"): Promise<void> {
  const sb = getSupabase();
  if (!sb) { saveDemo(loadDemo().map((c) => (c.userId === userId ? { ...c, status } : c))); return; }
  const { error } = await sb.rpc("set_companion_status", { p_status: status });
  if (error) throw new Error(errText(error));
}

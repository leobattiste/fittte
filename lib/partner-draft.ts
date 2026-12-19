"use client";
import { getSupabase } from "./supabase";
import { ACTIVITY_CATEGORIES, MAX_CATEGORIES, type Environment, type Experience, type Goal, type Intensity } from "./companions-catalog";
import type { Day, DayHours } from "./companions";

/*
 * The partner application, saved as a draft on the account and finished in tabs.
 * The same rules run in the database (private.partner_draft_problems); keep the two in step.
 */

export type ApplicationGender = "male" | "female" | "nonbinary" | "prefer_not";
export type Service = "companionship" | "accountability" | "motivation" | "assistance" | "new_activities";

export interface PartnerDraft {
  personal: { fullName: string; birthdate: string; gender: ApplicationGender | ""; city: string | null; state: string | null; lat: number | null; lng: number | null; phone: string };
  profile: { avatarUrl: string | null; photos: string[]; bio: string; languages: string[]; experience: Experience | ""; intensity: Intensity | ""; goals: Goal[] };
  activities: string[];
  services: Service[];
  availability: { days: Day[]; hours: Partial<Record<Day, DayHours>>; note: string; environments: Environment[]; city: string | null; state: string | null; lat: number | null; lng: number | null; radiusMiles: number };
  pricing: { rateCents: number | null; minHours: number; noticeHours: number; weekly: boolean };
}

export const APPLICATION_GENDERS: { value: ApplicationGender; label: string }[] = [
  { value: "female", label: "Female" }, { value: "male", label: "Male" }, { value: "nonbinary", label: "Non-binary" }, { value: "prefer_not", label: "Prefer not to say" },
];
export const SERVICES: { value: Service; label: string; note: string }[] = [
  { value: "companionship", label: "Workout companionship", note: "Train side by side so they don't work out alone." },
  { value: "accountability", label: "Accountability", note: "Show up at the same time each week and keep them on track." },
  { value: "motivation", label: "Motivation", note: "Encouragement and energy through the hard sets." },
  { value: "assistance", label: "Workout assistance", note: "Spotting, holding pads, setting up equipment. No coaching." },
  { value: "new_activities", label: "Trying something new", note: "Go with them to a class, sport or trail they haven't tried." },
];
export const SERVICE_LABEL = Object.fromEntries(SERVICES.map((s) => [s.value, s.label])) as Record<Service, string>;
export const MIN_HOURS = [1, 1.5, 2, 3] as const;
export const NOTICE_HOURS: { value: number; label: string }[] = [
  { value: 1, label: "1 hour" }, { value: 2, label: "2 hours" }, { value: 12, label: "12 hours" }, { value: 24, label: "1 day" }, { value: 48, label: "2 days" },
];
export const RADIUS_MILES = [5, 10, 15, 25, 50] as const;
export const MAX_PHOTOS = 6;
export const BIO_MIN = 40;
export const BIO_MAX = 600;

export const emptyDraft = (): PartnerDraft => ({
  personal: { fullName: "", birthdate: "", gender: "", city: null, state: null, lat: null, lng: null, phone: "" },
  profile: { avatarUrl: null, photos: [], bio: "", languages: [], experience: "", intensity: "", goals: [] },
  activities: [],
  services: [],
  availability: { days: [], hours: {}, note: "", environments: [], city: null, state: null, lat: null, lng: null, radiusMiles: 10 },
  pricing: { rateCents: null, minHours: 1, noticeHours: 12, weekly: true },
});

/** Fills gaps from an older or partial draft so every field exists. */
export function normalizeDraft(raw: unknown): PartnerDraft {
  const d = emptyDraft();
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<PartnerDraft>;
  const obj = <T extends object>(v: unknown, base: T): T => ({ ...base, ...(v && typeof v === "object" && !Array.isArray(v) ? v : {}) });
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const personal = obj(r.personal, d.personal);
  const profile = obj(r.profile, d.profile);
  const availability = obj(r.availability, d.availability);
  return {
    personal,
    profile: { ...profile, photos: arr<string>(profile.photos).filter((u) => typeof u === "string").slice(0, MAX_PHOTOS), languages: arr(profile.languages), goals: arr(profile.goals) },
    activities: arr<string>(r.activities),
    services: arr<Service>(r.services),
    availability: { ...availability, days: arr(availability.days), environments: arr(availability.environments), hours: obj(availability.hours, {}) },
    pricing: obj(r.pricing, d.pricing),
  };
}

export type Section = "personal" | "profile" | "activities" | "services" | "availability" | "pricing" | "payouts";
export const SECTIONS: { value: Section; label: string }[] = [
  { value: "personal", label: "Personal information" }, { value: "profile", label: "Create your profile" }, { value: "activities", label: "Activities" },
  { value: "services", label: "Services" }, { value: "availability", label: "Availability" }, { value: "pricing", label: "Pricing" }, { value: "payouts", label: "Payout information" },
];

/** What each problem key means to the person filling in the form. */
export const PROBLEM_TEXT: Record<string, string> = {
  "personal.fullName": "Enter your first and last name",
  "personal.birthdate": "Enter your date of birth (you must be 18 or older)",
  "personal.gender": "Choose your gender",
  "personal.location": "Choose your city",
  "personal.phone": "Enter a phone number with 10 to 15 digits",
  "profile.avatar": "Add a profile photo",
  "profile.bio": `Write at least ${BIO_MIN} characters about yourself`,
  "profile.languages": "Pick the languages you speak",
  "profile.experience": "Pick your fitness experience",
  "profile.intensity": "Pick your usual intensity",
  activities: `Pick at least one activity, from up to ${MAX_CATEGORIES} categories`,
  services: "Pick at least one service",
  "availability.days": "Turn on at least one day",
  "availability.hours": "Check your hours (end after start)",
  "availability.environments": "Pick where you can meet",
  "availability.area": "Choose the area you meet in",
  "availability.radius": "Choose how far you'll travel",
  "pricing.rate": "Set an hourly rate between $5 and $1,000",
  "pricing.minHours": "Choose a minimum booking length",
  "pricing.notice": "Choose how much notice you need",
  payouts: "Connect your payout account",
  draft: "Something in your application couldn't be read. Check each section.",
  fee: "Pay the application fee",
};
export const sectionOf = (problem: string): Section => (problem === "payouts" ? "payouts" : (problem.split(".")[0] as Section));

const age = (birthdate: string, now = new Date()) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate);
  if (!m) return null;
  const b = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (b.getFullYear() !== Number(m[1]) || b.getMonth() !== Number(m[2]) - 1 || b.getDate() !== Number(m[3])) return null;
  let years = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) years--;
  return years;
};
const ALL_ACTIVITIES = new Set(ACTIVITY_CATEGORIES.flatMap((c) => c.activities));
const categoriesOf = (list: string[]) => new Set(list.map((a) => ACTIVITY_CATEGORIES.find((c) => c.activities.includes(a))?.slug).filter(Boolean));

/** Mirrors private.partner_draft_problems. Empty means every form section is complete. */
export function draftProblems(d: PartnerDraft, now = new Date(), opts: { allowDataUrls?: boolean } = {}): string[] {
  const out: string[] = [];
  const p = d.personal, pr = d.profile, av = d.availability, pc = d.pricing;
  const name = p.fullName.trim();
  if (name.length < 3 || !name.includes(" ")) out.push("personal.fullName");
  const years = age(p.birthdate, now);
  if (years === null || years < 18 || years > 100) out.push("personal.birthdate");
  if (!APPLICATION_GENDERS.some((g) => g.value === p.gender)) out.push("personal.gender");
  if (!p.city || p.lat == null) out.push("personal.location");
  const digits = p.phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) out.push("personal.phone");
  // Preview mode keeps photos on the device as data URLs; the server only accepts uploaded https photos.
  if (!pr.avatarUrl || !(/^https:\/\//.test(pr.avatarUrl) || (opts.allowDataUrls && pr.avatarUrl.startsWith("data:image/")))) out.push("profile.avatar");
  if (pr.bio.trim().length < BIO_MIN) out.push("profile.bio");
  if (!pr.languages.length) out.push("profile.languages");
  if (!["beginner", "intermediate", "advanced"].includes(pr.experience)) out.push("profile.experience");
  if (!["low", "moderate", "high"].includes(pr.intensity)) out.push("profile.intensity");
  if (!d.activities.length || d.activities.some((a) => !ALL_ACTIVITIES.has(a)) || categoriesOf(d.activities).size > MAX_CATEGORIES) out.push("activities");
  if (!d.services.length || d.services.some((s) => !SERVICE_LABEL[s])) out.push("services");
  if (!av.days.length) out.push("availability.days");
  else if (av.days.some((day) => { const h = av.hours[day]; return !h?.from || !h?.to || h.from >= h.to; })) out.push("availability.hours");
  if (!av.environments.length) out.push("availability.environments");
  if (!av.city || av.lat == null) out.push("availability.area");
  if (!RADIUS_MILES.includes(av.radiusMiles as (typeof RADIUS_MILES)[number])) out.push("availability.radius");
  if (pc.rateCents == null || pc.rateCents < 500 || pc.rateCents > 100000) out.push("pricing.rate");
  if (!MIN_HOURS.includes(pc.minHours as (typeof MIN_HOURS)[number])) out.push("pricing.minHours");
  if (!NOTICE_HOURS.some((n) => n.value === pc.noticeHours)) out.push("pricing.notice");
  return out;
}

/* ───────── Stripe fee math, for the Pricing tab ───────── */
/** Stripe's standard US card pricing: 2.9% + 30¢; international cards add 1.5%. fittte adds nothing. */
export function stripeFee(amountCents: number, international = false) {
  const fee = Math.round(amountCents * (international ? 0.044 : 0.029)) + 30;
  return { feeCents: fee, netCents: Math.max(amountCents - fee, 0) };
}

/* ───────── Loading and saving ───────── */
export interface ApplicationState {
  draft: PartnerDraft;
  started: boolean;
  submitted: boolean;
  identity: "none" | "pending" | "verified" | "failed";
  identityError: string | null;
  feePaid: boolean;
  /** A sandbox (test) fee payment: recorded, but it never lists anyone. */
  feePaidTest: boolean;
  /** The fee was refunded or charged back, so the profile came off Partners. */
  feeRefunded: boolean;
  problems: string[];
}

const DEMO_KEY = "fittte:partner-application:v1";
const demo = () => !getSupabase();
type Stored = Partial<ApplicationState> & { draft?: unknown };
const readDemo = (): Stored => { try { return JSON.parse(localStorage.getItem(DEMO_KEY) ?? "{}") as Stored; } catch { return {}; } };
const writeDemo = (s: Stored) => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ } };

const toState = (row: Record<string, unknown> | null): ApplicationState => {
  const draft = normalizeDraft(row?.draft);
  return {
    draft, started: Boolean(row?.started), submitted: Boolean(row?.submitted),
    identity: ((row?.identity as ApplicationState["identity"]) ?? "none"), identityError: (row?.identity_error as string) ?? null,
    feePaid: Boolean(row?.fee_paid), feePaidTest: Boolean(row?.fee_paid_test), feeRefunded: Boolean(row?.fee_refunded),
    problems: Array.isArray(row?.problems) ? (row!.problems as string[]) : draftProblems(draft),
  };
};

export async function loadApplication(): Promise<ApplicationState> {
  if (demo()) {
    const s = readDemo();
    const draft = normalizeDraft(s.draft);
    return { draft, started: Boolean(s.started), submitted: Boolean(s.submitted), identity: s.identity ?? "none", identityError: null, feePaid: Boolean(s.feePaid), feePaidTest: false, feeRefunded: false, problems: draftProblems(draft) };
  }
  const { data, error } = await getSupabase()!.rpc("my_partner_application");
  if (error) throw new Error("We couldn't load your application. Check your connection and try again.");
  return toState(data as Record<string, unknown> | null);
}

/** Saves the whole draft. Returns the server's list of problems. */
export async function saveApplication(draft: PartnerDraft): Promise<string[]> {
  if (demo()) { writeDemo({ ...readDemo(), draft, started: true }); return draftProblems(draft); }
  const { data, error } = await getSupabase()!.rpc("save_partner_application", { p_draft: draft });
  if (error) throw new Error(/too large/i.test(error.message) ? "Your application is too large to save. Shorten your bio or note." : "Couldn't save. We'll keep trying.");
  return (data as string[]) ?? [];
}

/** Lists the application once the fee is paid. Paying the fee also submits it automatically. */
export async function submitApplication(): Promise<{ submitted: boolean; problems: string[] }> {
  if (demo()) { const s = readDemo(); if (!s.feePaid) return { submitted: false, problems: ["fee"] }; writeDemo({ ...s, submitted: true }); return { submitted: true, problems: [] }; }
  const { data, error } = await getSupabase()!.rpc("submit_partner_application");
  if (error) throw new Error("We couldn't submit your application. Try again.");
  const r = (data ?? {}) as { submitted?: boolean; problems?: string[] };
  return { submitted: Boolean(r.submitted), problems: r.problems ?? [] };
}

/** Preview mode only: pretend the fee was paid so the flow can be walked through without Stripe. */
export function demoPayFee() { writeDemo({ ...readDemo(), feePaid: true }); }
export const isPreview = demo;

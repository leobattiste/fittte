import { es } from "./words/es";
import { fr } from "./words/fr";

/*
 * English, Spanish and French. The English sentence is the key, so the code reads like the page, and a missing
 * translation shows English instead of nothing. tests/words.test.ts fails when a sentence has no translation.
 * The same files are in the iPhone app (expo/lib); change both.
 */
export type Lang = "en" | "es" | "fr";
export const LANGS: [Lang, string][] = [["en", "English"], ["es", "Español"], ["fr", "Français"]];
const WORDS: Record<Lang, Record<string, string>> = { en: {}, es, fr };

let current: Lang = "en";
export const lang = () => current;
/** The whole page redraws when this changes (see Words in lib/store.tsx), so components can call t() directly. */
export const setLang = (l: Lang) => { current = l; };
export const isLang = (v: unknown): v is Lang => v === "en" || v === "es" || v === "fr";

type Vars = Record<string, string | number>;
export const translate = (l: Lang, text: string, vars?: Vars) => {
  const s = WORDS[l][text] ?? text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
};
export const t = (text: string, vars?: Vars) => translate(current, text, vars);
/** "1 review" or "3 reviews". */
export const count = (n: number, one: string, many: string) => t(n === 1 ? one : many, { n });

/* ───────── Dates and times, always on the shop's clock ───────── */
const DAYS: Record<Lang, string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  fr: ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"],
  es: ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"],
};
const MONTHS: Record<Lang, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
};
const SHORT: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};
export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAY_KEYS)[number];
export const dayName = (d: Day, l: Lang = current) => DAYS[l][DAY_KEYS.indexOf(d)];
export const dayShort = (d: Day, l: Lang = current) => dayName(d, l).slice(0, 3);
export const monthName = (m: number, l: Lang = current) => MONTHS[l][m];

const formats = new Map<string, Intl.DateTimeFormat>();
/** The calendar date and clock time of a moment in one place's time zone. */
export function parts(iso: string | number | Date, tz: string) {
  let f = formats.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); formats.set(tz, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, y: Number(p.year), m: Number(p.month) - 1, d: Number(p.day), h: Number(p.hour) % 24, min: Number(p.minute) };
}
export const dateIn = (iso: string | number | Date, tz: string) => parts(iso, tz).date;
export const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekday = (date: string): Day => DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
/** The moment a wall-clock time happens in a time zone. */
export function moment(date: string, time: string, tz: string): Date {
  const want = Date.parse(`${date}T${time}:00Z`);
  let at = want;
  for (let i = 0; i < 2; i++) { const p = parts(at, tz); at += want - Date.UTC(p.y, p.m, p.d, p.h, p.min); }
  return new Date(at);
}

export function clock(h: number, min: number, l: Lang = current) {
  // The spaces don't break, so "PM" never lands on a line by itself.
  if (l === "fr") return `${h}\u00a0h${min ? `\u00a0${String(min).padStart(2, "0")}` : ""}`;
  return `${h % 12 || 12}:${String(min).padStart(2, "0")}\u00a0${h % 24 < 12 ? "AM" : "PM"}`;
}
export const timeOf = (iso: string | number | Date, tz: string, l: Lang = current) => { const p = parts(iso, tz); return clock(p.h, p.min, l); };
/** "09:00" as people say it. */
export const clockText = (v: string, l: Lang = current) => { const [h, m] = v.split(":").map(Number); return clock(h % 24, m, l); };

/** For small places: "9 am", "9:30 am", "9 h". */
export const shortClock = (h: number, min: number, l: Lang = current) => (l === "fr" ? clock(h, min, l) : `${h % 12 || 12}${min ? `:${String(min).padStart(2, "0")}` : ""}\u00a0${h % 24 < 12 ? "am" : "pm"}`);
export const shortTime = (iso: string | number | Date, tz: string, l: Lang = current) => { const p = parts(iso, tz); return shortClock(p.h, p.min, l); };
/** "Tue", "mar", "mar." */
export const shortDay = (d: Day, l: Lang = current) => { const s = dayName(d, l).slice(0, 3); return l === "en" ? s : l === "fr" ? `${s.toLowerCase()}.` : s.toLowerCase(); };

/** "Today", "Tomorrow", or "Saturday, January 3". */
export function dayLabel(date: string, tz: string, l: Lang = current, short = false) {
  const today = dateIn(new Date(), tz);
  if (date === today) return translate(l, "Today");
  if (date === addDays(today, 1)) return translate(l, "Tomorrow");
  return fullDay(date, l, short);
}
export function fullDay(date: string, l: Lang = current, short = false) {
  const [, m, d] = date.split("-").map(Number), day = dayName(weekday(date), l), name = short ? day.slice(0, 3) : day, month = (short ? SHORT : MONTHS)[l][m - 1];
  if (l === "es") return short ? `${name} ${d} ${month}` : `${name}, ${d} de ${month}`;
  return l === "en" ? `${name}, ${month} ${d}` : `${name} ${d} ${month}`;
}
export const whenText = (iso: string, tz: string, l: Lang = current, short = false) => translate(l, "{day} at {time}", { day: dayLabel(dateIn(iso, tz), tz, l, short), time: timeOf(iso, tz, l) });
/** For receipts and emails, where "tomorrow" would go stale. */
export const exactWhen = (iso: string, tz: string, l: Lang = current) => translate(l, "{day} at {time}", { day: fullDay(dateIn(iso, tz), l), time: timeOf(iso, tz, l) });
export const lengthText = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h} h` : "", m || !h ? `${m} min` : ""].filter(Boolean).join(" ");
};

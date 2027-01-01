import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACCENT_NAMES, APPLY_STEPS, CATEGORIES, LANGUAGES, MISSING, PAY_METHODS, PLACES, SITE_LAYOUTS, SITE_SECTIONS, SPECIALTIES, STARTERS } from "../lib/barbers";
import { THEME_NAMES } from "../lib/assist";
import { BACKDROPS } from "../lib/cut-out";
import { HELP } from "../lib/help";
import { EVENTS } from "../lib/notification-email";
import { LOOKS, TOOLS } from "../lib/studio";
import { es } from "../lib/words/es";
import { fr } from "../lib/words/fr";

const root = join(import.meta.dirname, "..");
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => /^(words|admin.*|api)$/.test(e.name.replace(/\.tsx?$/, "")) ? [] : e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);
const quoted = /"((?:[^"\\]|\\.)*)"/g;
const strings = (code: string) => [...code.matchAll(quoted)].map((m) => m[1].replace(/\\"/g, '"')).filter((s) => /\p{L}{2}|\{/u.test(s));
/** What's between a call's brackets, however many are inside. */
const calls = (code: string) => [...code.matchAll(/(?<![\w.])(?:t|say|translate|count)\(/g)].map((m) => { const from = m.index + m[0].length; let i = from, open = 1; while (open && i < code.length) { const c = code[i++]; if (c === "(") open++; else if (c === ")") open--; } return code.slice(from, i - 1); });
const read = (f: string) => readFileSync(join(root, f), "utf8");
const block = (f: string, from: string, to: string) => { const s = read(f), i = s.indexOf(from); assert.ok(i >= 0, `${from} is not in ${f}`); return strings(s.slice(i + from.length, s.indexOf(to, i + from.length))); };

/** Every sentence people can see: what t() is called with, and the lists whose sentences go through it later. */
export function sentences(): string[] {
  const out = new Set<string>();
  for (const f of ["app", "components", "lib"].flatMap(files)) {
    for (const c of calls(read(f))) strings(c).forEach((s) => out.add(s));
  }
  HELP.forEach(([topic, list]) => [topic, ...list.flat()].forEach((s) => out.add(s)));
  Object.values(EVENTS).forEach((e) => { out.add(e.title); out.add(e.text); });
  CATEGORIES.forEach(([, n, names]) => [n, ...names].forEach((s) => out.add(s))); LANGUAGES.forEach((l) => out.add(l)); STARTERS.forEach((s) => out.add(s.name)); APPLY_STEPS.forEach((s) => { out.add(s.title); out.add(s.about); }); [...SPECIALTIES, ...PLACES, ...PAY_METHODS].forEach(([, n]) => out.add(n)); Object.values(MISSING).forEach((s) => out.add(s));
  Object.values(ACCENT_NAMES).forEach((s) => out.add(s)); [...SITE_LAYOUTS, ...SITE_SECTIONS, ...LOOKS].forEach(([, n]) => out.add(n)); TOOLS.forEach((x) => [x.title, x.about, ...x.sides.map((d) => d.label), ...x.fields.map((f) => f.label)].forEach((s) => out.add(s)));
  [...THEME_NAMES, ...BACKDROPS.map(([, n]) => n), "This request can't be answered from here anymore.", "This appointment can't go in Wallet right now.", "This link has expired"].forEach((x) => out.add(x));
  ["Your card was declined. Try another card.", "We couldn't update your plan. Try again shortly."].forEach((s) => out.add(s));
  block("components/landing.tsx", "HOME_FAQS: [string, string][] = [", "\n];").forEach((s) => out.add(s));
  block("components/report-sheet.tsx", "const VISIT = [", "/** Report").forEach((s) => out.add(s));
  block("app/dashboard/payouts/page.tsx", "const payoutStatus: Record<string, string> = {", "export default").filter((s) => /^[A-Z]/.test(s)).forEach((s) => out.add(s));
  // Settings: the name of each page, and the lines of the Profile page.
  block("components/settings.tsx", "export const SETTINGS", "\n};").concat(block("app/profile/page.tsx", "const more =", "<DeleteAccountSheet")).filter((s) => /^[A-Z][a-z]/.test(s) && s !== "Admin").forEach((s) => out.add(s));
  ["Tell us a little more", "You sent a lot today. Try again tomorrow."].forEach((s) => out.add(s));
  // Problems the server and the database answer with.
  for (const f of ["lib/deposits.ts", "lib/direct-charge.ts", "lib/cards.ts", "lib/gifts.ts", "lib/client-subs.ts", "lib/domains.ts", "lib/barber-plan.ts", "app/api/geo/route.ts", "app/api/app/open/route.ts"]) for (const m of read(f).matchAll(/(?:fail\(|error: )"((?:[^"\\]|\\.)*)"/g)) out.add(m[1]);
  for (const m of ["041325_haitian_barbers_tables", "041445_haitian_barbers_booking", "041525_haitian_barbers_server", "065714_barber_self_publish", "125756_barber_card_gallery", "161916_barber_card_hours", "174517_categories_requests_demo", "210157_fast_list_review_reports", "234056_owner_test_accounts", "20261227002023_plan_site_studio", "20261227012026_for_everyone", "20261227133449_settings_and_inbox", "20261227144314_gifts_offers_cards_domains", "20270101003949_client_subscriptions"].map((f) => read(`supabase/migrations/${/^20\d\d/.test(f) ? f : `20261226${f}`}.sql`)).join("").matchAll(/raise exception '((?:[^']|'')+)'|cancel_reason = (?:case when [^']*'held' then )?'((?:[^']|'')+)'(?: else '((?:[^']|'')+)')?/g)) for (const s of m.slice(1)) if (s && !/ changed$|^Nothing to change|^Admins only$|''[^']*\.''/.test(s) && s !== "held") out.add(s.replace(/''/g, "'"));
  ["Those services are gone. Pick the services again.", "This is a demo profile, so it can't be booked", "This is a demo profile, so it can't get messages", "You started a lot of conversations today. Try again tomorrow.", "You have appointments coming up. Cancel them first, then delete your account.", "Clients still have gift cards for you. Refund them first in Gift cards, then delete your account.", "Clients still subscribe to you. End their subscriptions first, then delete your account.", "You still have a subscription. Cancel it first in Profile, Payments, then delete your account.", "Your subscription isn't active right now", "You've used all your visits this month", "Your subscription doesn't cover these services"].forEach((s) => out.add(s));
  // Names of columns and constraints are matched, never shown.
  return [...out].filter((s) => !/^[a-z_]+$/.test(s) || ["request", "username", "confirm"].includes(s));
}
const marks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();

for (const [name, words] of [["French", fr], ["Spanish", es]] as const) {
  test(`every sentence has a ${name} translation`, () => { assert.deepEqual(sentences().filter((s) => !(s in words)), []); });
  test(`${name} keeps every {name} and {amount}`, () => { assert.deepEqual(Object.entries(words).filter(([en, x]) => !x.trim() || marks(en) !== marks(x)).map(([en]) => en), []); });
}

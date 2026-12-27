import { dayName, lang, t, whenText, type Day } from "./i18n";
import type { Category, Filters, MyBarber, PlaceType, Review } from "./barbers";

/*
 * Small helpers that save typing: search in plain words, a first draft to edit, answers to pick from, and what reviews agree on.
 * Everything runs on the person's own device, costs nothing, and works in every language of the app. On newer iPhones the app asks
 * Apple Intelligence for drafts instead (expo/lib/apple-ai.ts) and falls back to these. The same file is in the iPhone app (expo/lib).
 */

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019]/g, "'").toLowerCase();

/* ───────── Search in plain words ───────── */
export interface Understood { /** What's left to look for in names, cities and services. */ words: string[]; maxCents: number | null; today: boolean; day: Day | ""; near: boolean; language: string; place: PlaceType | ""; category: Category | ""; sort: Filters["sort"] | "" }
const DAY_WORDS: [Day, RegExp][] = [
  ["mon", /\b(mon|monday|lundi|lunes)s?\b/], ["tue", /\b(tue|tues|tuesday|mardi|martes)s?\b/], ["wed", /\b(wed|wednesday|mercredi|miercoles)s?\b/], ["thu", /\b(thu|thurs|thursday|jeudi|jueves)s?\b/],
  ["fri", /\b(fri|friday|vendredi|viernes)s?\b/], ["sat", /\b(sat|saturday|samedi|sabado)s?\b/], ["sun", /\b(sun|sunday|dimanche|domingo)s?\b/],
];
const ORDER: Day[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const PRICE = /(?:\b(?:under|below|less than|up to|max(?:imum)?|at most|within|moins de|sous|jusqu'a|menos de|hasta|maximo|bajo)\s*(?:de\s*)?\$?\s*(\d{1,4})(?:\s*(?:\$|dollars?|bucks|dolares))?)|(?:\$?\s*(\d{1,4})\s*(?:\$|dollars?|bucks|dolares)?\s*(?:or less|or under|max\b|ou moins|o menos))|(?:\$\s*(\d{1,4})\b)/;
const SAID: [RegExp, Partial<Understood>][] = [
  [/\b(near ?by|near me|close to me|close by|around me|around here|closest|pres de (?:moi|chez moi)|a proximite|cerca(?: de mi)?|cercano?s?)\b/, { near: true }],
  [/\b(tonight|today|right now|aujourd'hui|ce soir|hoy|ahora)\b/, { today: true }],
  [/\b(?:speaks?|speaking|parlent?|parlant|hablan?|que hablen?)?\s*\b(spanish|espagnol|espanol)\b/, { language: "Spanish" }],
  [/\b(?:speaks?|speaking|parlent?|parlant|hablan?)?\s*\b(french|francais|frances)\b/, { language: "French" }],
  [/\b(?:speaks?|speaking|parlent?|parlant|hablan?)\s+(english|anglais|ingles)\b/, { language: "English" }],
  [/\b(house ?calls?|comes? to (?:me|you|my (?:house|home|place))|at (?:my )?(?:home|house)|mobile|a domicile|chez moi|a domicilio|en (?:mi )?casa)\b/, { place: "mobile" }],
  [/\b(private studio|studio prive|estudio privado)\b/, { place: "studio" }],
  [/\b(best|top|top[- ]rated|highest rated|meilleurs?|mieux notes?|mejor(?:es)?|mejor valorados?)\b/, { sort: "rating" }],
  [/\b(cheap(?:est)?|affordable|lowest price|pas chers?|moins chers?|barato?s?|mas baratos?|economicos?)\b/, { sort: "price" }],
  [/\b(braids?|braiding|twists?|locs?|dreads?|dreadlocks|tresses?|trenzas?)\b/, { category: "braids" }],
  [/\b(line[- ]?ups?|shape[- ]?ups?|edge[- ]?ups?|contours?|perfilados?)\b/, { category: "lineups" }],
  [/\b(beards?|shaves?|shaving|barbes?|rasages?|barbas?|afeitados?)\b/, { category: "beard" }],
  [/\b(dye|dyed|hair colou?r(?:ing)?|bleach(?:ing)?|couleur|coloration|tinte|decoloracion)\b/, { category: "color" }],
  [/\b(facials?|scalp|soins?|tratamientos?)\b/, { category: "treatments" }],
];
/** Words that say nothing about which barber. */
const SKIP = new Set("a an the and or for in on at of with to my me i im want need looking find get book open who that is are this next week barber barbers cut cuts haircut haircuts hair please some someone somebody good un une le la les des du de et ou pour dans sur avec a au aux je cherche veux ouvert qui est ce cette semaine prochaine coiffeur coiffeurs barbier barbiers coupe coupes cheveux el los las una y o para en con al que es este esta proxima proximo busco quiero abierto barbero barberos corte cortes pelo cabello".split(" "));

/** "fade under $30 near me Saturday" as filters, and the words left over. */
export function readSearch(q: string, now = new Date()): Understood {
  const out: Understood = { words: [], maxCents: null, today: false, day: "", near: false, language: "", place: "", category: "", sort: "" };
  let s = ` ${plain(q)} `;
  // One or two ordinary words are a name, a city or a service: nothing to work out ("French" could be someone's name).
  const several = s.trim().split(/\s+/).length > 1;
  const price = s.match(PRICE);
  if (price) { out.maxCents = Number(price[1] ?? price[2] ?? price[3]) * 100 || null; s = s.replace(price[0], " "); }
  for (const [re, p] of SAID) {
    const m = s.match(re); if (!m || (!several && !("near" in p) && !("today" in p) && !("place" in p))) continue;
    // Only one kind of service; a second one stays as a word to look for.
    if ("category" in p && (out.category || !several)) continue;
    Object.assign(out, p); if (!("category" in p)) s = s.replace(re, " ");
  }
  if (/\b(tomorrow|demain|manana)\b/.test(s)) { out.day = ORDER[(now.getDay() + 1) % 7]; s = s.replace(/\b(tomorrow|demain|manana)\b/, " "); }
  else if (several) for (const [d, re] of DAY_WORDS) if (re.test(s)) { out.day = d; s = s.replace(re, " "); break; }
  const all = s.split(/[\s,.;:!?]+/).filter((w) => /[a-z0-9]/.test(w));
  out.words = all.filter((w) => !SKIP.has(w));
  // "barber" or "haircut" alone still finds everyone; "el" in "El Paso" is kept when dropping it would leave nothing.
  if (!several) out.words = all.filter((w) => !/^(barbers?|barbiers?|barberos?|haircuts?)$/.test(w));
  // A word that named the service is also looked for by its category, so it isn't needed as text.
  if (out.category) { const re = SAID.find(([, p]) => p.category === out.category)![0]; out.words = out.words.filter((w) => !re.test(` ${w} `)); }
  return out;
}
/** Barbers name their services in English, Spanish or French, whatever language the client searches in. */
const SAME: string[][] = [["fade", "degradado", "difuminado", "desvanecido", "degrade", "fondu"], ["kid", "nino", "enfant"], ["design", "diseno", "dessin"], ["shave", "afeitado", "rasage"], ["eyebrow", "ceja", "sourcil"], ["wash", "lavado", "shampoing"], ["towel", "toalla", "serviette"], ["senior", "mayores", "aines"]];
const has = (text: string, word: string) => text.includes(word) || SAME.some((g) => g.includes(word) && g.some((w) => text.includes(w)));
/** Words in names of services match with or without the plural: "fade" finds "Fades". */
export const looksFor = (text: string, word: string) => has(text, word) || (word.length > 3 && /s$/.test(word) && has(text, word.slice(0, -1)));
export { plain };

/** What a search was read as, to show under the box: "Up to $30", "Open Saturday". Nothing when it was only words. */
export function understoodText(u: Understood, category: (c: string) => string): string[] {
  return [u.category && category(u.category), u.maxCents != null && t("Up to {price}", { price: `$${u.maxCents / 100}` }), u.today && t("Open today"), u.day && t("Open {day}", { day: lang() === "en" ? dayName(u.day) : dayName(u.day).toLowerCase() }), u.near && t("Near me"),
    u.place === "mobile" ? t("Comes to you") : u.place === "studio" ? t("Private studio") : "", u.language && t("Speaks {list}", { list: t(u.language) }), u.sort === "rating" ? t("Best rated first") : u.sort === "price" ? t("Lowest price first") : ""].filter((x): x is string => Boolean(x));
}

/* ───────── A first draft ───────── */
export interface Facts { name: string; years: number | null; city: string | null; place: PlaceType | null; shop: string | null; specialties: string[]; languages: string[]; miles: number | null }
export const factsOf = (b: Pick<MyBarber, "years" | "city" | "place" | "shopName" | "specialties" | "travelMiles">, me: { name: string; languages: string[] }, specialty: (k: string) => string): Facts =>
  ({ name: me.name, years: b.years, city: b.city, place: b.place, shop: b.shopName, specialties: b.specialties.map(specialty), languages: me.languages.map((l) => t(l)), miles: b.travelMiles });
const join = (l: string[]) => (l.length < 2 ? l.join("") : t("{list} and {last}", { list: l.slice(0, -1).join(", "), last: l[l.length - 1] }));
const low = (l: string[]) => l.map((x) => (/^(Afro|Apple)/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1)));
/** What they typed, as the end of a sentence. */
const said = (s: string) => s.trim().replace(/[.!\s]+$/, "").slice(0, 160);
const pick = <T,>(l: T[], n: number): T => l[((n % l.length) + l.length) % l.length];

/** A biography from what the barber already filled in and a few words of theirs. Each `n` is another version. Only facts they gave. */
export function draftBio(f: Facts, words: string, n = 0): string {
  const list = join(low(f.specialties.slice(0, 3))), v = { list, city: f.city ?? "", n: f.years ?? 0, shop: f.shop ?? "" }, w = said(words);
  const open = f.years && f.city ? pick([t("I've been cutting for {n} years, and my chair is in {city}.", v), t("{n} years cutting hair in {city}.", v), t("Based in {city}, with {n} years behind the chair.", v)], n)
    : f.city ? pick([t("I cut hair in {city}.", v), t("My chair is in {city}.", v)], n) : pick([t("I take my time with every cut."), t("Every cut gets my full attention.")], n);
  const known = list ? pick([t("I'm known for {list}.", v), t("Come to me for {list}.", v), t("My specialties are {list}.", v)], n) : "";
  const own = w ? pick([t("What matters to me: {words}.", { words: w }), t("What you can count on: {words}.", { words: w })], n) : "";
  const where = f.place === "mobile" ? t("I come to you, so you never have to wait in a shop.") : f.place === "studio" ? t("It's a private studio: one client at a time, no waiting.") : f.shop ? t("Find me at {shop}.", v) : "";
  const speaks = f.languages.length > 1 ? t("I speak {list}.", { list: join(f.languages) }) : "";
  const close = pick([t("Pick a time and come through."), t("New clients are always welcome."), t("Bring a photo of the cut you want, and we'll work from there.")], n);
  return [open, known, own, where, speaks, close].filter(Boolean).join(" ").slice(0, 600);
}
/** A line or two for a service. */
export function draftService(name: string, category: Category, length: string, words: string, n = 0): string {
  const w = said(words), v = { name, length };
  const what: Record<Category, string[]> = {
    haircuts: [t("A full cut, shaped to your head and finished with a clean neckline."), t("We talk about the look first, then I cut, blend and clean up the edges.")],
    beard: [t("Your beard trimmed, shaped and lined up so it grows in even."), t("A clean shape for your beard, with sharp cheeks and neckline.")],
    lineups: [t("Crisp edges at the front, temples and neckline, following your natural hairline."), t("A quick clean-up that keeps your cut looking fresh between visits.")],
    color: [t("We agree on the shade first, then I apply it evenly and rinse."), t("Color matched to your hair and beard, with a natural finish.")],
    braids: [t("Neat parts and even tension, made to last and easy on your scalp."), t("Clean parts, done with care for your hair and scalp.")],
    treatments: [t("Time to relax: clean, treated and refreshed."), t("Care for your hair and skin that you notice right away.")],
    packages: [t("Everything in one visit, so you walk out ready."), t("The full look in one appointment, start to finish.")],
    other: [t("Tell me what you need in the note, and we'll plan it together.")],
  };
  return [pick(what[category], n), w ? t("Includes {words}.", { words: w }) : "", t("Takes about {length}.", v)].filter(Boolean).join(" ").slice(0, 300);
}
/** Words for a flyer, a post or a sign in Studio. */
export function draftPromo(f: Facts, words: string, n = 0): string {
  const w = said(words), v = { words: w, city: f.city ?? "", list: join(low(f.specialties.slice(0, 2))) };
  if (w) return pick([t("{words}. Pick your time online and skip the wait.", v), t("{words}. Book in a minute, right from your phone.", v)], n);
  return pick([f.city ? t("Taking new clients in {city}. Pick your time online and skip the wait.", v) : t("Taking new clients. Pick your time online and skip the wait."),
    ...(v.list ? [t("Clean {list}, on your schedule. Book in a minute.", v)] : []), t("No calls, no waiting around. See my open times and book yours.")], n);
}

/* ───────── Answers to pick from ───────── */
const ASKS = {
  thanks: /\b(thanks?|thank you|thx|merci|gracias)\b/, late: /\b(late|traffic|running behind|retard|bouchons?|tarde|trafico|retrasad[oa])\b/, price: /(\bhow much\b|\bprices?\b|\bcost|\bcharge|\bcombien\b|\bprix\b|\btarifs?\b|\bcuanto\b|\bprecios?\b|\bcobras\b)/,
  where: /(\bwhere\b|\baddress\b|\blocated\b|\blocation\b|\bparking\b|\bou (?:es|est|se)\b|\badresse\b|\bdonde\b|\bdireccion\b|\bubicad[oa]\b)/,
  time: /(\bavailab|\bopenings?\b|\bfree\b|\btoday\b|\btomorrow\b|\bthis week\b|\bbook\b|\bappointments?\b|\bdispo|\brendez|\baujourd|\bdemain\b|\bdisponib|\bhoy\b|\bmanana\b|\bcitas?\b|\breserv|\btime\b|\bespacio\b)/,
  style: /(\bdo you do\b|\bcan you do\b|\bthis style\b|\bthis cut\b|\bkids?\b|\bbeards?\b|\bbraids?\b|\bfais|\bfaites|\bstyle\b|\benfants?\b|\bhaces\b|\bcortas\b|\bninos?\b|\bestilo\b)/,
};
/** Up to three short answers to their last message. `barber`: the reader is the barber, with their own booking link and next opening. */
export function replyIdeas(last: string, me: { barber: boolean; link?: string; next?: string | null; tz?: string }): string[] {
  const s = plain(last), link = me.link ?? "", is = (k: keyof typeof ASKS) => ASKS[k].test(s);
  if (!s.trim()) return [];
  if (me.barber) {
    if (is("late")) return [t("No problem, see you soon."), t("Thanks for telling me. Can you make it within 10 minutes?"), t("I can't fit you in later today. Do you want to move it?")];
    if (is("price")) return [link ? t("My prices are on my page: {link}", { link }) : t("My prices are on my page."), t("What cut are you thinking of?")];
    if (is("where")) return [t("The address is on my page, with directions."), t("You get the address as soon as your appointment is confirmed.")];
    if (is("time")) return [...(me.next && me.tz ? [t("My next opening is {when}.", { when: whenText(me.next, me.tz, lang(), true) })] : []), link ? t("You can see my open times and book here: {link}", { link }) : t("You can see my open times on my page."), t("What day works for you?")];
    if (is("style")) return [t("Yes, I do. Send me a photo of what you want."), link ? t("Yes. Pick a time here: {link}", { link }) : t("Yes. Pick a time on my page."), t("Not that one, sorry.")];
    if (is("thanks")) return [t("You're welcome!"), t("Any time. See you next time!")];
    return [t("Got it, thanks."), t("Let me check and get back to you."), t("Can you send me a photo?")];
  }
  if (is("thanks")) return [t("You're welcome!"), t("See you then!")];
  if (/\b(photo|picture|pic|foto|imagen|image)\b/.test(s)) return [t("I'll add a photo when I book."), t("One moment, I'll find one.")];
  if (/\?/.test(last)) return [t("Yes, that works for me."), t("No, sorry."), t("Can we do another time?")];
  return [t("Great, thanks!"), t("See you then!"), t("How much would it be?")];
}
/** Something to say first, before there's a conversation. */
export const openers = () => [t("Hi! Do you have time this week?"), t("Do you do this style?"), t("Do you cut kids' hair?")];

/* ───────── What reviews agree on ───────── */
const THEMES: [string, RegExp][] = [
  ["clean fades", /\b(fades?|tapers?|degrades?|desvanecidos?|difuminados?)\b/],
  ["sharp lineups", /\b(line[- ]?ups?|edges|edge up|crisp|sharp|contours?|perfilad[oa]s?)\b/],
  ["being on time", /\b(on time|punctual|right on schedule|no wait|didn't wait|without waiting|never wait|a l'heure|ponctuel(?:le)?|sans attendre|puntual(?:es)?|a tiempo|sin esperar?)\b/],
  ["taking care with details", /\b(details?|detailed|attention|careful|precise|precision|takes? (?:his|her|their) time|took (?:his|her|their) time|minutieu(?:x|se)|soigneu(?:x|se)|prend son temps|detallista|detalles|cuidados[oa]|precis[oa])\b/],
  ["listening to what they want", /\b(listens?|listened|understood|exactly what i (?:wanted|asked)|what i asked for|ecoute|a l'ecoute|compris|escucha|escucho|entendio|justo lo que)\b/],
  ["a friendly welcome", /\b(friendly|kind|nice|welcoming|professional|respectful|sympa|gentil(?:le)?|accueil|professionnel(?:le)?|amable|simpatic[oa]|profesional|atent[oa])\b/],
  ["patience with kids", /\b(my (?:son|daughter|kids?|boy)|kids?|children|toddler|mon fils|ma fille|enfants?|mi hij[oa]|ninos?)\b/],
  ["a clean place", /\b(clean (?:shop|place|studio|space|station|tools)|spotless|propre|limpio|muy limpia)\b/],
  ["good prices", /\b(good price|fair price|great price|worth|affordable|reasonable|bon prix|prix correct|abordable|buen precio|vale la pena)\b/],
];
const NOT = /\b(not|no|never|wasn't|isn't|don't|didn't|pas|jamais|sin ser|nunca|tampoco)\b(?:\s+\w+){0,2}\s*$/;
/** What at least two happy clients mention, most often first. Empty until there are enough written reviews to say something fair. */
export function reviewThemes(list: Pick<Review, "rating" | "body">[]): { name: string; n: number }[] {
  const said = list.filter((r) => r.rating >= 4 && r.body.trim().length > 8).map((r) => plain(r.body));
  if (said.length < 3) return [];
  return THEMES.map(([name, re]) => ({ name, n: said.filter((s) => { const m = re.exec(s); return m && !(name !== "being on time" && NOT.test(s.slice(0, m.index))); }).length })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 4);
}
/** "Clients mention clean fades and being on time." */
export function reviewSummary(list: Pick<Review, "rating" | "body">[]): string {
  const l = reviewThemes(list); return l.length ? t("Clients mention {list}.", { list: join(l.map((x) => t(x.name))) }) : "";
}
export const THEME_NAMES = THEMES.map(([n]) => n);

/** What a barber's page says to someone who asks about them, for the app's Apple Intelligence prompts. */
export const factLines = (f: Facts) => [`Name: ${f.name}`, f.years ? `Years cutting: ${f.years}` : "", f.city ? `City: ${f.city}` : "", f.shop ? `Shop: ${f.shop}` : "", f.place === "mobile" ? "Travels to clients" : f.place === "studio" ? "Private studio, one client at a time" : "", f.specialties.length ? `Specialties: ${f.specialties.join(", ")}` : "", f.languages.length ? `Speaks: ${f.languages.join(", ")}` : ""].filter(Boolean).join("\n");

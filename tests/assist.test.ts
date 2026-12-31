import test from "node:test";
import assert from "node:assert/strict";
import { draftBio, draftPromo, draftService, looksFor, readSearch, replyIdeas, reviewSummary, reviewThemes, type Facts } from "../lib/assist";
import { setLang } from "../lib/i18n";

const sat = new Date("2026-12-26T15:00:00Z");
const got = (q: string) => { const u = readSearch(q, sat); return Object.fromEntries(Object.entries(u).filter(([, v]) => v !== "" && v !== null && v !== false && !(Array.isArray(v) && !v.length))); };
test("a search in plain words becomes filters", () => {
  assert.deepEqual(got("fade under $30 near me Saturday"), { words: ["fade"], maxCents: 3000, day: "sat", near: true });
  assert.deepEqual(got("cheap braids in Orlando"), { words: ["orlando"], category: "braids", sort: "price" });
  assert.deepEqual(got("someone who speaks Spanish and comes to my house"), { language: "Spanish", place: "mobile" });
  assert.deepEqual(got("dégradé moins de 40 $ demain"), { words: ["degrade"], maxCents: 4000, day: "sun" });
  assert.deepEqual(got("corte para niños cerca de mí hoy"), { words: ["ninos"], near: true, today: true });
  assert.deepEqual(got("best barber near me"), { near: true, sort: "rating" });
});
test("names, shops and cities stay words", () => {
  assert.deepEqual(got("Jean Baptiste"), { words: ["jean", "baptiste"] });
  assert.deepEqual(got("orlando"), { words: ["orlando"] });
  assert.deepEqual(got("French"), { words: ["french"] });
  assert.deepEqual(got("Sunday"), { words: ["sunday"] });
  assert.deepEqual(got("Studio 54"), { words: ["studio", "54"] });
  assert.deepEqual(got("barber"), {});
  assert.deepEqual(got("Kay Coiffure, 4820 W Colonial"), { words: ["kay", "coiffure", "4820", "w", "colonial"] });
});
const f: Facts = { name: "Jean", years: 12, city: "Orlando", place: "shop", shop: "Kay Coiffure", specialties: ["Fades", "Lineups"], languages: ["English", "Spanish"], miles: null };
test("drafts only say what the barber told us, fit the box, and differ", () => {
  const a = draftBio(f, "no rushing", 0), b = draftBio(f, "no rushing", 1);
  assert.match(a, /12 years.*Orlando.*fades and lineups.*no rushing.*Kay Coiffure/s); assert.notEqual(a, b);
  const none = draftBio({ ...f, years: null, city: null, shop: null, place: null, specialties: [], languages: ["English"] }, ""); assert.ok(none.length >= 20); assert.doesNotMatch(none, /\{|undefined|null| 0 /);
  assert.ok(draftBio({ ...f, shop: "x".repeat(400) }, "y".repeat(500)).length <= 600);
  assert.match(draftService("Skin fade", "haircuts", "45 min", "hot towel."), /Includes hot towel\. Takes about 45 min\./);
  assert.match(draftPromo(f, "$5 off this week"), /^\$5 off this week\. /);
});
test("answers fit what was asked, for each side", () => {
  const me = { barber: true, link: "haircutte.com/@jb" };
  assert.match(replyIdeas("How much is a fade?", me)[0], /prices.*haircutte\.com\/@jb/); assert.match(replyIdeas("I'm stuck in traffic", me)[0], /No problem/); assert.match(replyIdeas("¿Dónde está?", me)[0], /address/);
  assert.equal(replyIdeas("   ", me).length, 0); assert.ok(replyIdeas("Can you come at 3?", { barber: false }).length > 1);
  for (const s of ["ok", "How much?", "thanks", "do you do kids"]) for (const barber of [true, false]) assert.ok(replyIdeas(s, { barber }).length <= 3);
});
const r = (body: string, rating = 5) => ({ rating, body });
test("a review summary needs three written reviews and two that agree", () => {
  assert.equal(reviewSummary([r("Clean fade!"), r("Best fade in town")]), "");
  const list = [r("Clean fade and right on time"), r("The taper was perfect, no wait"), r("Friendly guy"), r("Not a clean fade", 2)];
  assert.deepEqual(reviewThemes(list).map((x) => [x.name, x.n]), [["clean fades", 2], ["being on time", 2]]);
  assert.equal(reviewSummary(list), "Clients mention clean fades and being on time.");
  assert.equal(reviewSummary([r("He is not friendly but ok"), r("never friendly at all"), r("great cut, thank you")]), "");
});
test("nothing breaks in the other languages", () => { for (const l of ["es", "fr"] as const) { setLang(l); assert.ok(draftBio(f, "").length > 20); assert.ok(replyIdeas("merci", { barber: true }).length); } setLang("en"); });

test("a service is found in any of the three languages", () => {
  for (const w of ["degradado", "difuminado", "dégradé", "fades"]) assert.ok(looksFor("skin fade", readSearch(w).words[0]), w);
  assert.ok(looksFor("corte degradado", "fade"));
  assert.ok(looksFor("kids haircut", readSearch("niños sábado").words[0]));
  assert.ok(!looksFor("beard trim", "degradado"));
});

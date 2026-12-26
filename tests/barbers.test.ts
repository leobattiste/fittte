import test from "node:test";
import assert from "node:assert/strict";
import { calendarFile, camel, depositText, findBarbers, isUpcoming, canCancelFree, canMove, milesBetween, NO_FILTERS, type Appointment, type Barber } from "../lib/barbers";
import { addDays, clock, dayLabel, exactWhen, lengthText, moment, parts, timeOf, translate, weekday } from "../lib/i18n";

const NY = "America/New_York";
test("times are shown on the shop's clock, also when daylight saving changes", () => {
  assert.equal(timeOf("2026-12-26T15:00:00Z", NY), "10:00\u00a0AM"); assert.equal(timeOf("2026-07-04T14:00:00Z", NY), "10:00\u00a0AM");
  assert.equal(moment("2026-03-08", "09:00", NY).toISOString(), "2026-03-08T13:00:00.000Z"); assert.equal(moment("2026-03-07", "09:00", NY).toISOString(), "2026-03-07T14:00:00.000Z"); assert.equal(moment("2026-11-01", "00:00", NY).toISOString(), "2026-11-01T04:00:00.000Z");
  assert.equal(parts("2026-12-26T05:00:00Z", NY).h, 0); assert.equal(weekday("2026-12-26"), "sat"); assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
test("dates read right in all three languages", () => {
  const at = "2026-12-26T19:30:00Z";
  assert.equal(exactWhen(at, NY, "en"), "Saturday, December 26 at 2:30\u00a0PM"); assert.match(exactWhen(at, NY, "ht"), /Samdi 26 desanm/); assert.match(exactWhen(at, NY, "fr"), /Samedi 26 décembre.*14\u00a0h\u00a030/);
  assert.equal(clock(0, 0, "en"), "12:00\u00a0AM"); assert.equal(clock(12, 5, "en"), "12:05\u00a0PM"); assert.equal(lengthText(75, "en"), "1 h 15 min"); assert.equal(dayLabel(parts(Date.now(), NY).date, NY, "en"), "Today");
});
test("fills blanks, and shows English when a translation is missing", () => { assert.equal(translate("ht", "zz {n} zz", { n: 3 }), "zz 3 zz"); });
const barber = (o: Partial<Barber>): Barber => ({ id: "1", name: "Jean Baptiste", username: "jb", avatarUrl: null, coverUrl: null, status: "live", place: "shop", travelMiles: null, specialties: ["fades"], shopName: "Kay Coiffure", address: null, city: "Orlando", state: "FL", lat: null, lng: null, timezone: NY, years: 1, languages: ["Haitian Creole"], instant: true, cancelHours: 24, fromCents: 3000, categories: ["haircuts"], rating: null, reviews: 0, miles: null, next: null, saved: false, ...o });
test("search ignores accents and case, and filters combine", () => {
  const l = [barber({ id: "a", name: "Hervé Désir", next: "2026-12-26T15:00:00Z", miles: 9, rating: 4 }), barber({ id: "b", fromCents: 5000, city: "Kissimmee", miles: 2, next: "2026-12-28T15:00:00Z", rating: 5 })], ids = (f: object) => findBarbers(l, { ...NO_FILTERS, ...f }, new Date("2026-12-26T14:00:00Z")).map((b) => b.id).join("");
  assert.equal(ids({ q: "herve desir" }), "a"); assert.equal(ids({ q: "orlando, haircuts" }), "a"); assert.equal(ids({ today: true }), "a"); assert.equal(ids({ q: "fades" }), "ab"); assert.equal(ids({ maxCents: 3000 }), "a"); assert.equal(ids({ sort: "near" }), "ba"); assert.equal(ids({ sort: "rating" }), "ba"); assert.equal(ids({ sort: "price" }), "ab"); assert.equal(ids({ category: "locs" }), "");
});
test("client and barber see the right actions around the cancelling limit", () => {
  const now = Date.parse("2026-12-26T12:00:00Z"), a = { side: "client", status: "confirmed", startsAt: "2026-12-27T13:00:00Z", endsAt: "2026-12-27T14:00:00Z", cancelHours: 24, moveHours: 2, lateMin: 15, priceCents: 3500, depositCents: 1000, deposit: "paid", services: [{ id: "s", name: "Cut, beard", priceCents: 3500, minutes: 60 }], id: "x", shop: "Kay; 1 Main", peer: { name: "Jean" } } as Appointment;
  assert.equal(canCancelFree(a, now), true); assert.equal(canCancelFree(a, now + 2 * 36e5), false); assert.equal(canCancelFree({ ...a, side: "barber" }, now + 2 * 36e5), true); assert.equal(isUpcoming(a, now + 26 * 36e5), false);
  assert.equal(canMove(a, now + 20 * 36e5), true); assert.equal(canMove(a, now + 24 * 36e5), false); assert.ok(Math.abs(milesBetween({ lat: 28.54, lng: -81.38 }, { lat: 27.95, lng: -82.46 }) - 77) < 2);
  assert.equal(depositText(a, (c) => `$${c / 100}`), "$10 deposit paid, $25 in person");
  const ics = calendarFile(a, "https://x"); assert.match(ics, /DTSTART:20261227T130000Z/); assert.match(ics, /SUMMARY:Cut\\, beard\\, Jean/);
});
test("database rows become camelCase, deeply", () => { assert.deepEqual(camel({ a_b: [{ c_d_e: 1 }], x: null }), { aB: [{ cDE: 1 }], x: null }); });

import test from "node:test";
import assert from "node:assert/strict";
import { composeNotificationEmail, EVENTS, notificationHtml, pathFor } from "../lib/notification-email";

const base = { amount_cents: 1000, thread_id: null, name: "Leo", actor: "Jean", kind: "booking" };
const body = (e: string) => `${e}|Haircut|a1|2026-12-26T15:00:00Z|America/New_York`;

test("appointment emails say what, who and when on the shop's clock, and open the right page", () => {
  const booked = composeNotificationEmail({ ...base, body: body("booked") })!;
  assert.equal(booked.subject, "Jean booked you"); assert.match(booked.text, /Haircut, Saturday, December 26 at 10:00\u00a0AM/); assert.match(booked.link, /\/dashboard\?a=a1$/);
  const conf = composeNotificationEmail({ ...base, body: body("confirmed") })!;
  assert.match(conf.text, /\$10 deposit is paid/); assert.match(conf.link, /\/appointments\?a=a1$/);
  assert.equal(composeNotificationEmail({ ...base, body: "weird|x|y" }), null);
});
test("every event fills all its blanks, in every language", () => {
  for (const lang of ["en", "ht", "fr"]) for (const e of Object.keys(EVENTS)) { const m = composeNotificationEmail({ ...base, body: body(e), lang })!; assert.doesNotMatch(m.subject + m.text, /[{}]|undefined/, `${lang} ${e}`); }
});
test("messages never include the message text", () => {
  const m = composeNotificationEmail({ ...base, kind: "message", body: "secret", thread_id: "t1" })!;
  assert.doesNotMatch(m.text + m.subject, /secret/); assert.match(m.link, /messages\/t1$/);
});
test("admin and application events go to their pages; HTML escapes names", () => {
  assert.equal(pathFor("application", ""), "/admin"); assert.equal(pathFor("approved", ""), "/apply"); assert.equal(pathFor("requested", "x"), "/dashboard?a=x");
  assert.match(notificationHtml("<b>x</b>", "hi", "https://x"), /&lt;b&gt;x&lt;\/b&gt;/);
});

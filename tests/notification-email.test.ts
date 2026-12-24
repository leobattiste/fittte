import test from "node:test";
import assert from "node:assert/strict";
import { composeNotificationEmail, notificationHtml } from "../lib/notification-email";

const base = { amount_cents: null, thread_id: null, name: "Leo", actor: "Ana" };

test("booking emails link to the booking and say what happened", () => {
  const req = composeNotificationEmail({ ...base, kind: "booking", body: "requested|Running|b1" })!;
  assert.equal(req.subject, "New booking request from Ana");
  assert.match(req.link, /\/dashboard$/);
  const paid = composeNotificationEmail({ ...base, kind: "booking", body: "paid|Running|b1", amount_cents: 3750 })!;
  assert.match(paid.text, /\$37\.50/);
  assert.match(paid.link, /bookings\?b=b1$/);
  assert.equal(composeNotificationEmail({ ...base, kind: "booking", body: "weird|x|y" }), null);
});

test("messages never include the message text; follows are not emailed", () => {
  const m = composeNotificationEmail({ ...base, kind: "message", body: "secret plans", thread_id: "t1" })!;
  assert.doesNotMatch(m.text + m.subject, /secret/);
  assert.match(m.link, /messages\/t1$/);
  assert.equal(composeNotificationEmail({ ...base, kind: "follow", body: null }), null);
});

test("a report tells the admin who and why, and opens Admin", () => {
  const m = composeNotificationEmail({ ...base, kind: "report", body: "Harassment|Ana" })!;
  assert.match(m.subject, /Harassment/); assert.match(m.text, /Ana/); assert.match(m.link, /\/admin$/);
});

test("email HTML escapes names", () => {
  assert.match(notificationHtml("<b>x</b>", "hi", "https://www.fittte.com"), /&lt;b&gt;x&lt;\/b&gt;/);
});

test("every booking status the database can send has an email", () => {
  for (const status of ["requested", "accepted", "declined", "paid", "completed", "cancelled", "refunded", "charge_failed", "cancelled_refunded", "refund_sent", "expired", "disputed", "dispute_won", "dispute_lost", "payment_returned", "partner_unavailable", "client_unavailable"]) {
    const n = composeNotificationEmail({ ...base, kind: "booking", body: `${status}|Running|b1`, amount_cents: null });
    assert.ok(n?.subject && n.text, status);
    assert.doesNotMatch(n.text, /undefined|null|\s{2,}/, status);
  }
});

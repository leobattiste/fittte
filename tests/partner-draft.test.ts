import test from "node:test";
import assert from "node:assert/strict";
import { draftProblems, emptyDraft, normalizeDraft, stripeFee, sectionOf, type PartnerDraft } from "../lib/partner-draft";

const now = new Date("2026-12-19T12:00:00");
const good = (): PartnerDraft => ({
  personal: { fullName: "Test Partner", birthdate: "1995-04-02", gender: "male", city: "Orlando", state: "FL", lat: 28.54, lng: -81.38, phone: "(407) 555-0134" },
  profile: { avatarUrl: "https://example.com/a.jpg", photos: [], bio: "I lift four mornings a week and love helping people stay consistent.", languages: ["English"], experience: "intermediate", intensity: "moderate", goals: [] },
  activities: ["Weightlifting", "Running"], services: ["companionship"],
  availability: { days: ["mon"], hours: { mon: { from: "07:00", to: "10:00" } }, note: "", environments: ["gym"], city: "Orlando", state: "FL", lat: 28.54, lng: -81.38, radiusMiles: 10 },
  pricing: { rateCents: 2500, minHours: 1.5, noticeHours: 12, weekly: true },
});

test("a complete draft has no problems, and an empty one lists every required field (same keys as the database)", () => {
  assert.deepEqual(draftProblems(good(), now), []);
  assert.deepEqual(draftProblems(emptyDraft(), now), [
    "personal.fullName", "personal.birthdate", "personal.gender", "personal.location", "personal.phone",
    "profile.avatar", "profile.bio", "profile.languages", "profile.experience", "profile.intensity",
    "activities", "services", "availability.days", "availability.environments", "availability.area", "pricing.rate",
  ]);
});

test("validation matches the server: age, name, phone, categories, hours and rate limits", () => {
  const d = good();
  assert.deepEqual(draftProblems({ ...d, personal: { ...d.personal, birthdate: "2008-12-20" } }, now), ["personal.birthdate"]); // 17, turns 18 tomorrow
  assert.deepEqual(draftProblems({ ...d, personal: { ...d.personal, birthdate: "2008-12-19" } }, now), []); // 18 today
  assert.deepEqual(draftProblems({ ...d, personal: { ...d.personal, birthdate: "2001-02-30" } }, now), ["personal.birthdate"]);
  assert.deepEqual(draftProblems({ ...d, personal: { ...d.personal, fullName: "Madonna" } }, now), ["personal.fullName"]);
  assert.deepEqual(draftProblems({ ...d, personal: { ...d.personal, phone: "555-0134" } }, now), ["personal.phone"]);
  assert.deepEqual(draftProblems({ ...d, activities: ["Weightlifting", "Running", "Yoga", "Boxing"] }, now), ["activities"]);
  assert.deepEqual(draftProblems({ ...d, activities: ["Underwater basket weaving"] }, now), ["activities"]);
  assert.deepEqual(draftProblems({ ...d, availability: { ...d.availability, hours: { mon: { from: "10:00", to: "09:00" } } } }, now), ["availability.hours"]);
  assert.deepEqual(draftProblems({ ...d, pricing: { ...d.pricing, rateCents: 499 } }, now), ["pricing.rate"]);
  assert.deepEqual(draftProblems({ ...d, pricing: { ...d.pricing, rateCents: 100001 } }, now), ["pricing.rate"]);
  assert.deepEqual(draftProblems({ ...d, pricing: { ...d.pricing, minHours: 4, noticeHours: 3 } }, now), ["pricing.minHours", "pricing.notice"]);
  assert.deepEqual(draftProblems({ ...d, profile: { ...d.profile, bio: "Too short." } }, now), ["profile.bio"]);
});

test("photos must be uploaded (https); preview mode may keep device photos", () => {
  const d = good();
  const local = { ...d, profile: { ...d.profile, avatarUrl: "data:image/jpeg;base64,AAAA" } };
  assert.deepEqual(draftProblems(local, now), ["profile.avatar"]);
  assert.deepEqual(draftProblems(local, now, { allowDataUrls: true }), []);
  assert.deepEqual(draftProblems({ ...d, profile: { ...d.profile, avatarUrl: "http://example.com/a.jpg" } }, now), ["profile.avatar"]);
});

test("old or damaged drafts load with every field present and at most 6 photos", () => {
  const d = normalizeDraft({ personal: { fullName: "A B" }, profile: { photos: Array(9).fill("https://x/y.jpg"), languages: "English" }, activities: "nope", pricing: null });
  assert.equal(d.personal.fullName, "A B");
  assert.equal(d.personal.phone, "");
  assert.equal(d.profile.photos.length, 6);
  assert.deepEqual(d.profile.languages, []);
  assert.deepEqual(d.activities, []);
  assert.equal(d.pricing.minHours, 1);
  assert.deepEqual(normalizeDraft(null), emptyDraft());
});

test("Stripe fee math: 2.9% + 30¢ domestic, 4.4% + 30¢ international, nothing for fittte", () => {
  assert.deepEqual(stripeFee(2500), { feeCents: 103, netCents: 2397 });
  assert.deepEqual(stripeFee(3750), { feeCents: 139, netCents: 3611 });
  assert.deepEqual(stripeFee(2500, true), { feeCents: 140, netCents: 2360 });
});

test("problems map to their tabs", () => {
  assert.equal(sectionOf("personal.phone"), "personal");
  assert.equal(sectionOf("activities"), "activities");
  assert.equal(sectionOf("payouts"), "payouts");
});

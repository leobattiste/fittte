"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { useApp } from "@/lib/store";
import { Button, Segmented, Sheet } from "@/components/ui";
import { ENVIRONMENTS, EXPERIENCE, FLAGGED_ACTIVITIES, GOALS, INTENSITY, labelOf, METHOD_LABEL, RULES, SAFETY_WARNING, type Method } from "@/lib/companions-catalog";
import { NOTICE_HOURS, SERVICE_LABEL, type Service } from "@/lib/partner-draft";
import { DAYS, HOUR_OPTIONS, availabilityLabel, dollarsPerHour, groupActivities, listGallery, methodsOf, removeGalleryPhoto, type CompanionDetail, type GalleryPhoto } from "@/lib/companions";
import { requestBooking, totalFor } from "@/lib/bookings-api";
import { dollars } from "@/lib/format";
import { X } from "@/components/hi";

/** The Activities tab on a partner's profile: what they do, how they meet, rates, availability, area and reviews. */
export function CompanionTab({ c, mine, onBook }: { c: CompanionDetail; mine: boolean; onBook: () => void }) {
  const groups = groupActivities(c.activities);
  const where = c.rates.in_person != null && c.city ? `${[c.city, c.state].filter(Boolean).join(", ")}, within ${c.radiusMiles} miles` : null;
  return (
    <div className="mt-6 space-y-7 px-4">
      {mine && c.status !== "active" && (
        <p className="rounded-[20px] border border-line p-4 text-body">Your partner profile is {c.status === "paused" ? "paused" : "a draft"}, so only you can see this. <Link href="/dashboard/companion" className="underline underline-offset-4">Edit it in Dashboard</Link>.</p>
      )}
      <section aria-label="Activities">
        <h2 className="mb-3 text-headline">Activities</h2>
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.category.slug}>
              <h3 className="text-subhead text-charcoal-60">{g.category.name}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">{g.activities.map((a) => <li key={a} className="inline-flex h-9 items-center rounded-full border border-line px-3 text-subhead">{a}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>

      {(c.experience || c.intensity || c.environments.length > 0 || c.goals.length > 0) && (
        <section aria-label="About this partner">
          <h2 className="mb-3 text-headline">Fitness style</h2>
          <dl className="divide-y divide-line rounded-[20px] border border-line">
            {([["Experience", labelOf(EXPERIENCE, c.experience)], ["Intensity", labelOf(INTENSITY, c.intensity)],
              ["Works out at", c.environments.map((e) => labelOf(ENVIRONMENTS, e)).join(", ")], ["Goals", c.goals.map((g) => labelOf(GOALS, g)).join(", ")]] as [string, string | null][])
              .filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex min-h-[46px] items-center justify-between gap-3 px-4 py-2"><dt className="text-body text-charcoal-60">{k}</dt><dd className="text-right text-body">{v}</dd></div>)}
          </dl>
        </section>
      )}

      {c.services.length > 0 && (
        <section aria-label="Services">
          <h2 className="mb-3 text-headline">Book {c.person.name.split(" ")[0] || "them"} for</h2>
          <ul className="flex flex-wrap gap-2">{c.services.map((x) => <li key={x} className="inline-flex h-9 items-center rounded-full border border-line px-3 text-subhead">{SERVICE_LABEL[x as Service] ?? x}</li>)}</ul>
        </section>
      )}

      <section aria-label="Rates">
        <h2 className="mb-3 text-headline">Rates</h2>
        <dl className="divide-y divide-line rounded-[20px] border border-line">
          {methodsOf(c.rates).map((m) => (
            <div key={m} className="flex min-h-[46px] items-center justify-between px-4"><dt className="text-body">{METHOD_LABEL[m]}</dt><dd className="text-body font-semibold">{dollarsPerHour(c.rates[m]!)}</dd></div>
          ))}
          <div className="flex min-h-[46px] items-center justify-between gap-3 px-4"><dt className="text-body text-charcoal-60">Minimum booking</dt><dd className="text-body">{c.minHours} {c.minHours === 1 ? "hour" : "hours"}</dd></div>
          <div className="flex min-h-[46px] items-center justify-between gap-3 px-4"><dt className="text-body text-charcoal-60">Notice needed</dt><dd className="text-body">{noticeLabel(c.noticeHours)}</dd></div>
        </dl>
      </section>

      <section aria-label="When and where">
        <h2 className="mb-3 text-headline">When and where</h2>
        <p className="text-body">{availabilityLabel(c.availability)}{c.availability.note ? `. ${c.availability.note}` : ""}</p>
        {where && <p className="mt-1 text-body text-charcoal-60">In person in {where}</p>}
      </section>

      {!mine && <Button className="w-full sm:w-fit sm:px-8" onClick={onBook}>Book {c.person.name.split(" ")[0]}</Button>}

      <Gallery userId={c.userId} name={c.person.name} mine={mine} />

      <section aria-label="Reviews">
        <h2 className="mb-3 text-headline">Reviews{c.reviews ? ` · ★ ${c.rating?.toFixed(1)} (${c.reviews})` : ""}</h2>
        {c.reviewList.length ? (
          <ul className="space-y-2.5">{c.reviewList.map((r, i) => (
            <li key={i} className="rounded-[20px] border border-line p-4">
              <p className="text-body"><span className="font-semibold">{r.author}</span> <span className="text-charcoal-60">· {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} · {new Date(r.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</span></p>
              {r.body && <p className="mt-1 text-body text-charcoal-60">{r.body}</p>}
            </li>
          ))}</ul>
        ) : <p className="text-subhead text-charcoal-60">No reviews yet.</p>}
      </section>
    </div>
  );
}

/** The partner's own photos from their application. Hidden when there are none or the profile is private. */
function Gallery({ userId, name, mine }: { userId: string; name: string; mine: boolean }) {
  const { showToast } = useApp();
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  useEffect(() => { listGallery(userId).then(setPhotos).catch(() => setPhotos([])); }, [userId]);
  if (!photos.length) return null;
  const remove = async (id: string) => {
    if (!confirm("Remove this photo from your profile?")) return;
    try { await removeGalleryPhoto(id); setPhotos((l) => l.filter((x) => x.id !== id)); showToast("Photo removed"); }
    catch (e) { showToast((e as Error).message); }
  };
  return (
    <section aria-label="Photos">
      <h2 className="mb-3 text-headline">Photos</h2>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{photos.map((x, i) => (
        <li key={x.id} className="relative aspect-[4/5] overflow-hidden rounded-[14px] bg-cream-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={x.url} alt={`${name}, photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
          {mine && <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => void remove(x.id)}
            className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full border border-line bg-white"><X className="h-4 w-4" strokeWidth={2.4} /></button>}
        </li>
      ))}</ul>
    </section>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const possessive = (t: string) => (t.endsWith("s") ? `${t}'` : `${t}'s`);
const noticeLabel = (h: number) => NOTICE_HOURS.find((n) => n.value === h)?.label ?? `${h} ${h === 1 ? "hour" : "hours"}`;
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Book an activity: pick it, how to meet, when, how long, and one time or weekly. */
export function BookingSheet({ c, open, onClose }: { c: CompanionDetail; open: boolean; onClose: () => void }) {
  const { me, signedIn, requireAccount, showToast } = useApp();
  const router = useRouter();
  const methods = methodsOf(c.rates);
  const tomorrow = isoDate(new Date(Date.now() + Math.max(864e5, (Math.max(c.noticeHours || 1, 1) + 1) * 3600e3)));
  // Same-day bookings are fine when the partner's notice allows it. Bookings open 6 months ahead.
  const earliest = isoDate(new Date(Date.now() + Math.max(c.noticeHours || 1, 1) * 3600e3)), last = isoDate(new Date(Date.now() + 179 * 864e5));
  const [activity, setActivity] = useState(c.activities[0] ?? "");
  const [method] = useState<Method>(methods[0] ?? "in_person");
  const [date, setDate] = useState(tomorrow);
  const [time, setTime] = useState("10:00");
  const hourOptions = [1, 1.5, 2, 2.5, 3, 4, 5, 6].filter((h) => h >= (c.minHours || 1));
  const [hours, setHours] = useState(hourOptions[0] ?? 1);
  const notice = Math.max(c.noticeHours || 1, 1);
  const [weekly, setWeekly] = useState(false);
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);

  const rate = c.rates[method] ?? 0;
  const total = totalFor(rate, hours);
  const flagged = FLAGGED_ACTIVITIES.has(activity);
  const startsAt = useMemo(() => new Date(`${date}T${time}:00`), [date, time]);
  const weekday = DAYS[(startsAt.getDay() + 6) % 7];
  const validDate = !Number.isNaN(startsAt.getTime());
  const offDay = validDate && c.availability.days.length > 0 && !c.availability.days.includes(weekday);
  const usual = c.availability.hours[weekday];
  const endTime = validDate ? new Date(startsAt.getTime() + hours * 3600e3) : startsAt;
  const ends = endTime.getDate() !== startsAt.getDate() ? "24:00" : `${pad(endTime.getHours())}:${pad(endTime.getMinutes())}`;
  const offHours = validDate && !offDay && Boolean(usual) && (time < usual!.from || ends > usual!.to);

  const submit = async () => {
    if (!signedIn) { requireAccount(); return; }
    if (!activity) { showToast("Pick a workout"); return; }
    if (!validDate) { showToast("Pick a date"); return; }
    if (startsAt.getTime() < Date.now() + notice * 3600e3) { showToast(`${c.person.name.split(" ")[0] || "This partner"} needs at least ${possessive(noticeLabel(notice))} notice`); return; }
    if (method === "in_person" && !location.trim()) { showToast("Add a public place to meet"); return; }
    if (flagged && !understood) { showToast("Read and confirm the safety note"); return; }
    setBusy(true);
    try {
      const id = await requestBooking(c, { id: me.id }, { activity, method, startsAt: startsAt.toISOString(), hours, location: method === "in_person" ? location : "", note, weekly });
      showToast("Request sent");
      onClose();
      router.push(`/bookings?b=${id}`);
    } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };

  const field = "h-[46px] w-full min-w-0 appearance-none rounded-full border border-line bg-transparent px-4 text-body focus:outline-none";
  return (
    <Sheet open={open} onClose={onClose} title={`Book ${c.person.name.split(" ")[0]}`} detent="large">
      <div className="space-y-5 px-4 pb-[calc(20px+var(--safe-bottom))] pt-1">
        <label className="block"><span className="mb-2 block text-headline">Workout</span>
          <select value={activity} onChange={(e) => { setActivity(e.target.value); setUnderstood(false); }} className={field}>
            {groupActivities(c.activities).map((g) => <optgroup key={g.category.slug} label={g.category.name}>{g.activities.map((a) => <option key={a} value={a}>{a}</option>)}</optgroup>)}
          </select>
        </label>

        <p className="text-subhead text-charcoal-60">In person · {dollarsPerHour(rate)}</p>

        <div className="grid grid-cols-2 gap-2">
          <label className="block"><span className="mb-2 block text-headline">Date</span>
            <input type="date" min={earliest} max={last} value={date} onChange={(e) => setDate(e.target.value)} className={field} /></label>
          <label className="block"><span className="mb-2 block text-headline">Time</span>
            <select value={time} onChange={(e) => setTime(e.target.value)} className={field}>{HOUR_OPTIONS.slice(0, -1).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        </div>
        <p className={clsx("-mt-3 text-subhead", offDay || offHours ? "text-[#B54708]" : "text-charcoal-60")}>{offDay ? "Outside their usual days. Ask in Messages first. " : offHours ? "Outside their usual hours. Ask in Messages first. " : ""}Usually: {availabilityLabel(c.availability)}</p>

        <label className="block"><span className="mb-2 block text-headline">How long</span>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={field}>
            {hourOptions.map((h) => <option key={h} value={h}>{h} {h === 1 ? "hour" : "hours"}</option>)}
          </select></label>

        {c.recurring && (
          <div><span className="mb-2 block text-headline">How often</span>
            <div className="row-card"><Segmented<"once" | "weekly"> options={[{ value: "once", label: "One time" }, { value: "weekly", label: "Every week" }]} value={weekly ? "weekly" : "once"} onChange={(v) => setWeekly(v === "weekly")} /></div>
            {weekly && <p className="mt-2 text-subhead text-charcoal-60">Same day and time each week. You pay the first session once they accept; after that your card is charged 1 to 2 days before each session. Either of you can stop anytime.</p>}
          </div>
        )}

        {method === "in_person" && (
          <label className="block"><span className="mb-2 block text-headline">Where to meet</span>
            <input value={location} onChange={(e) => setLocation(e.target.value.slice(0, 200))} placeholder="Your gym, or a park or track" className={field} /></label>
        )}
        <label className="block"><span className="mb-2 block text-headline">Note</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 1000))} rows={3} placeholder="Your goals, experience level, what you want to work on"
            className="w-full resize-none rounded-[20px] border border-line p-4 text-body focus:outline-none" /></label>

        {flagged && (
          <div className="rounded-[20px] border border-[#F79009] bg-[#FFFAEB] p-4">
            <p className="text-headline">Safety note</p>
            <p className="mt-1 text-body">{SAFETY_WARNING}</p>
            <label className="mt-3 flex items-start gap-3 text-body"><input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-1 h-5 w-5 accent-black" />I understand and will follow these steps.</label>
          </div>
        )}

        <ul className="space-y-1 text-subhead text-charcoal-60">{RULES.slice(0, 3).map((r) => <li key={r}>{r}</li>)}</ul>

        <div className="flex items-center justify-between border-t border-line pt-4">
          <span className="text-body">{hours} × {dollarsPerHour(rate)}{weekly ? " each week" : ""}</span>
          <span className="text-headline font-semibold">{dollars(total)}</span>
        </div>
        <Button className="w-full" disabled={busy} onClick={submit}>{busy ? "Sending…" : signedIn ? "Request to book" : "Sign in to book"}</Button>
        <p className="text-center text-subhead text-charcoal-60">You only pay once {c.person.name.split(" ")[0]} accepts.</p>
      </div>
    </Sheet>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { Button, Group, Switch } from "./ui";
import { Camera, ChevronRight, Plus, X } from "./hi";
import { LocationInput } from "./location";
import { Tabs, TabPanel } from "./tabs";
import { StripePayouts } from "./stripe-payouts";
import { InAppCheckout, type CheckoutSession } from "./in-app-checkout";
import { postApi, useIdentityCheck } from "./identity-check";
import { ACTIVITY_CATEGORIES, ENVIRONMENTS, EXPERIENCE, FLAGGED_ACTIVITIES, GOALS, INTENSITY, LANGUAGES, MAX_CATEGORIES, RULES, SAFETY_WARNING } from "@/lib/companions-catalog";
import { DAYS, DAY_NAME, HOUR_OPTIONS, type Day, type DayHours } from "@/lib/companions";
import {
  APPLICATION_GENDERS, BIO_MAX, BIO_MIN, MAX_PHOTOS, MIN_HOURS, NOTICE_HOURS, PROBLEM_TEXT, RADIUS_MILES, SECTIONS, SERVICES,
  demoPayFee, draftProblems, emptyDraft, isPreview, loadApplication, saveApplication, sectionOf, stripeFee, submitApplication,
  type ApplicationState, type PartnerDraft, type Section,
} from "@/lib/partner-draft";

const FEE = "$39";
const DEFAULT_HOURS: DayHours = { from: "10:00", to: "18:00" };
type Tab = Section | "submit";
type SaveState = "idle" | "pending" | "saving" | "saved" | "error";
interface PayoutStatus { platformManaged?: boolean; connected: boolean; complete: boolean }

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const maxBirthdate = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 18); return d.toISOString().slice(0, 10); };
const chip = (on: boolean) => clsx("pressable inline-flex h-[40px] items-center rounded-full border px-4 text-body", on ? "border-forest bg-forest text-cream" : "border-line");
const card = "row-card divide-y divide-line overflow-hidden rounded-[20px] border border-line";
const pill = "row-card flex h-[46px] items-center gap-3 rounded-full border border-line px-4";

async function token() { return (await getSupabase()?.auth.getSession())?.data.session?.access_token ?? ""; }

/**
 * Become a partner: the whole application in tabs, saved to the account as a draft while you type.
 * Tabs open freely; Submit opens once every required section is done. Paying the fee submits the
 * application, and only then does the profile appear on Partners.
 */
export function PartnerApplication() {
  const { me, refresh, showToast, uploadPhoto, markApplicationStarted, connectPayouts } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const preview = isPreview();

  const [app, setApp] = useState<ApplicationState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<PartnerDraft | null>(null);
  const [tab, setTab] = useState<Tab>("personal");
  const [save, setSave] = useState<SaveState>("idle");
  const [payouts, setPayouts] = useState<PayoutStatus | null>(null);
  const statusRequest = useRef(0);
  const [payoutError, setPayoutError] = useState("");
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutSession | null>(null);
  const [busy, setBusy] = useState<"payouts" | "fee" | "submit" | null>(null);
  const [confirming, setConfirming] = useState(params.get("step") === "paid");

  const latest = useRef<PartnerDraft | null>(null);
  const dirty = useRef(false);
  const saving = useRef(false);
  const submitting = useRef(false);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const started = useRef(false);

  /* ── Load ── */
  const load = useCallback(async () => {
    try {
      const s = await loadApplication();
      setApp(s); setLoadError(null);
      started.current = s.started;
      if (s.started) markApplicationStarted();
      if (!latest.current) {
        // A new application starts from what's already on the profile.
        const d = s.started ? s.draft : { ...s.draft, ...prefill(s.draft) };
        latest.current = d; setDraft(d);
      }
      return s;
    } catch (e) { setLoadError((e as Error).message); return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function prefill(d: PartnerDraft): Partial<PartnerDraft> {
    const e = emptyDraft();
    return {
      personal: { ...d.personal, fullName: d.personal.fullName || (me.name.trim().includes(" ") ? me.name.trim() : "") },
      profile: { ...d.profile, avatarUrl: d.profile.avatarUrl ?? (me.avatarUrl?.startsWith("https://") || (preview && me.avatarUrl) ? me.avatarUrl : null), bio: d.profile.bio || me.bio || "", languages: d.profile.languages.length ? d.profile.languages : me.languages ?? e.profile.languages },
    };
  }
  useEffect(() => { void load(); }, [load]);

  /* ── Autosave: 800ms after the last change, one save at a time, retried on failure ── */
  const flush = useCallback(() => {
    chain.current = chain.current.then(async () => {
      if (!dirty.current || !latest.current) return;
      dirty.current = false;
      saving.current = true;
      setSave("saving");
      try {
        const problems = await saveApplication(latest.current);
        setApp((a) => a && { ...a, started: true, problems });
        if (!started.current) { started.current = true; markApplicationStarted(); }
        setSave(dirty.current ? "pending" : "saved");
      } catch {
        dirty.current = true;
        setSave("error");
      } finally { saving.current = false; }
    });
    return chain.current;
  }, [markApplicationStarted]);
  useEffect(() => {
    if (save !== "pending") return;
    const t = setTimeout(() => { void flush(); }, 800);
    return () => clearTimeout(t);
  }, [save, draft, flush]);
  useEffect(() => {
    if (save !== "error") return;
    const t = setTimeout(() => { void flush(); }, 5000);
    return () => clearTimeout(t);
  }, [save, flush]);
  // Save right away when the tab is hidden, and warn before leaving with unsaved changes.
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void flush(); };
    const leave = (e: BeforeUnloadEvent) => { if (dirty.current || saving.current) { void flush(); e.preventDefault(); } };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("beforeunload", leave); void flush(); };
  }, [flush]);

  const update = (fn: (d: PartnerDraft) => PartnerDraft) => {
    setDraft((d) => {
      if (!d) return d;
      const next = fn(d);
      latest.current = next; dirty.current = true;
      return next;
    });
    setSave("pending");
  };
  const set = <K extends keyof PartnerDraft>(key: K, patch: Partial<PartnerDraft[K]> | PartnerDraft[K]) =>
    update((d) => ({ ...d, [key]: Array.isArray(patch) ? patch : { ...(d[key] as object), ...(patch as object) } }));

  /* ── Payouts ── */
  const checkPayouts = useCallback(async () => {
    const request = ++statusRequest.current;
    setPayoutError("");
    if (preview) { setPayouts({ connected: Boolean(me.payouts?.connected), complete: Boolean(me.payouts?.connected) }); return; }
    if (!started.current) { setPayouts({ connected: false, complete: false }); return; }
    try {
      const res = await fetch("/api/partner/payout-status", { headers: { Authorization: `Bearer ${await token()}` } });
      const body = await res.json().catch(() => ({}));
      if (request !== statusRequest.current) return;
      if (!res.ok || typeof body.connected !== "boolean" || typeof body.complete !== "boolean" || typeof body.platformManaged !== "boolean") {
        setPayouts(null);
        setPayoutError(body.error || "Couldn't check payout status. Please try again.");
        return;
      }
      setPayouts({ platformManaged: body.platformManaged, connected: body.connected, complete: body.complete });
    } catch {
      if (request !== statusRequest.current) return;
      setPayouts(null);
      setPayoutError("Couldn't check payout status. Check your connection and retry.");
    }
  }, [preview, me.payouts?.connected]);
  useEffect(() => { if (app) void checkPayouts(); }, [app?.started, checkPayouts]); // eslint-disable-line react-hooks/exhaustive-deps

  const startPayouts = async () => {
    setBusy("payouts");
    try {
      if (preview) { await connectPayouts(); setPayouts({ connected: true, complete: true }); return; }
      if (!started.current) dirty.current = true;
      await flush();
      if (dirty.current) { showToast("Save your changes before starting direct deposit."); return; }
      if (!started.current) { showToast("Couldn't save your application. Check your connection and try again."); return; }
      const res = await fetch("/api/stripe/connect", { method: "POST", headers: { Authorization: `Bearer ${await token()}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(body.error ?? "Couldn't start payout setup. Try again."); return; }
      ++statusRequest.current;
      setPayoutError("");
      setPayoutOpen(true);
    } catch { showToast("Couldn't connect to payout setup. Try again."); }
    finally { setBusy(null); }
  };

  /* ── Fee and submission ── */
  const pollUntilDone = useCallback(async () => {
    let last: ApplicationState | null = null;
    for (let i = 0; i < 24; i++) {
      last = await load();
      if (last?.submitted || last?.feePaidTest || (last?.feePaid && last.problems.length)) break;
      await new Promise((r) => setTimeout(r, 2500));
    }
    setConfirming(false);
    if (last?.submitted) { showToast("Application submitted. Check your dashboard for listing status."); router.replace("/dashboard?tab=companion"); }
    else if (!last?.feePaid && !last?.feePaidTest) showToast("We're still confirming your payment. Check back in a minute.");
    await refresh();
  }, [load, refresh, router, showToast]);
  useEffect(() => { if (confirming && app) void pollUntilDone(); }, [confirming, !app]); // eslint-disable-line react-hooks/exhaustive-deps

  const payFee = async () => {
    if (submitting.current || confirming || checkout) return;
    submitting.current = true;
    setBusy("fee");
    try {
      await flush();
      if (dirty.current || saving.current) { showToast("Your latest changes haven’t saved. Please retry."); return; }
      if (preview) { demoPayFee(); await submitApplication(); await load(); showToast("Application submitted (preview)"); return; }
      const r = await postApi<{ clientSecret?: string; publishableKey?: string; paid?: boolean; confirming?: boolean; submitted?: boolean }>("/api/partner/fee");
      if (r.confirming) { setConfirming(true); return; }
      if (r.paid) { await load(); await refresh(); return; }
      if (r.clientSecret && r.publishableKey) setCheckout({ clientSecret: r.clientSecret, publishableKey: r.publishableKey });
    } catch (e) { showToast((e as Error).message); }
    finally { submitting.current = false; setBusy(null); }
  };
  const submit = async () => {
    if (submitting.current || confirming || checkout) return;
    submitting.current = true;
    setBusy("submit");
    try {
      await flush();
      if (dirty.current || saving.current) { showToast("Your latest changes haven’t saved. Please retry."); return; }
      const r = await submitApplication();
      if (r.submitted) { showToast("Application submitted. Check your dashboard for listing status."); await refresh(); router.push("/dashboard?tab=companion"); }
      else if (r.problems.length) { showToast(PROBLEM_TEXT[r.problems[0]] ?? "Finish every required section first"); if (r.problems[0] !== "fee") setTab(sectionOf(r.problems[0])); }
      await load();
    } catch (e) { showToast((e as Error).message); }
    finally { submitting.current = false; setBusy(null); }
  };

  /* ── Render ── */
  if (loadError && !draft) return (
    <div className="px-4 pb-10">
      <h1 className="text-largetitle font-bold">Become a partner</h1>
      <p className="mt-2 text-body text-charcoal-60" role="alert">{loadError}</p>
      <Button variant="tinted" className="mt-4" onClick={() => void load()}>Try again</Button>
    </div>
  );
  if (!draft || !app) return (
    <div className="px-4 pb-10" aria-busy="true">
      <div className="h-[41px] w-[240px] animate-pulse rounded-full bg-cream-200" />
      <div className="mt-5 h-[46px] animate-pulse rounded-full bg-cream-200" />
      <div className="mt-5 space-y-2.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-[46px] animate-pulse rounded-full bg-cream-200" />)}</div>
    </div>
  );

  const problems = draftProblems(draft, new Date(), { allowDataUrls: preview });
  const missing = (s: Section) => s === "payouts" ? (payouts?.complete ? [] : ["payouts"]) : problems.filter((p) => sectionOf(p) === s);
  const done = SECTIONS.filter((s) => missing(s.value).length === 0).length;
  const ready = done === SECTIONS.length && !payoutOpen;
  const tabs: { value: Tab; label: string; disabled?: boolean }[] = [...SECTIONS, { value: "submit", label: "Submit", disabled: !ready }];
  const go = (t: Tab) => {
    if (busy || confirming || checkout || (t === "submit" && !ready)) return;
    if (t !== "payouts") setPayoutOpen(false);
    setTab(t);
    if (t === "payouts" || t === "submit") void checkPayouts();
    window.scrollTo({ top: 0, behavior: "smooth" });
    // Keep the selected tab visible in the scrolling tab strip.
    requestAnimationFrame(() => document.getElementById(`apply-tab-${t}`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }));
  };
  const saveText = save === "saving" || save === "pending" ? "Saving…" : save === "error" ? "Couldn't save. Retrying…" : app.started ? "Draft saved" : "Your progress saves as you go";

  const next = (current: Section) => {
    const i = SECTIONS.findIndex((s) => s.value === current);
    const after: Tab = i + 1 < SECTIONS.length ? SECTIONS[i + 1].value : "submit";
    return (
      <div className="mt-8 px-4">
        <Missing items={missing(current)} />
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          {i > 0 && <Button variant="tinted" className="w-full sm:flex-1" onClick={() => go(SECTIONS[i - 1].value)}>Back</Button>}
          <Button className="w-full sm:flex-1" disabled={after === "submit" && !ready} onClick={() => go(after)}>
            {after === "submit" ? (ready ? "Review and submit" : "Finish the steps above to submit") : `Next: ${SECTIONS[i + 1].label}`}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[760px] pb-10">
      <div className="px-4">
        <h1 className="text-largetitle font-bold">{app.started ? "Partner application" : "Become a partner"}</h1>
        <p className="mt-1 text-body text-charcoal-60">Get paid to work out with people. Anyone 18 or older can apply.</p>
        <p className="mt-2 text-subhead text-charcoal-60" aria-live="polite">
          <span className="tabular-nums">{done} of {SECTIONS.length}</span> sections complete · <span className={clsx(save === "error" && "text-[#D92D20]")}>{saveText}</span>
        </p>
      </div>

      <div className="mx-4 mt-4"><Tabs id="apply" label="Partner application" value={tab} onChange={go} options={tabs} /></div>

      {/* 1. Personal information */}
      <TabPanel id="apply" value="personal" selected={tab}>
        <Group header="About you" footer="Only fittte sees your full name, date of birth and phone number. Clients see your first name and city.">
          <TextField label="Full name" value={draft.personal.fullName} autoComplete="name" placeholder="First and last name"
            onChange={(v) => set("personal", { fullName: v.slice(0, 120) })} />
          <TextField label="Date of birth" type="date" value={draft.personal.birthdate} max={maxBirthdate()} autoComplete="bday"
            onChange={(v) => set("personal", { birthdate: v })} />
          <TextField label="Phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(407) 555-0134" value={draft.personal.phone}
            onChange={(v) => set("personal", { phone: v.replace(/[^\d+()\-.\s]/g, "").slice(0, 24) })} />
        </Group>
        <Group header="Gender">
          <div className="row-card flex flex-wrap gap-2">
            {APPLICATION_GENDERS.map((g) => <button key={g.value} type="button" aria-pressed={draft.personal.gender === g.value} onClick={() => set("personal", { gender: g.value })} className={chip(draft.personal.gender === g.value)}>{g.label}</button>)}
          </div>
        </Group>
        <Group header="Location" footer="The city you live in. You'll set where you meet clients under Availability.">
          <div className="row-card">
            <LocationInput label="Your city" placeholder="City or neighborhood" value={[draft.personal.city, draft.personal.state].filter(Boolean).join(", ")} onError={showToast}
              onPick={(p) => set("personal", { city: p.city ?? p.label.split(",")[0], state: p.state, lat: p.lat, lng: p.lng })}
              onClear={() => set("personal", { city: null, state: null, lat: null, lng: null })} />
          </div>
        </Group>
        {next("personal")}
      </TabPanel>

      {/* 2. Create your profile */}
      <TabPanel id="apply" value="profile" selected={tab}>
        <PhotosSection draft={draft} set={set} upload={uploadPhoto} preview={preview} />
        <Group header="Bio" footer={`${draft.profile.bio.trim().length}/${BIO_MAX} · At least ${BIO_MIN} characters. How you train, what you enjoy, and what a session with you is like.`}>
          <textarea aria-label="Bio" value={draft.profile.bio} maxLength={BIO_MAX} rows={5} placeholder="I lift four mornings a week and love helping people stay consistent…"
            onChange={(e) => set("profile", { bio: e.target.value })}
            className="row-card w-full resize-none rounded-[20px] border border-line bg-transparent p-4 text-body placeholder:text-charcoal/40 focus:outline-none" />
        </Group>
        <Group header="Languages">
          <div className="row-card flex flex-wrap gap-2">
            {draft.profile.languages.map((l) => (
              <button key={l} type="button" onClick={() => set("profile", { languages: draft.profile.languages.filter((x) => x !== l) })} className={clsx(chip(true), "gap-1.5")} aria-label={`Remove ${l}`}>
                {l}<X className="h-4 w-4" strokeWidth={2.4} />
              </button>
            ))}
            <label className="relative inline-flex h-[40px] items-center gap-1.5 rounded-full border border-line px-4 text-body">
              <Plus className="h-4 w-4" strokeWidth={2.4} />Add language
              <select aria-label="Add a language" value="" onChange={(e) => { if (e.target.value) set("profile", { languages: [...draft.profile.languages, e.target.value] }); }}
                className="absolute inset-0 cursor-pointer opacity-0">
                <option value="">Add a language</option>
                {LANGUAGES.filter((l) => !draft.profile.languages.includes(l)).map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
          </div>
        </Group>
        <Group header="Fitness experience" footer="These describe you. Clients use them to filter partners.">
          <div className={card}>
            <Picker label="Experience" options={EXPERIENCE} value={draft.profile.experience ? [draft.profile.experience] : []} onChange={(v) => set("profile", { experience: v[0] ?? "" })} />
            <Picker label="Usual intensity" options={INTENSITY} value={draft.profile.intensity ? [draft.profile.intensity] : []} onChange={(v) => set("profile", { intensity: v[0] ?? "" })} />
            <Picker label="Goals you can help with" note="Optional" multi options={GOALS} value={draft.profile.goals} onChange={(v) => set("profile", { goals: v })} />
          </div>
        </Group>
        {next("profile")}
      </TabPanel>

      {/* 3. Activities */}
      <TabPanel id="apply" value="activities" selected={tab}>
        <ActivitiesSection activities={draft.activities} onChange={(a) => update((d) => ({ ...d, activities: a }))} toast={showToast} />
        {next("activities")}
      </TabPanel>

      {/* 4. Services */}
      <TabPanel id="apply" value="services" selected={tab}>
        <Group header="What clients can book you for" footer="Pick all that apply. You train alongside clients; you don't coach, treat injuries or give diet advice.">
          {SERVICES.map((s) => {
            const on = draft.services.includes(s.value);
            return (
              <button key={s.value} type="button" aria-pressed={on} onClick={() => update((d) => ({ ...d, services: on ? d.services.filter((x) => x !== s.value) : [...d.services, s.value] }))}
                className={clsx("row-card pressable flex w-full items-center gap-3 rounded-[20px] border p-4 text-left", on ? "border-forest" : "border-line")}>
                <span className="min-w-0 flex-1"><span className="block text-body">{s.label}</span><span className="block text-subhead text-charcoal-60">{s.note}</span></span>
                <span aria-hidden className={clsx("grid h-6 w-6 shrink-0 place-items-center rounded-full border", on ? "border-forest bg-forest text-cream" : "border-line")}>{on && <span className="text-footnote">✓</span>}</span>
              </button>
            );
          })}
        </Group>
        {next("services")}
      </TabPanel>

      {/* 5. Availability */}
      <TabPanel id="apply" value="availability" selected={tab}>
        <AvailabilitySection draft={draft} set={set} toast={showToast} />
        {next("availability")}
      </TabPanel>

      {/* 6. Pricing */}
      <TabPanel id="apply" value="pricing" selected={tab}>
        <PricingSection managed={payouts ? payouts.platformManaged !== false : null} draft={draft} set={set} />
        {next("pricing")}
      </TabPanel>

      {/* 7. Payout information */}
      <TabPanel id="apply" value="payouts" selected={tab}>
        <div className="px-4">
          <p className="mt-6 max-w-[560px] text-body text-charcoal-60">Your earnings go directly to your bank account. You can get paid as an individual without registering a company.</p>
          {!payoutOpen && payoutError ? (
            <div role="alert" className="mt-4 rounded-[20px] border border-line p-4">
              <p className="text-body">{payoutError}</p>
              <Button variant="tinted" className="mt-3" onClick={() => void checkPayouts()}>Retry payout check</Button>
            </div>
          ) : !payoutOpen && !payouts ? (
            <p role="status" className="mt-4 text-subhead text-charcoal-60">Checking payout status…</p>
          ) : payouts?.complete && !payoutOpen ? (
            <div className="mt-4 rounded-[20px] border border-line p-4">
              <p className="text-headline">Bank account connected</p>
              <p className="mt-1 text-subhead text-charcoal-60">Stripe may still review your details. You can update them anytime from Dashboard → Payouts.</p>
              {!preview && <Button variant="tinted" className="mt-3" onClick={() => void startPayouts()} disabled={busy !== null}>Review details</Button>}
            </div>
          ) : !payoutOpen && (
            <div className="mt-4 rounded-[20px] border border-line p-4">
              <p className="text-headline">{payouts?.connected ? "Finish setting up direct deposit" : "Set up direct deposit"}</p>
              <p className="mt-1 text-subhead text-charcoal-60">{payouts?.connected ? (payouts.platformManaged ? "Confirm your personal information and bank details." : "Stripe may open a separate window to verify your account.") : "Have your routing and account numbers ready. Stripe may also ask for the last four digits of your SSN."}</p>
              <Button className="mt-3" onClick={() => void startPayouts()} disabled={busy !== null}>{busy === "payouts" ? "Opening…" : payouts?.connected ? "Continue setup" : "Get started"}</Button>
            </div>
          )}
        </div>
        {payoutOpen && tab === "payouts" && (
          <div className="px-4">
            <StripePayouts userId={me.id} prefill={draft.personal} onboarding onExit={() => { setPayoutOpen(false); void checkPayouts(); }} />
            <Button variant="tinted" className="mt-4 w-full" onClick={() => { setPayoutOpen(false); void checkPayouts(); }}>Close setup</Button>
          </div>
        )}
        {!payoutOpen && next("payouts")}
      </TabPanel>

      {/* 8. Submit */}
      <TabPanel id="apply" value="submit" selected={tab}>
        {payoutError && <div role="alert" className="mx-4 mt-4 text-body">{payoutError}<Button variant="tinted" className="mt-3 w-full" onClick={() => go("payouts")}>Review direct deposit</Button></div>}
        <SubmitSection app={app} ready={ready} busy={busy} confirming={confirming} onEdit={go} onPay={() => void payFee()} onSubmit={() => void submit()} />
      </TabPanel>

      <InAppCheckout session={checkout} title="Application fee" onClose={() => setCheckout(null)}
        onComplete={() => { setCheckout(null); setConfirming(true); showToast("Confirming your payment…"); }} />
    </div>
  );
}

/* ───────── Sections ───────── */

function PhotosSection({ draft, set, upload, preview }: { draft: PartnerDraft; set: <K extends keyof PartnerDraft>(k: K, p: Partial<PartnerDraft[K]>) => void; upload: (f: File) => Promise<string | null>; preview: boolean }) {
  const [busy, setBusy] = useState<"avatar" | "photos" | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const photosInput = useRef<HTMLInputElement>(null);
  const photos = draft.profile.photos;
  const onAvatar = async (f: File | undefined) => {
    if (!f) return;
    setBusy("avatar");
    const url = await upload(f);
    if (url) set("profile", { avatarUrl: url });
    setBusy(null);
  };
  const onPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy("photos");
    const room = MAX_PHOTOS - photos.length;
    const added: string[] = [];
    for (const f of Array.from(files).slice(0, room)) { const url = await upload(f); if (url) added.push(url); }
    if (added.length) set("profile", { photos: [...photos, ...added].slice(0, MAX_PHOTOS) });
    setBusy(null);
  };
  const avatar = draft.profile.avatarUrl;
  return (
    <>
      <Group header="Profile photo" footer="A clear, recent photo of your face. No group shots or logos.">
        <div className="row-card flex items-center gap-4">
          <button type="button" onClick={() => avatarInput.current?.click()} aria-label={avatar ? "Change profile photo" : "Add profile photo"}
            className="relative grid h-[96px] w-[96px] shrink-0 place-items-center overflow-hidden rounded-full border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : <Camera className="h-7 w-7 text-charcoal-60" />}
          </button>
          <div className="min-w-0">
            <Button variant="tinted" disabled={busy !== null} onClick={() => avatarInput.current?.click()}>{busy === "avatar" ? "Uploading…" : avatar ? "Change photo" : "Upload photo"}</Button>
            {preview && <p className="mt-1 text-footnote text-charcoal-60">Preview mode keeps photos on this device.</p>}
          </div>
          <input ref={avatarInput} type="file" accept="image/*" hidden onChange={(e) => { void onAvatar(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </Group>
      <Group header={`More photos · ${photos.length}/${MAX_PHOTOS}`} footer="Optional. Show yourself training. They appear on your profile.">
        <div className="row-card grid grid-cols-3 gap-2 sm:grid-cols-6">
          {photos.map((u, i) => (
            <div key={u + i} className="relative aspect-[4/5] overflow-hidden rounded-[16px] border border-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => set("profile", { photos: photos.filter((_, j) => j !== i) })}
                className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full border border-line bg-white"><X className="h-4 w-4" strokeWidth={2.4} /></button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <button type="button" disabled={busy !== null} onClick={() => photosInput.current?.click()} aria-label="Add photos"
              className="grid aspect-[4/5] place-items-center rounded-[16px] border border-dashed border-line text-charcoal-60">
              {busy === "photos" ? <span className="text-footnote">Uploading…</span> : <Plus className="h-6 w-6" strokeWidth={2.4} />}
            </button>
          )}
          <input ref={photosInput} type="file" accept="image/*" multiple hidden onChange={(e) => { void onPhotos(e.target.files); e.target.value = ""; }} />
        </div>
      </Group>
    </>
  );
}

function ActivitiesSection({ activities, onChange, toast }: { activities: string[]; onChange: (a: string[]) => void; toast: (t: string) => void }) {
  const [open, setOpen] = useState("");
  const cats = (list: string[]) => new Set(list.map((a) => ACTIVITY_CATEGORIES.find((c) => c.activities.includes(a))?.slug));
  const toggle = (a: string) => {
    if (activities.includes(a)) { onChange(activities.filter((x) => x !== a)); return; }
    if (cats([...activities, a]).size > MAX_CATEGORIES) { toast(`Pick activities from up to ${MAX_CATEGORIES} categories`); return; }
    onChange([...activities, a]);
  };
  const flagged = activities.filter((a) => FLAGGED_ACTIVITIES.has(a));
  return (
    <Group header={`Activities you offer${activities.length ? ` · ${activities.length}` : ""}`} footer={`Pick up to ${MAX_CATEGORIES} categories, and any activities inside them you're comfortable doing with someone.`}>
      <ul className={card}>
        {ACTIVITY_CATEGORIES.map((c) => {
          const n = c.activities.filter((a) => activities.includes(a)).length;
          const isOpen = open === c.slug;
          const locked = n === 0 && cats(activities).size >= MAX_CATEGORIES;
          return (
            <li key={c.slug}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : c.slug)} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left">
                <span className={clsx("min-w-0 flex-1 text-body", locked && "text-charcoal-60")}>{c.name}</span>
                {n > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-forest px-2 text-footnote font-semibold tabular-nums text-cream">{n}</span>}
                <ChevronRight className={clsx("h-5 w-5 shrink-0 text-charcoal-30 transition-transform", isOpen && "rotate-90")} strokeWidth={2.4} />
              </button>
              {isOpen && <div className="flex flex-wrap gap-2 px-4 pb-4">{c.activities.map((a) => (
                <button key={a} type="button" aria-pressed={activities.includes(a)} onClick={() => toggle(a)} className={chip(activities.includes(a))}>{a}{FLAGGED_ACTIVITIES.has(a) ? " ⚠︎" : ""}</button>
              ))}</div>}
            </li>
          );
        })}
      </ul>
      {flagged.length > 0 && (
        <div className="row-card rounded-[20px] border border-[#F79009] bg-[#FFFAEB] p-4">
          <p className="text-headline">Safety note for {flagged.join(", ")}</p>
          <p className="mt-1 text-body">{SAFETY_WARNING}</p>
        </div>
      )}
    </Group>
  );
}

function AvailabilitySection({ draft, set, toast }: { draft: PartnerDraft; set: <K extends keyof PartnerDraft>(k: K, p: Partial<PartnerDraft[K]>) => void; toast: (t: string) => void }) {
  const av = draft.availability;
  const days = DAYS.filter((d) => av.days.includes(d));
  const setDay = (d: Day, on: boolean) => {
    const prev = days.filter((x) => DAYS.indexOf(x) < DAYS.indexOf(d)).pop();
    set("availability", { days: on ? DAYS.filter((x) => x === d || days.includes(x)) : days.filter((x) => x !== d), hours: on ? { ...av.hours, [d]: av.hours[d] ?? (prev ? av.hours[prev] : undefined) ?? DEFAULT_HOURS } : av.hours });
  };
  const setHours = (d: Day, h: Partial<DayHours>) => set("availability", { hours: { ...av.hours, [d]: { ...(av.hours[d] ?? DEFAULT_HOURS), ...h } } });
  const p = draft.personal;
  return (
    <>
      <Group header="Days and hours" footer="Turn on the days you're free and set your hours.">
        <div className={card}>
          {DAYS.map((d) => {
            const on = av.days.includes(d);
            const h = av.hours[d] ?? DEFAULT_HOURS;
            return (
              <div key={d} className="px-4 py-2">
                <div className="flex min-h-[46px] items-center justify-between gap-3">
                  <span className={clsx("text-body", !on && "text-charcoal-60")}>{DAY_NAME[d]}</span>
                  <Switch label={`Available on ${DAY_NAME[d]}`} checked={on} onChange={(v) => setDay(d, v)} />
                </div>
                {on && (
                  <div className="flex items-center gap-2 pb-2 pt-1">
                    <TimeSelect label={`${DAY_NAME[d]} from`} value={h.from} onChange={(v) => setHours(d, { from: v })} />
                    <span className="text-subhead text-charcoal-60">to</span>
                    <TimeSelect label={`${DAY_NAME[d]} until`} value={h.to} onChange={(v) => setHours(d, { to: v })} />
                  </div>
                )}
                {on && h.from >= h.to && <p className="pb-2 text-footnote text-[#D92D20]">End time must be after the start.</p>}
              </div>
            );
          })}
          <label className="flex min-h-[62px] items-center gap-3 px-4">
            <span className="shrink-0 text-body">Note</span>
            <input value={av.note} onChange={(e) => set("availability", { note: e.target.value.slice(0, 120) })} placeholder="Optional, like “Mornings before work”"
              className="min-w-0 flex-1 bg-transparent text-right text-body placeholder:text-charcoal/40 focus:outline-none" />
          </label>
        </div>
      </Group>
      <Group header="Where you can meet">
        <div className={card}><Picker label="Places" multi options={ENVIRONMENTS} value={av.environments} onChange={(v) => set("availability", { environments: v })} /></div>
      </Group>
      <Group header="Service area" footer="Clients see your city and how far you'll go, never your exact location.">
        <div className="row-card">
          <LocationInput label="Area you meet in" placeholder="City or neighborhood" value={[av.city, av.state].filter(Boolean).join(", ")} onError={toast}
            onPick={(x) => set("availability", { city: x.city ?? x.label.split(",")[0], state: x.state, lat: x.lat, lng: x.lng })}
            onClear={() => set("availability", { city: null, state: null, lat: null, lng: null })} />
        </div>
        {p.city && p.lat != null && av.lat == null && (
          <Button variant="tinted" className="row-card self-start" onClick={() => set("availability", { city: p.city, state: p.state, lat: p.lat, lng: p.lng })}>Use {p.city}</Button>
        )}
        <label className={pill}>
          <span className="shrink-0 text-body">Travel up to</span>
          <select aria-label="Travel distance" value={String(av.radiusMiles)} onChange={(e) => set("availability", { radiusMiles: Number(e.target.value) || 10 })}
            className="min-w-0 flex-1 appearance-none bg-transparent text-right text-body focus:outline-none" style={{ textAlignLast: "right" }}>
            {RADIUS_MILES.map((n) => <option key={n} value={n}>{n} miles</option>)}
          </select>
          <ChevronRight className="h-5 w-5 shrink-0 rotate-90 text-charcoal-30" strokeWidth={2.4} />
        </label>
      </Group>
    </>
  );
}

function PricingSection({ draft, set, managed }: { managed: boolean | null; draft: PartnerDraft; set: <K extends keyof PartnerDraft>(k: K, p: Partial<PartnerDraft[K]>) => void }) {
  const pc = draft.pricing;
  const [text, setText] = useState(pc.rateCents ? String(pc.rateCents / 100) : "");
  const onRate = (v: string) => {
    const t = v.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 7);
    setText(t);
    const cents = Math.round(Number(t) * 100);
    set("pricing", { rateCents: t && Number.isFinite(cents) && cents > 0 ? cents : null });
  };
  const rate = pc.rateCents ?? 2500;
  const session = Math.round(rate * pc.minHours);
  const domestic = stripeFee(session);
  const intl = stripeFee(session, true);
  const outOfRange = pc.rateCents != null && (pc.rateCents < 500 || pc.rateCents > 100000);
  return (
    <>
      <Group header="Hourly rate" footer={outOfRange ? undefined : "Between $5 and $1,000 an hour. Sessions are in person."}>
        <label className={clsx(pill, outOfRange && "border-[#D92D20]")}>
          <span className="min-w-0 flex-1 text-body">Rate</span>
          <span className="text-body text-charcoal-60">$</span>
          <input inputMode="decimal" aria-label="Hourly rate in dollars" value={text} onChange={(e) => onRate(e.target.value)} placeholder="25"
            className="w-[88px] min-w-0 bg-transparent text-right text-body tabular-nums focus:outline-none" />
          <span className="text-footnote text-charcoal-60">/hr</span>
        </label>
        {outOfRange && <p className="row-card px-4 text-footnote text-[#D92D20]">Set a rate between $5 and $1,000 an hour.</p>}
      </Group>
      <Group header="Session preferences">
        <div className={card}>
          <div className="px-4 py-3">
            <p className="text-body">Minimum booking</p>
            <div className="mt-2 flex flex-wrap gap-2">{MIN_HOURS.map((h) => <button key={h} type="button" aria-pressed={pc.minHours === h} onClick={() => set("pricing", { minHours: h })} className={chip(pc.minHours === h)}>{h} {h === 1 ? "hour" : "hours"}</button>)}</div>
          </div>
          <div className="px-4 py-3">
            <p className="text-body">Notice you need before a booking</p>
            <div className="mt-2 flex flex-wrap gap-2">{NOTICE_HOURS.map((n) => <button key={n.value} type="button" aria-pressed={pc.noticeHours === n.value} onClick={() => set("pricing", { noticeHours: n.value })} className={chip(pc.noticeHours === n.value)}>{n.label}</button>)}</div>
          </div>
          <div className="flex min-h-[62px] items-center justify-between gap-3 px-4 py-2">
            <span className="min-w-0 flex-1"><span className="block text-body">Weekly bookings</span><span className="block text-footnote text-charcoal-60">Same day and time each week, paid per session</span></span>
            <Switch label="Take weekly bookings" checked={pc.weekly} onChange={(v) => set("pricing", { weekly: v })} />
          </div>
        </div>
      </Group>
      {managed === null ? <p className="mt-4 text-subhead text-charcoal-60">Your earnings estimate will appear once we confirm your payout settings.</p> : <Group header="What you take home" footer={managed ? "Fittte covers card processing fees and takes no commission." : "Fittte takes no commission. Stripe deducts processing fees from each payment."}>
        <div className="row-card rounded-[20px] border border-line p-4">
          <p className="text-subhead text-charcoal-60">A {pc.minHours}-hour session at {money(rate)}/hr{pc.rateCents == null ? " (example)" : ""}</p>
          <dl className="mt-2 space-y-1 text-body tabular-nums">
            <div className="flex justify-between gap-3"><dt>Client pays</dt><dd>{money(session)}</dd></div>
            <div className="flex justify-between gap-3"><dt>fittte fee</dt><dd>$0.00</dd></div>
            <div className="flex justify-between gap-3"><dt>Card processing</dt><dd>{managed ? "Covered by Fittte" : "−" + money(domestic.feeCents)}</dd></div>
            <div className="flex justify-between gap-3 border-t border-line pt-1 font-semibold"><dt>You receive</dt><dd>{money(managed ? session : domestic.netCents)}</dd></div>
          </dl>
          {!managed && <ul className="mt-3 list-disc space-y-0.5 pl-5 text-footnote text-charcoal-60">
            <li>International cards cost 1.5% more ({money(intl.netCents)} on this session).</li>
            <li>If you refund a client, Stripe keeps its processing fee.</li>
            <li>Stripe charges $15 for each payment dispute.</li>
          </ul>}
        </div>
      </Group>}
    </>
  );
}

function SubmitSection({ app, ready, busy, confirming, onEdit, onPay, onSubmit }: {
  app: ApplicationState; ready: boolean; busy: string | null; confirming: boolean;
  onEdit: (t: Tab) => void; onPay: () => void; onSubmit: () => void;
}) {
  const id = useIdentityCheck();
  const feeLive = app.feePaid;
  return (
    <div className="max-w-[640px]">
      <Group header="Your application">
        <ul className="row-card divide-y divide-line rounded-[20px] border border-line">
          {SECTIONS.map((s) => (
            <li key={s.value}>
              <button type="button" onClick={() => onEdit(s.value)} className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left">
                <span className="min-w-0 flex-1 text-body">{s.label}</span>
                <span className="text-subhead text-charcoal-60">{ready ? "Complete" : "Check"}</span>
                <ChevronRight className="h-5 w-5 shrink-0 text-charcoal-30" strokeWidth={2.4} />
              </button>
            </li>
          ))}
        </ul>
      </Group>

      <Group header="Photo ID verification · Optional">
        <div className="row-card rounded-[20px] border border-line p-4">
          <p className="text-body">Verify your identity to build trust and get booked more. Verified partners get an ID-verified badge.</p>
          <p className={clsx("mt-1 text-subhead", id.status === "failed" ? "text-[#D92D20]" : "text-charcoal-60")}>{id.label}</p>
          {id.action && <Button variant="tinted" className="mt-3" disabled={id.busy || id.checking} onClick={() => void id.start()}>{id.busy ? "Opening…" : id.action}</Button>}
          <p className="mt-3 text-footnote text-charcoal-60">Stripe runs the check. We only learn whether it passed, never see your ID photos. You can also do this later in Settings.</p>
        </div>
      </Group>

      <Group header="Application fee · Required to be listed">
        <div className="row-card rounded-[20px] border border-line p-4">
          <p className="text-title3 font-semibold">{FEE} <span className="text-body font-normal text-charcoal-60">one time</span></p>
          <p className="mt-1 text-body">Helps support fittte&apos;s infrastructure and operations. We don&apos;t charge booking fees or take commissions from your earnings.</p>
          {app.submitted ? <p className="mt-3 text-body font-semibold">Payment received. Check your dashboard for your listing status.</p>
            : confirming ? <p className="mt-3 text-body" role="status">Confirming your payment…</p>
            : feeLive ? (<>
              <p className="mt-3 text-body">Fee paid. Submit your application.</p>
              <Button className="mt-3 w-full" disabled={!ready || busy !== null} onClick={onSubmit}>{busy === "submit" ? "Submitting…" : "Submit application"}</Button>
            </>)
            : (<>
              {app.feeRefunded && <p className="mt-3 rounded-[16px] border border-line p-3 text-subhead text-charcoal-60">Your application fee was refunded, so your profile was taken off Partners. Your application is still saved. Pay the fee again to relist.</p>}
              {app.feePaidTest && <p className="mt-3 rounded-[16px] border border-line p-3 text-subhead text-charcoal-60">A test-mode payment was received. Test payments never list a profile; pay on the live site to go live.</p>}
              <Button className="mt-4 w-full" disabled={!ready || busy !== null} onClick={onPay}>{busy === "fee" ? "Opening…" : `Pay ${FEE} and submit`}</Button>
              <p className="mt-2 text-footnote text-charcoal-60">Payment submits your application. Your profile can appear on Partners once your account can accept payments. A full refund or lost dispute removes your listing. If the payment doesn&apos;t go through, your draft stays saved.</p>
            </>)}
        </div>
      </Group>

      <Group header="Ground rules">
        <ul className="row-card divide-y divide-line rounded-[20px] border border-line px-4">
          {RULES.map((r) => <li key={r} className="py-3 text-subhead text-charcoal-60">{r}</li>)}
        </ul>
      </Group>
    </div>
  );
}

/* ───────── Small pieces ───────── */

function Missing({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-subhead text-charcoal-60">This section is complete.</p>;
  return (
    <div className="rounded-[20px] border border-line p-4">
      <p className="text-headline">Still needed</p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-subhead text-charcoal-60">{items.map((p) => <li key={p}>{PROBLEM_TEXT[p] ?? p}</li>)}</ul>
    </div>
  );
}

function TextField({ label, value, onChange, type = "text", ...rest }: { label: string; value: string; onChange: (v: string) => void; type?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type">) {
  return (
    <label className={pill}>
      <span className="shrink-0 text-body">{label}</span>
      <input {...rest} type={type} value={value} onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-right text-body placeholder:text-charcoal/40 focus:outline-none" />
    </label>
  );
}

function TimeSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
      className="h-[46px] min-w-0 flex-1 appearance-none rounded-full border border-line bg-transparent px-4 text-center text-body focus:outline-none" style={{ textAlignLast: "center" }}>
      {HOUR_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function Picker<T extends string>({ label, note, options, value, onChange, multi }: { label: string; note?: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; multi?: boolean }) {
  const tap = (v: T) => onChange(value.includes(v) ? value.filter((x) => x !== v) : multi ? [...value, v] : [v]);
  return (
    <div className="px-4 py-3">
      <p className="text-body">{label}{note && <span className="text-footnote text-charcoal-60"> · {note}</span>}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => <button key={o.value} type="button" aria-pressed={value.includes(o.value)} onClick={() => tap(o.value)} className={chip(value.includes(o.value))}>{o.label}</button>)}
      </div>
    </div>
  );
}

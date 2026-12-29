"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AvailabilityEditor, BookingEditor, PersonalEditor, PhotosEditor, PlaceEditor, ProfileEditor, ServicesEditor } from "@/components/barber-editors";
import { Check } from "@/components/icons";
import { InAppCheckout, type CheckoutSession } from "@/components/in-app-checkout";
import { useTabInView } from "@/components/tabs";
import { PlanPicker, planTerms } from "@/components/plan-picker";
import { Button, Group, linkButton, LoadError, Row, Skeleton, Switch } from "@/components/ui";
import { APPLY_STEPS, MISSING, payNames, placeName, publishBarber, specialtyName, whereText, type MyBarber } from "@/lib/barbers";
import { count, t } from "@/lib/i18n";
import { isBarber, profileHref } from "@/lib/links";
import { planAction } from "@/lib/pay";
import type { Every } from "@/lib/plans";
import { SUPPORT_EMAIL } from "@/lib/site";
import { useApp } from "@/lib/store";
import { far } from "@/lib/units";
import { useMyBarber, type Editor } from "@/lib/use-my-barber";

const StripePayouts = dynamic(() => import("@/components/stripe-payouts").then((m) => m.StripePayouts), { ssr: false });
export default function Page() { return <Suspense><Apply /></Suspense>; }

/** Nine steps, saved as they go. Nobody reviews it: the last step starts the plan and the page is live. */
function Apply() {
  const { me, ready, signedIn, requireAccount, refresh } = useApp();
  const { b, failed, load, editor, start, busy } = useMyBarber();
  const router = useRouter(), params = useSearchParams(), step = Math.min(Math.max(Number(params.get("step") ?? 0) || 0, 0), APPLY_STEPS.length);
  const go = (n: number) => { router.push(`/apply${n ? `?step=${n}` : ""}`); window.scrollTo(0, 0); };

  if (!ready || (signedIn && b === undefined && !failed)) return <div className="px-4"><Skeleton className="h-[60px]" /><Skeleton className="mt-4 h-[300px]" /></div>;
  if (failed) return <LoadError text={t("We couldn't load your application. Check your connection and try again.")} onRetry={() => void load()} />;

  if (!b || !editor) return (
    <>
      <div className="px-4"><h1 className="sr-only">{t("Become a barber")}</h1><p className="text-body text-muted">{t("Your own booking page, a calendar that fills itself, and deposits so people show up. No commission.")}</p></div>
      <Group header={t("How it works")}>
        <Row label={t("1. Build your page")} sub={t("Nine short steps, about 15 minutes. It saves as you go.")} />
        <Row label={t("2. See it before anyone else")} sub={t("Preview your page exactly as clients will see it.")} />
        <Row label={t("3. Start 14 days free and publish")} sub={t("Then $14.99 a month or $140.99 a year. You're live right away.")} />
      </Group>
      <Group header={t("You need")}><Row label={t("The barber license your state requires")} /><Row label={t("At least 3 photos of your cuts")} /><Row label={t("To be 18 or older")} /></Group>
      <div className="px-4 pt-6"><Button className="w-full" disabled={busy} onClick={async () => { if (!requireAccount()) return; await start(); await refresh(); go(1); }}>{t("Start")}</Button><p className="px-4 pt-3 text-footnote text-muted">{t("Every licensed barber is welcome.")}</p></div>
    </>
  );
  if (isBarber({ barber: b.status })) return <Done title={t("Your page is live")} text={t("Everything else is in your Dashboard.")}><Link href="/dashboard" className={linkButton.filled}>{t("Dashboard")}</Link><Link href={profileHref(me)} className={linkButton.tinted}>{t("See your page")}</Link></Done>;
  if (b.status === "removed") return <Done title={t("Your page was taken down")} text={t("Write to {email} and we'll look at it with you.", { email: SUPPORT_EMAIL })}><a href={`mailto:${SUPPORT_EMAIL}`} className={linkButton.filled}>{t("Email us")}</a></Done>;

  const left = (i: number) => APPLY_STEPS[i].needs.filter((x) => b.missing.includes(x)), all = APPLY_STEPS.length;
  if (!step) {
    const next = APPLY_STEPS.findIndex((_, i) => left(i).length > 0);
    return (
      <>
        <div className="px-4"><h1 className="sr-only">{t("Your page")}</h1><p className="text-body text-muted">{b.missing.length ? count(b.missing.length, "{n} thing left. It saves as you go.", "{n} things left. It saves as you go.") : t("Everything is in. Publish it when you're ready.")}</p></div>
        <Group>{APPLY_STEPS.map((s, i) => { const n = left(i).map((x) => t(MISSING[x])).join(", "), last = i === all - 1, optional = s.key === "payouts";
          return <Row key={s.key} label={`${i + 1}. ${t(s.title)}`} sub={n || (last ? b.missing.length ? t("After the other steps") : t("Ready") : optional ? b.payouts ? t("Ready") : t("Optional") : t("Done"))} right={!n && !last && (!optional || b.payouts) ? <Check className="h-5 w-5" aria-hidden /> : undefined} onClick={() => go(i + 1)} chevron />; })}</Group>
        <div className="px-4 pt-6"><Button className="w-full" onClick={() => go(next < 0 ? all : next + 1)}>{next < 0 ? t("Review and publish") : t("Continue")}</Button></div>
        <Group header={t("Also yours")} footer={t("Try them now. Clients see your website once your page is live.")}><Row label={t("Your website")} sub={t("Made from your page, with your own link.")} href="/dashboard/website" /><Row label={t("Studio")} sub={t("Cards, menus, flyers, posts and signs.")} href="/dashboard/studio" /></Group>
      </>
    );
  }
  const s = APPLY_STEPS[step - 1], n = left(step - 1);
  return (
    <>
      <div className="px-4"><h1 className="sr-only">{t(s.title)}</h1><StepTabs step={step} done={(i) => i < all - 1 && !left(i).length && (APPLY_STEPS[i].key !== "payouts" || b.payouts)} go={go} />
        <p className="mt-3 text-subhead text-muted">{t("Step {n} of {all}", { n: step, all })}</p><p className="mt-1 text-body text-muted">{t(s.about)}</p></div>
      {s.key === "personal" && <PersonalEditor e={editor} />}
      {s.key === "profile" && <ProfileEditor e={editor} />}
      {s.key === "place" && <PlaceEditor e={editor} />}
      {s.key === "photos" && <PhotosEditor e={editor} min />}
      {s.key === "services" && <ServicesEditor e={editor} />}
      {s.key === "hours" && <AvailabilityEditor e={editor} />}
      {s.key === "booking" && <BookingEditor e={editor} />}
      {s.key === "payouts" && <PayoutsStep e={editor} />}
      {s.key === "publish" ? <PublishStep b={b} load={load} go={go} /> : <>
        <p className="px-8 pt-6 text-subhead text-muted" role="status">{busy ? t("Saving…") : n.length ? `${t("Still needed")}: ${n.map((x) => t(MISSING[x]).replace(/^./, (c) => c.toLowerCase())).join(", ")}` : s.key === "payouts" ? "" : t("This step is done. Saved.")}</p>
        <div className="flex gap-2 px-4 pt-4"><Button variant="tinted" className="flex-1" onClick={() => go(step - 1)}>{t("Back")}</Button><Button className="flex-1" onClick={() => go(step + 1)}>{s.key === "payouts" && !b.payouts ? t("Skip for now") : t("Next")}</Button></div></>}
    </>
  );
}

/** Every step by name, in any order. A check means nothing is missing there. */
function StepTabs({ step, done, go }: { step: number; done: (i: number) => boolean; go: (n: number) => void }) {
  const strip = useTabInView(String(step));
  return <nav aria-label={t("Steps")}><div ref={strip} className="text-tabs no-scrollbar">{APPLY_STEPS.map((s, i) => <button key={s.key} type="button" aria-current={i + 1 === step ? "page" : undefined} onClick={() => go(i + 1)} className="text-tab gap-1.5">{t(s.title)}{done(i) && <Check className="h-4 w-4" aria-label={t("Done")} />}</button>)}</div></nav>;
}

/** Stripe's own form, inside the page. Stripe may ask for identity details; we never see them. */
function PayoutsStep({ e }: { e: Editor }) {
  const { session } = useApp(), { b } = e;
  const [open, setOpen] = useState(false), [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try { await fetch("/api/stripe/payouts", { headers: { Authorization: `Bearer ${session?.access_token}` }, cache: "no-store" }).catch(() => null); await e.reload(); } finally { setChecking(false); setOpen(false); }
  };
  if (b.payouts) return <Group footer={t("Deposits go from the client straight to your bank. Stripe's card fee, 2.9% + 30¢, comes out of each one. We take nothing.")}><Row label={t("Online payments")} detail={t("Ready")} /><Row label={t("Bank account and payout schedule")} href="/dashboard/payouts" /></Group>;
  return (
    <>
      <Group footer={t("Skip this if you only take payment in person. You can set it up later in your Dashboard. Stripe, our payment company, may ask for identity details. We never see them.")}>
        <Row label={t("Take deposits online")} sub={t("Clients pay by card or Apple Pay when they book.")} />
        <Row label={t("Your own bank account")} sub={t("Money goes straight to you, not through us.")} />
        <Row label={t("Your payout schedule")} sub={t("Every day, week or month. You choose after connecting your bank.")} />
      </Group>
      <div className="px-4 pt-5">{open && session ? <StripePayouts userId={session.user.id} onboarding onExit={() => void check()} /> : <Button variant="tinted" disabled={checking} onClick={() => setOpen(true)}>{checking ? t("One moment…") : t("Set up payouts")}</Button>}</div>
    </>
  );
}

function PublishStep({ b, load, go }: { b: MyBarber; load: () => Promise<void>; go: (n: number) => void }) {
  const { me, showToast, refresh } = useApp(), router = useRouter();
  const [every, setEvery] = useState<Every>("month"), trial = !b.plan.trialUsed;
  const [terms, setTerms] = useState(b.ready), [license, setLicense] = useState(b.ready), [busy, setBusy] = useState(false), [confirming, setConfirming] = useState(false), [checkout, setCheckout] = useState<(CheckoutSession & { session?: string }) | null>(null);
  const live = async () => { await refresh(); showToast(t("Your page is live")); router.replace("/dashboard"); };
  // Our server asks Stripe as soon as checkout closes, and Stripe tells it too; the page follows either one.
  useEffect(() => { if (!confirming) return; const timer = setInterval(() => void load(), 2000); return () => clearInterval(timer); }, [confirming, load]);
  useEffect(() => { if (b.status === "live" && confirming) { setConfirming(false); void live(); } }, [b.status, confirming]); // eslint-disable-line react-hooks/exhaustive-deps
  const settled = b.plan.ok, open = Object.keys(b.hours).length, on = b.services.filter((s) => s.active).length;
  const publish = async () => {
    setBusy(true);
    try {
      const r = await publishBarber(terms, license);
      if (r.live) return await live();
      if (r.missing.length) return await load();
      const c = await planAction("start", { every });
      if (c.done) setConfirming(true); else setCheckout(c as CheckoutSession);
    } catch (x) { showToast((x as Error).message); } finally { setBusy(false); }
  };
  const said: Record<string, string> = {
    personal: [b.fullName, b.phone, [b.homeCity, b.homeState].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    profile: [me.name, me.username && `@${me.username}`, b.specialties.map(specialtyName).join(", ")].filter(Boolean).join(" · "),
    place: b.place ? [placeName(b.place), whereText(b), b.place === "mobile" && b.travelMiles ? far(b.travelMiles) : b.address].filter(Boolean).join(" · ") : "",
    photos: count(b.photos.length, "{n} photo", "{n} photos"), services: count(on, "{n} service", "{n} services"),
    hours: [count(open, "Open {n} day a week", "Open {n} days a week"), b.sameDay ? null : t("No same-day appointments")].filter(Boolean).join(" · "),
    booking: [b.instant ? t("Books instantly") : t("You approve each request"), payNames(b.payMethods), t("free until {n} h before", { n: b.cancelHours })].filter(Boolean).join(" · "),
    payouts: b.payouts ? t("Ready. Deposits go to your bank.") : t("Not set up. Clients pay you in person."),
  };
  if (confirming) return <p className="px-4 pt-6 text-body" role="status">{t("Your plan is on. Your page goes live in a moment.")}</p>;
  return (
    <>
      <Group footer={t("Only you can see it until you publish.")}><Row label={t("Preview your page")} href={profileHref(me)} /></Group>
      <Group header={t("What you entered")}>{APPLY_STEPS.slice(0, -1).map((s, i) => { const miss = s.needs.filter((x) => b.missing.includes(x)).map((x) => t(MISSING[x])).join(", "); return <Row key={s.key} label={t(s.title)} sub={miss ? <span className="text-warn">{t("Still needed")}: {miss}</span> : said[s.key]} onClick={() => go(i + 1)} chevron />; })}</Group>
      <Group header={t("Before you publish")} footer={<>{t("We don't check identities or licenses, so this is your word. Pages that break the rules are taken down.")} <Link href="/legal/terms" className="underline underline-offset-4">{t("Terms of service")}</Link></>}>
        <Row label={t("I accept the terms of service")} right={<Switch label={t("I accept the terms of service")} checked={terms} onChange={setTerms} />} />
        <Row label={t("I hold every license my state requires for this work")} right={<Switch label={t("I hold every license my state requires for this work")} checked={license} onChange={setLicense} />} />
      </Group>
      {settled ? <Group header={t("Your plan")}><Row label={b.plan.free ? t("Free plan") : b.plan.every === "year" ? t("Yearly") : t("Monthly")} detail={t("On")} /></Group> : <PlanPicker every={every} onPick={setEvery} footer={planTerms(every, trial)} />}
      <div className="flex gap-2 px-4 pt-6"><Button variant="tinted" onClick={() => go(APPLY_STEPS.length - 1)}>{t("Back")}</Button><Button className="flex-1" disabled={busy || b.missing.length > 0 || !terms || !license} onClick={() => void publish()}>{busy ? t("One moment…") : settled ? t("Publish") : trial ? t("Start free and publish") : t("Start plan and publish")}</Button></div>
      <p className="px-8 pt-3 text-footnote text-muted" role="status">{b.missing.length ? t("Finish the steps marked above first.") : !terms || !license ? t("Turn on both confirmations to publish.") : t("You go live right away, and you can change anything later.")}</p>
      <InAppCheckout session={checkout} title={t("Your plan")} onClose={() => { setCheckout(null); void load(); }} onComplete={() => { const session = checkout?.session; void planAction("finish", { session }).catch(() => {}); setTimeout(() => { setCheckout(null); setConfirming(true); }, 900); }} />
    </>
  );
}

const Done = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => <div className="px-4"><h1 className="text-title3 font-semibold">{title}</h1><p className="mt-1.5 text-body text-muted" role="status">{text}</p><div className="mt-6 flex flex-wrap gap-2">{children}</div></div>;

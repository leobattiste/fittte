"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AboutEditor, HoursEditor, PhotosEditor, ServicesEditor, ShopEditor } from "@/components/barber-editors";
import { InAppCheckout, type CheckoutSession } from "@/components/in-app-checkout";
import { Button, Group, linkButton, LoadError, Row, Skeleton } from "@/components/ui";
import { APPLY_STEPS, FEE, MISSING, submitBarber } from "@/lib/barbers";
import { count, t } from "@/lib/i18n";
import { isBarber, profileHref } from "@/lib/links";
import { feeCheckout } from "@/lib/pay";
import { SUPPORT_EMAIL } from "@/lib/site";
import { useApp } from "@/lib/store";
import { useMyBarber } from "@/lib/use-my-barber";

export default function Page() { return <Suspense><Apply /></Suspense>; }

function Apply() {
  const { me, ready, signedIn, requireAccount, showToast, refresh } = useApp();
  const { b, failed, load, editor, start, busy } = useMyBarber();
  const router = useRouter(), params = useSearchParams(), step = Math.min(Math.max(Number(params.get("step") ?? 0), 0), APPLY_STEPS.length);
  const go = (n: number) => { router.push(`/apply${n ? `?step=${n}` : ""}`); window.scrollTo(0, 0); };
  const [checkout, setCheckout] = useState<CheckoutSession | null>(null);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // After paying, Stripe tells our server; the page follows as soon as it knows.
  useEffect(() => { if (!confirming) return; const timer = setInterval(() => void load(), 2000); return () => clearInterval(timer); }, [confirming, load]);
  useEffect(() => { if (b?.status === "live" && confirming) { setConfirming(false); void refresh(); showToast(t("Your page is live")); router.replace("/dashboard"); } }, [b?.status, confirming, refresh, router, showToast]);

  if (!ready || (signedIn && b === undefined && !failed)) return <div className="px-4"><Skeleton className="h-[60px]" /><Skeleton className="mt-4 h-[300px]" /></div>;
  if (failed) return <LoadError text={t("We couldn't load your application. Check your connection and try again.")} onRetry={() => void load()} />;

  if (!b || !editor) return (
    <>
      <div className="px-4"><h1 className="text-largetitle font-bold">{t("Become a barber")}</h1><p className="mt-2 text-body text-muted">{t("Your own booking page, a calendar that fills itself, and deposits so people show up. No commission and no monthly fee today.")}</p></div>
      <Group header={t("How it works")} footer={t("If we can't approve you, you pay nothing.")}>
        <Row label={t("1. Apply for free")} sub={t("About 10 minutes: you, your shop, your services, 3 photos of your cuts. It saves as you go.")} />
        <Row label={t("2. We check your license")} sub={t("Usually within 2 business days.")} />
        <Row label={t("3. Pay {fee} once and go live", { fee: FEE })} sub={t("Your page goes live right away.")} />
      </Group>
      <Group header={t("You need")}><Row label={t("A barber license")} /><Row label={t("A chair in a licensed shop")} /><Row label={t("To be 18 or older")} /></Group>
      <div className="px-4 pt-6"><Button className="w-full" disabled={busy} onClick={async () => { if (!requireAccount()) return; await start(); await refresh(); go(1); }}>{t("Start your application")}</Button><p className="px-4 pt-3 text-footnote text-muted">{t("Every licensed barber who serves the community is welcome.")}</p></div>
    </>
  );

  if (isBarber({ barber: b.status })) return <Done title={t("Your page is live")} text={t("Everything else is in your Dashboard.")}><Link href="/dashboard" className={linkButton.filled}>{t("Dashboard")}</Link><Link href={profileHref(me)} className={linkButton.tinted}>{t("See your page")}</Link></Done>;
  if (b.status === "removed") return <Done title={t("Your page was taken down")} text={t("Write to {email} and we'll look at it with you.", { email: SUPPORT_EMAIL })}><a href={`mailto:${SUPPORT_EMAIL}`} className={linkButton.filled}>{t("Email us")}</a></Done>;
  if (b.status === "submitted" && step !== 3 && step !== 4) return <Done title={t("We're checking your application")} text={t("Usually within 2 business days. We'll email you and send an alert. You can still change your services, hours and photos.")}><Link href="/apply?step=3" className={linkButton.tinted}>{t("Services and hours")}</Link></Done>;
  if (b.status === "approved") {
    const pay = async () => { setSending(true); try { const r = await feeCheckout(); if (r.paid || r.confirming) setConfirming(true); else setCheckout(r as CheckoutSession); } catch (e) { showToast((e as Error).message); } finally { setSending(false); } };
    return (
      <>
        <Done title={confirming ? t("Finishing up") : t("You're approved")} text={confirming ? t("Your payment went through. Your page goes live in a moment.") : t("Pay the one-time {fee} fee and your page goes live right away. No commission, no monthly fee today.", { fee: FEE })}>{!confirming && <Button disabled={sending} onClick={() => void pay()}>{sending ? t("One moment…") : t("Pay {fee} and go live", { fee: FEE })}</Button>}<Link href={profileHref(me)} className={linkButton.tinted}>{t("See your page")}</Link></Done>
        <InAppCheckout session={checkout} title={t("Application fee")} onClose={() => setCheckout(null)} onComplete={() => { setTimeout(() => { setCheckout(null); setConfirming(true); }, 900); }} />
      </>
    );
  }

  const left = (i: number) => APPLY_STEPS[i].needs.filter((x) => b.missing.includes(x));
  if (!step) return (
    <>
      <div className="px-4"><h1 className="text-largetitle font-bold">{t("Your application")}</h1><p className="mt-1 text-body text-muted">{b.missing.length ? count(b.missing.length, "{n} thing left. It saves as you go.", "{n} things left. It saves as you go.") : t("Everything is in. Send it when you're ready.")}</p></div>
      {b.status === "changes" && b.reviewNote && <div className="note-warn mx-4 mt-4"><p className="text-headline">{t("What to change")}</p><p className="mt-1 whitespace-pre-line text-body">{b.reviewNote}</p></div>}
      <Group>{APPLY_STEPS.map((s, i) => { const n = left(i).length; return <Row key={s.key} label={`${i + 1}. ${t(s.title)}`} sub={n ? left(i).map((x) => t(MISSING[x])).join(", ") : t("Done")} onClick={() => go(i + 1)} chevron />; })}</Group>
      <div className="px-4 pt-6"><Button className="w-full" disabled={b.missing.length > 0 || sending} onClick={async () => { setSending(true); try { const r = await submitBarber(); if (r.sent) { window.scrollTo(0, 0); await refresh(); } await load(); } catch (e) { showToast((e as Error).message); } finally { setSending(false); } }}>{sending ? t("Sending…") : t("Send application")}</Button>
        <p className="px-4 pt-3 text-footnote text-muted">{t("Free to send. The {fee} fee is due only if we approve you. By sending, you agree to our terms.", { fee: FEE })}</p></div>
    </>
  );
  const s = APPLY_STEPS[step - 1], n = left(step - 1);
  return (
    <>
      <div className="px-4"><p className="text-subhead text-muted">{t("Step {n} of {all}", { n: step, all: APPLY_STEPS.length })}</p><h1 className="text-largetitle font-bold">{t(s.title)}</h1></div>
      {s.key === "you" && <AboutEditor e={editor} legal />}
      {s.key === "shop" && <ShopEditor e={editor} />}
      {s.key === "services" && <><ServicesEditor e={editor} /><h2 className="px-4 pt-8 text-title3">{t("Hours")}</h2><HoursEditor e={editor} /></>}
      {s.key === "photos" && <PhotosEditor e={editor} min />}
      <p className="px-8 pt-6 text-subhead text-muted" role="status">{busy ? t("Saving…") : n.length ? `${t("Still needed")}: ${n.map((x) => t(MISSING[x]).replace(/^./, (c) => c.toLowerCase())).join(", ")}` : t("This step is done. Saved.")}</p>
      <div className="flex gap-2 px-4 pt-4"><Button variant="tinted" className="flex-1" onClick={() => go(step - 1)}>{t("Back")}</Button><Button className="flex-1" onClick={() => go(step < APPLY_STEPS.length ? step + 1 : 0)}>{step < APPLY_STEPS.length ? t("Next") : t("Review and send")}</Button></div>
    </>
  );
}

const Done = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => <div className="px-4"><h1 className="text-largetitle font-bold">{title}</h1><p className="mt-2 text-body text-muted" role="status">{text}</p><div className="mt-6 flex flex-wrap gap-2">{children}</div></div>;

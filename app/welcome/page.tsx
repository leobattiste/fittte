"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { CaretLeft, CaretRight, Storefront, UsersThree, type Icon } from "@/components/icons";
import { useMyLocation } from "@/components/location";
import { Button, Skeleton } from "@/components/ui";
import { turnOnAlerts, useAlerts } from "@/lib/device-alerts";
import { LANGS, t } from "@/lib/i18n";
import { useApp } from "@/lib/store";

type Step = "goal" | "how" | "near" | "alerts";

/** A few short screens after making an account, the same as in the iPhone app: what they came for, how it works, location, notifications. */
export default function Welcome() {
  const router = useRouter(), { ready, signedIn, lang, changeLang, showToast } = useApp(), { locate, busy: finding } = useMyLocation(), { state } = useAlerts();
  const [step, setStep] = useState<Step>("goal"), [goal, setGoal] = useState<"book" | "barber">("book"), [askNear, setAskNear] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { if (ready && !signedIn) router.replace("/barbers"); }, [ready, signedIn, router]);
  // Asked only when the browser hasn't been asked before.
  useEffect(() => { if ("geolocation" in navigator) navigator.permissions?.query({ name: "geolocation" }).then((p) => setAskNear(p.state === "prompt")).catch(() => {}); }, []);
  if (!ready || !signedIn) return <div className="px-6"><Skeleton className="h-[320px]" /></div>;
  const path: Step[] = ["goal", "how", ...(askNear || step === "near" ? ["near" as const] : []), ...(state === "off" || step === "alerts" ? ["alerts" as const] : [])], at = path.indexOf(step);
  const finish = () => router.replace(goal === "barber" ? "/apply" : "/barbers"), next = () => { const n = path[at + 1]; if (n) setStep(n); else finish(); };
  const go = async (f: () => Promise<unknown>, then: () => void) => { setBusy(true); try { await f(); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); then(); } };
  const foot = (main: string, on: () => void, skip?: () => void) => <><Button className="w-full" disabled={busy || finding} onClick={on}>{main}</Button>{skip && <Button variant="tinted" className="w-full" disabled={busy || finding} onClick={skip}>{t("Not now")}</Button>}</>;
  const screens: Record<Step, { title: string; text?: string; body?: ReactNode; foot?: ReactNode }> = {
    goal: { title: t("What brings you here?"), text: t("You can do both later with the same account."), body: <>
      <div className="space-y-3">
        <Goal I={UsersThree} title={t("Find a barber")} text={t("Look through their cuts and prices, and book an open time.")} on={() => { setGoal("book"); setStep("how"); }} />
        <Goal I={Storefront} title={t("I'm a barber")} text={t("Your own page with your cuts, prices and hours. Clients book themselves while you work.")} on={() => { setGoal("barber"); setStep("how"); }} />
      </div>
      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={t("Language")}>{LANGS.map(([k, l]) => <button key={k} type="button" lang={k} aria-pressed={lang === k} onClick={() => changeLang(k)} className={lang === k ? "pick-on" : "pick"}>{l}</button>)}</div></> },
    how: goal === "book" ? { title: t("How booking works"), body: <Points list={[[t("Find your barber"), t("Search by city, service, price or language. Look through their cuts and reviews from people who really sat in the chair.")], [t("Pick a time that's open"), t("Every time you see is free right now. Nobody else can take it while you book.")], [t("Show up"), t("We remind you the day before. Pay in person, and leave a review after.")]]} />, foot: foot(t("Continue"), next) }
      : { title: t("Barbers: fill your chair, keep every dollar."), body: <Points list={[[t("Apply for free"), t("About 10 minutes: you, your shop, your services, 3 photos of your cuts. It saves as you go.")], [t("Preview it"), t("See your page exactly as clients will, before anyone else does.")], [t("14 days free"), t("Then $14.99 a month or $140.99 a year. Cancel anytime. No commission.")]]} />, foot: foot(t("Continue"), next) },
    near: { title: t("See who's near you"), text: t("Your location shows how far each barber is. We only look when you open Barbers or tap for it, and never keep it."), foot: foot(finding ? t("Finding you…") : t("Use my location"), () => void go(() => locate(), next), next) },
    alerts: { title: t("Know right away"), text: t("Get a notification when someone books, answers or writes to you."), foot: foot(busy ? t("One moment…") : t("Turn on notifications"), () => void go(turnOnAlerts, finish), finish) },
  };
  const s = screens[step];
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-60px)] w-full max-w-[520px] flex-col px-6 lg:min-h-[560px]">
      <div className="grid min-h-[46px] grid-cols-[46px_1fr_46px] items-center">
        {at > 0 ? <button type="button" aria-label={t("Back")} onClick={() => setStep(path[at - 1])} className="glass pressable grid h-[46px] w-[46px] place-items-center rounded-full"><CaretLeft className="h-5 w-5" /></button> : <span />}
        <div role="img" aria-label={t("Step {n} of {all}", { n: at + 1, all: path.length })} className="flex justify-center gap-1.5">{path.map((p, i) => <span key={p} className={`h-1 w-8 rounded-full ${i <= at ? "bg-ink" : "bg-chip"}`} />)}</div>
      </div>
      <div key={step} className="animate-fade flex flex-1 flex-col pt-6">
        <h1 className="text-[30px] font-semibold leading-[36px] tracking-[-0.02em]">{s.title}</h1>{s.text && <p className="mt-2 text-body text-muted">{s.text}</p>}
        {s.body && <div className="mt-6">{s.body}</div>}
        {s.foot && <div className="mt-auto grid gap-2.5 pt-8">{s.foot}</div>}
      </div>
    </div>
  );
}
const Goal = ({ I, title, text, on }: { I: Icon; title: string; text: string; on: () => void }) => <button type="button" onClick={on} className="card pressable flex w-full items-center gap-4 p-5 text-left"><I className="h-6 w-6 shrink-0" /><span className="min-w-0 flex-1"><span className="block text-headline">{title}</span><span className="mt-1 block text-subhead text-muted">{text}</span></span><CaretRight className="h-5 w-5 shrink-0 text-muted" /></button>;
const Points = ({ list }: { list: [string, string][] }) => <ol className="space-y-6">{list.map(([h, p], i) => <li key={h} className="flex gap-4"><span aria-hidden className="w-5 text-headline">{i + 1}</span><div><h2 className="text-headline">{h}</h2><p className="mt-1 text-body text-muted">{p}</p></div></li>)}</ol>;

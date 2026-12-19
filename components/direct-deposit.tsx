"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { getSupabase } from "@/lib/supabase";
import { Button } from "./ui";

export type Prefill = { fullName: string; phone: string; birthdate: string; city: string | null; state: string | null };
type Setup = { custom: boolean; key: string; email: string; ssn: boolean; support: boolean };
type Props = { prepare?: () => Promise<void>; userId: string; prefill?: Prefill; verify: (done: () => void) => ReactNode; fallback: () => void; onExit: () => void };
const style = "mt-1 block min-h-[46px] w-full rounded-full border border-line bg-transparent px-4 text-body font-normal";
const phoneNumber = (v: string) => "+1" + v.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

async function call(userId: string, data?: object) {
  const session = (await getSupabase()?.auth.getSession())?.data.session;
  if (!session || session.user.id !== userId) throw new Error();
  return fetch("/api/stripe/direct-deposit", {
    method: data ? "POST" : "GET", cache: "no-store",
    headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
}

export function DirectDeposit({ userId, prepare, prefill, verify, fallback, onExit }: Props) {
  const [setup, setSetup] = useState<Setup | undefined>(() => prepare ? { custom:true, key:"", email:"", ssn:true, support:true } : undefined);
  const initialForm = useRef(!!prepare);
  const [attempt, retry] = useState(0);
  const [challenge, setChallenge] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<string[]>();
  const [uncertain, setUncertain] = useState(false);
  const [extra, setExtra] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  // After an email check interrupts a step, pick that step back up instead of asking for another tap.
  const [resume, setResume] = useState(false);
  const submitRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    if (!resume || challenge) return;
    setResume(false);
    void submitRef.current();
  }, [resume, challenge]);
  const useFallback = useRef(fallback);
  useFallback.current = fallback;
  useEffect(() => {
    if (initialForm.current && attempt === 0) return;
    let active = true;
    setError("");
    call(userId).then(async res => {
      const body = await res.json();
      if (!active) return;
      if (res.status === 428) return setChallenge(true);
      if (!res.ok) return setError(body.error || "Unable to check your account.");
      if (body.custom === false) return useFallback.current();
      if (!body.key || !body.email) throw new Error();
      setSetup(body);
    }).catch(() => { if (active) setError("Unable to check your account. Sign in again or retry."); });
    return () => { active = false; };
  }, [attempt, userId]);
  if (challenge && !setup) return verify(() => { setChallenge(false); retry(n => n+1); });
  if (uncertain) return <div role="status" className="mt-5 space-y-3">
    <p className="text-body">We couldn’t confirm whether your details were saved. Check your account before entering them again.</p>
    <Button className="w-full" onClick={() => { setUncertain(false); setSetup(undefined); setReview(undefined); retry(n=>n+1); }}>Check deposit status</Button>
  </div>;
  if (extra) return <div className="mt-5"><p className="text-body">Your details were submitted. Complete any remaining verification to finish setup.</p><Button className="mt-3 w-full" onClick={fallback}>Continue verification</Button></div>;
  if (!setup) return <div className="mt-4 text-body" role="status">{error || "Checking your payout account…"}{error && <Button className="mt-3 w-full" onClick={() => retry(n=>n+1)}>Retry</Button>}</div>;

  const names = prefill?.fullName.trim().split(/\s+/) ?? [];
  const latest = new Date();
  latest.setFullYear(latest.getFullYear()-18);
  const field = (key: string, label: string, value = "", props: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <label className="block min-w-0 text-headline">{label}<input required data-field={key} className={style} defaultValue={value} autoComplete="off" {...props} /></label>;
  const digits = { inputMode: "numeric" as const, type: "password", autoComplete: "new-password" };
  const submit = async () => {
    if (challenge || sending.current || !form.current) return;
    const el = form.current;
    const v = (key: string) => el.querySelector<HTMLInputElement>('[data-field="' + key + '"]')?.value.trim() ?? "";
    const phone = phoneNumber(v("phone"));
    const routing = v("routing"), account = v("account");
    setError("");
    if (!review) {
      if (!/^\+1\d{10}$/.test(phone)) return setError("Enter a 10-digit US phone number.");
      if ([...el.querySelectorAll<HTMLInputElement>("input[required]")].some(i=>!i.value.trim())) return setError("Complete all required fields.");
      if (/^0+$/.test(routing) || [...routing].reduce((n,d,i)=>n+Number(d)*[3,7,1][i%3],0)%10) return setError("Check your nine-digit routing number.");
      if (account !== v("repeat")) return setError("The account numbers don’t match.");
      if (latest.toISOString().slice(0,10) < v("dob") || Number(v("dob").slice(0,4)) < 1900) return setError("Check your birth date. Partners must be 18 or older.");
      if (!" AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI ".includes(" "+v("state").toUpperCase()+" ")) return setError("Enter a valid two-letter US state or territory code.");
      if (!setup.key) {
        sending.current = true;
        setBusy(true);
        try {
          try { await prepare?.(); } catch { return setError("Unable to save your draft. Check your connection and retry."); }
          if (!mounted.current) return;
          const session = (await getSupabase()?.auth.getSession())?.data.session;
          if (!session || session.user.id !== userId) return setError("Sign in again to continue.");
          const res = await fetch("/api/stripe/connect?view=deposit", {
            method:"POST", headers:{ Authorization:"Bearer " + session.access_token },
          });
          const body = await res.json();
          if (!mounted.current) return;
          if (res.status === 428) { setChallenge(true); return; }
          if (!res.ok) return setError(body.error || "We couldn’t prepare direct deposit. Please retry.");
          const status = await call(userId);
          const next = await status.json();
          if (!mounted.current) return;
          if (status.status === 428) { setChallenge(true); return; }
          if (!status.ok) return setError(next.error || "Unable to check your deposit details.");
          if (next.custom === false) return fallback();
          if (!next.key || !next.email) throw new Error();
          setSetup(next);
        } catch { return setError("Unable to prepare direct deposit. Check your connection and retry."); }
        finally { sending.current = false; setBusy(false); }
      }
      setReview([v("first")+" "+v("last"), v("dob"), phone, [v("street"),v("unit"),v("city"),v("state").toUpperCase(),v("zip")].filter(Boolean).join(", "), v("holder"), "••••• "+routing.slice(-4), v("kind")+" •••• "+account.slice(-Math.min(4,account.length-2))]);
      return;
    }
    if (account !== v("repeat") || !/^[0-9]{4,17}$/.test(account) || !/^[0-9]{9}$/.test(routing)) { setReview(undefined); return setError("Review your bank details again."); }
    if (!el.querySelector<HTMLInputElement>("[data-consent]")?.checked) return setError("Confirm the agreement to continue.");
    let submitted = false;
    sending.current = true;
    setBusy(true);
    try {
      const stripe = await loadStripe(setup.key);
      if (!stripe) throw new Error();
      const [year,month,day] = v("dob").split("-").map(Number);
      const identity = await stripe.createToken("account", {
        business_type: "individual", tos_shown_and_accepted: true,
        individual: {
          first_name: v("first"), last_name: v("last"), dob: { year,month,day }, email: setup.email, phone,
          address: { country: "US", line1: v("street"), line2: v("unit") || undefined, city: v("city"), state: v("state").toUpperCase(), postal_code: v("zip") },
          ...(setup.ssn ? { ssn_last_4: v("ssn") } : {}),
        }
      });
      if (!identity.token) return setError("Check your personal details and try again.");
      const bankData = { country: "US", currency: "usd", account_holder_type: "individual" as const, account_holder_name: v("holder"), routing_number: routing, account_number: account, account_type: v("kind").toLowerCase() as "checking" | "savings" };
      const bank = await stripe.createToken("bank_account", bankData);
      if (!bank.token) return setError("Check your bank details and try again.");
      if (!mounted.current) return;
      submitted = true;
      const res = await call(userId, { identity: identity.token.id, bank: bank.token.id, accepted: true, ...(setup.support ? { support: phone } : {}) });
      const result = await res.json();
      if (res.status === 428) { setChallenge(true); return; }
      if (res.status >= 500 || res.status === 409) { setUncertain(true); return; }
      if (!res.ok) return setError(result.error || "Reopen setup to check your details.");
      el.reset();
      setReview(undefined);
      if (!mounted.current) return;
      if (result.complete) onExit(); else setExtra(true);
    } catch { if (submitted) setUncertain(true); else setError("We couldn’t connect to secure verification. Check your connection and retry."); }
    finally { sending.current = false; setBusy(false); }
  };
  submitRef.current = submit;
  return <>
    {challenge && verify(() => { setChallenge(false); setResume(true); })}
    <form hidden={challenge} ref={form} className="mt-5 space-y-4 sentry-block" autoComplete="off" data-sentry-block="" data-private="true" onSubmit={e=>{e.preventDefault(); void submit();}}>
    <fieldset hidden={!!review} disabled={busy || !!review} className="min-w-0 space-y-4">
      <legend className="text-title3 font-semibold">Personal information</legend>
      <p className="text-body text-charcoal-60">Use your legal name and home address. Your bank details stay off your public profile.</p>
      {field("first","First name",names[0])}
      {field("last","Last name",names.slice(1).join(" "))}
      {field("dob","Date of birth",prefill?.birthdate,{type:"date",min:"1900-01-01",max:latest.toISOString().slice(0,10)})}
      {field("phone","Phone number",prefill?.phone,{type:"tel"})}
      {setup.support && <p className="text-body text-charcoal-60">If required for customer support, this number may appear on receipts.</p>}
      {field("street","Street address")}
      {field("unit","Apartment or unit (optional)","",{required:false})}
      {field("city","City",prefill?.city ?? "")}
      <div className="grid grid-cols-2 gap-3">{field("state","State",prefill?.state ?? "",{pattern:"[A-Za-z]{2}",placeholder:"FL",maxLength:2})}{field("zip","ZIP code","",{inputMode:"numeric",pattern:"[0-9]{5}",maxLength:5})}</div>
      {setup.ssn && field("ssn","Last four digits of SSN","",{...digits,pattern:"[0-9]{4}",maxLength:4})}
      <h2 className="border-t border-line pt-5 text-title3 font-semibold">Bank information</h2>
      {field("holder","Account holder’s name",prefill?.fullName)}
      <label className="block text-headline">Account type<select data-field="kind" className={style}><option>Checking</option><option>Savings</option></select></label>
      {field("routing","Routing number","",{inputMode:"numeric",pattern:"[0-9]{9}",maxLength:9})}
      {field("account","Account number","",{...digits,pattern:"[0-9]{4,17}",maxLength:17})}
      {field("repeat","Confirm account number","",{...digits,pattern:"[0-9]{4,17}",maxLength:17})}
      <p className="text-body text-charcoal-60">Your bank numbers and SSN digits go directly to Stripe. Fittte doesn’t save them in your draft.</p>
    </fieldset>
    {review && <div className="space-y-4">
      <h2 className="text-title3 font-semibold">Review direct deposit</h2>
      <dl className="divide-y divide-line">{review.map((item,i)=><div key={i} className="flex justify-between gap-3 py-3 text-body"><dt className="text-charcoal-60">{["Legal name","Date of birth","Phone","Address","Account holder","Routing number","Bank account"][i]}</dt><dd className="min-w-0 break-words text-right">{item}</dd></div>)}</dl>
      <label className="flex items-start gap-3 text-body"><input type="checkbox" data-consent required disabled={busy} className="mt-1 h-5 w-5 shrink-0" /><span>I confirm these details are accurate and agree to the <a className="underline" href="https://stripe.com/connect-account/legal" target="_blank" rel="noopener noreferrer">Stripe Connected Account Agreement</a>. See the <a className="underline" href="https://stripe.com/privacy" target="_blank" rel="noopener noreferrer">privacy policy</a>.</span></label>
      <Button type="button" variant="tinted" className="w-full" disabled={busy} onClick={()=>{setReview(undefined);setError("");}}>Edit details</Button>
    </div>}
    {error && <p role="alert" className="text-body">{error}</p>}
    <Button type="submit" disabled={busy} className="w-full">{busy ? (review ? "Submitting…" : "Checking details…") : review ? "Confirm direct deposit" : "Review details"}</Button>
    {error && review && <Button type="button" disabled={busy} variant="tinted" className="w-full" onClick={fallback}>Continue with secure verification</Button>}
  </form></>;
}

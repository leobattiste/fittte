"use client";
import { safePath } from "@/lib/safe-path";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppleLogo, Eye, EyeSlash } from "@/components/icons";
import { signInWithAppleWeb, useAppleWeb } from "@/lib/apple-web";
import { t } from "@/lib/i18n";
import { SUPPORT_EMAIL } from "@/lib/site";
import { useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { Button } from "@/components/ui";
import { requestEmailCode, verifyEmailCode } from "@/lib/email-codes";

export function SignInPageBody() {
  return <Suspense><SignIn /></Suspense>;
}

/** The same form, shown in a modal sheet. After signing in it returns to the page you were on. */
export function SignInModalBody({ next, startMode }: { next: string; startMode: "in" | "up" }) {
  return <Suspense><SignIn nextOverride={next} modeOverride={startMode} /></Suspense>;
}

const setupPath = (next: string | null) => `/profile/account?setup=1${next && next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`;

function SignIn({ nextOverride, modeOverride }: { nextOverride?: string; modeOverride?: "in" | "up" } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const next = nextOverride ?? params.get("next");
  const { showToast } = useApp(), apple = useAppleWeb();
  const [mode, setMode] = useState<"up" | "in">(modeOverride ?? (params.get("mode") === "up" ? "up" : "in"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | "confirm" | "signin">(null);
  const [code, setCode] = useState("");
  const [codeCooldown, setCodeCooldown] = useState(0);
  const sendingCode = useRef(false);
  useEffect(() => {
    if (!codeCooldown) return;
    const timer = setTimeout(() => setCodeCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [codeCooldown]);
  const sendEmailCode = async () => {
    if (busy || sendingCode.current || codeCooldown || !emailOk) return;
    const sb = getSupabase();
    if (!sb) return;
    sendingCode.current = true; setBusy(true); setError(null);
    try {
      const { error: failure } = await requestEmailCode(sb.auth, email);
      const result = { sent: !failure || ["user_not_found", "otp_disabled", "signup_disabled"].includes(failure.code ?? ""), limited: failure?.status === 429, message: failure?.status === 429 ? t("Too many requests. Wait a few minutes and try again.") : t("We couldn’t send your code. Try again shortly.") };
      if (!result.sent) { setError(result.message); if (result.limited) setCodeCooldown(60); return; }
      setCode(""); setCodeCooldown(60); setSent("signin");
    } catch { setError(t("We couldn't send your sign-in code. Check your connection and try again.")); }
    finally { sendingCode.current = false; setBusy(false); }
  };

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const valid = emailOk && password.length >= 8;

  const switchTo = (m: "up" | "in") => { setMode(m); setError(null); setPassword(""); };

  /** New accounts go to profile setup; existing ones to their home page (a barber's Dashboard, or Barbers) unless their profile is incomplete. */
  const routeAfter = async (userId: string | undefined, isNew: boolean) => {
    const target = safePath(next);
    if (isNew) return router.replace(setupPath(target));
    if (target && target !== "/") return router.replace(target);
    const sb = getSupabase();
    if (sb && userId) {
      const { data } = await sb.from("profiles").select("username, display_name").eq("id", userId).maybeSingle();
      if (!data?.username || !data.display_name) return router.replace("/profile/account?setup=1");
    }
    router.replace("/home");
  };

  const submit = async () => {
    if (!valid || busy) return;
    setError(null);
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true);
    try {
      const e = email.trim().toLowerCase();
      if (mode === "up") {
        const res = await sb.auth.signUp({
          email: e, password,
          options: { emailRedirectTo: `${location.origin}${setupPath(safePath(next))}` },
        });
        if (res.error) return setError(t(res.error.message));
        // Supabase answers like this, and sends nothing, when the address already has a confirmed account.
        if (res.data.user && !res.data.session && !res.data.user.identities?.length) { setMode("in"); return setError(t("You may already have an account with this email. Sign in, or tap Forgot password.")); }
        if (!res.data.session) { setCodeCooldown(60); setCode(""); return setSent("confirm"); }
        showToast(t("Welcome"));
        return routeAfter(res.data.user?.id, true);
      }
      const res = await sb.auth.signInWithPassword({ email: e, password });
      if (res.error?.code === "email_not_confirmed") {
        const confirmation = await sb.auth.resend({ type: "signup", email: e });
        if (confirmation.error) return setError(t("We couldn’t send your confirmation code. Try again shortly."));
        setCode(""); setCodeCooldown(60); setSent("confirm"); return;
      }
      if (res.error) return setError(res.error.message === "Invalid login credentials" ? t("That email and password don't match. Try again, or tap Forgot password.") : res.error.code === "user_banned" ? t("This account is suspended. Email {email}.", { email: SUPPORT_EMAIL }) : res.error.message);
      showToast("Signed in");
      routeAfter(res.data.user?.id, false);
    } catch { setError(t("Check your connection and try again.")); }
    finally { setBusy(false); }
  };

  const withApple = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const who = await signInWithAppleWeb(); if (!who) return;
      showToast(t(who.isNew ? "Welcome" : "Signed in"));
      await routeAfter(who.id, who.isNew);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const recoverAccount = async () => {
    if (!emailOk) return setError(t("Enter your email address to get a sign-in code. You can change your password in Profile after signing in."));
    await sendEmailCode();
  };
  const confirmAuthCode = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy || !/^\d{6}$/.test(code)) return;
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); setError(null);
    try {
      const result = await verifyEmailCode(sb.auth, email, code);
      if (result.error || !result.user) { setError(result.error); return; }
      setCode(""); await routeAfter(result.user.id, sent === "confirm");
    } catch { setError(t("Check your connection and try again.")); }
    finally { setBusy(false); }
  };
  const resendAuthCode = async () => {
    if (busy || codeCooldown) return;
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); setError(null);
    try {
      const result = sent === "confirm" ? await sb.auth.resend({ type: "signup", email: email.trim().toLowerCase() }) : await requestEmailCode(sb.auth, email);
      if (result.error) { setError(result.error.status === 429 ? t("Too many requests. Wait a few minutes and try again.") : t("We couldn’t send a new code. Try again shortly.")); return; }
      setCode(""); setCodeCooldown(60);
    } catch { setError(t("Check your connection and try again.")); }
    finally { setBusy(false); }
  };

  if (sent) return (
    <div className="px-4 pt-0.5">
      <h1 className="text-title3 font-semibold">{t("Enter your email code")}</h1>
      <p className="mt-2 text-body text-muted">{t(sent === "confirm" ? t("We sent a 6-digit code to {email}.") : t("If {email} has an account, a 6-digit code is on its way."), { email: email.trim().toLowerCase() })}</p>
      <form onSubmit={confirmAuthCode} className="mt-5">
        <label className="block text-subhead text-muted">{t("Email code")}<input autoFocus aria-label={t("Email code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} className="field mt-2 tracking-[.3em]" /></label>
        {error && <p role="alert" className="mt-3 text-subhead text-danger">{t(error)}</p>}
        <Button type="submit" disabled={busy || code.length !== 6} className="mt-4 w-full">{busy ? t("Checking…") : t("Verify code")}</Button>
      </form>
      <Button variant="tinted" onClick={resendAuthCode} disabled={busy || codeCooldown > 0} className="mt-3 w-full">{codeCooldown ? t("Resend code in {n}s", { n: codeCooldown }) : t("Resend code")}</Button>
      <button disabled={busy} onClick={() => { setSent(null); setCode(""); setError(null); }} className="mt-4 min-h-[46px] text-body underline underline-offset-4">{t("Use a different email")}</button>
    </div>
  );

  return (
    <div className="px-4">
      <h1 className="sr-only">{mode === "in" ? t("Welcome back") : t("Create an account")}</h1>
      {mode === "in" && <p className="text-body text-muted">{t("Sign in to your account to continue.")}</p>}

      {apple && <>
        <button type="button" disabled={busy} onClick={withApple} className="pressable mt-5 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-ink text-body font-semibold text-paper"><AppleLogo filled className="h-5 w-5" />{t("Continue with Apple")}</button>
        <p className="mt-5 text-center text-body text-muted">{t("or use your email")}</p>
      </>}

      <form className="mt-6 flex flex-col gap-5" onSubmit={(ev) => { ev.preventDefault(); submit(); }}>
        <label className="block">
          <span className="mb-2 block px-4 text-subhead text-muted">{mode === "in" ? t("Email address") : t("Enter your email")}</span>
          <input disabled={busy} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder={mode === "in" ? t("Enter your email address") : "you@example.com"}
            className="field" />
        </label>

        <label className="block">
          <span className="mb-2 block px-4 text-subhead text-muted">{mode === "up" ? t("Create a password") : t("Password")}</span>
          <span className="relative block">
            <input disabled={busy} type={show ? "text" : "password"} autoComplete={mode === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "up" ? t("At least 8 characters") : t("Enter your password")}
              className="field pr-[52px]" />
            <button type="button" onClick={() => setShow((x) => !x)} aria-label={show ? t("Hide password") : t("Show password")} className="absolute right-1 top-0 grid h-[50px] w-[46px] place-items-center text-muted">
              {show ? <EyeSlash className="h-6 w-6" /> : <Eye className="h-6 w-6" />}
            </button>
          </span>
        </label>

        {mode === "in" && (
          <button type="button" onClick={recoverAccount} disabled={busy || codeCooldown > 0} className="-my-3 min-h-[44px] self-end text-body text-ink">{codeCooldown ? t("Try again in {n}s", { n: codeCooldown }) : t("Forgot password?")}</button>
        )}
        {error && <p className="text-footnote text-danger" role="alert">{t(error)}</p>}

        <Button type="submit" className="w-full" disabled={!valid || busy}>{busy ? t("One moment…") : mode === "up" ? t("Sign up") : t("Sign in")}</Button>
      </form>

      {(mode === "up" || apple) && (
        <p className="mt-4 text-center text-footnote text-muted">
          {t("By signing up you agree to these:")}{" "}
          <Link href="/legal/terms" className="underline underline-offset-2">{t("Terms of service")}</Link>,{" "}
          <Link href="/legal/privacy" className="underline underline-offset-2">{t("Privacy policy")}</Link>.
        </p>
      )}
      <p className="mt-5 text-center text-body text-muted">
        {mode === "in" ? t("New here?") : t("Already have an account?")}{" "}
        <button disabled={busy} onClick={() => switchTo(mode === "in" ? "up" : "in")} className="min-h-[44px] text-ink underline underline-offset-4">{mode === "in" ? t("Sign up") : t("Sign in")}</button>
      </p>
    </div>
  );
}

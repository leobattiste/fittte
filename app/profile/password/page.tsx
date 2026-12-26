"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { getSupabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { changePasswordWithCode, requestEmailCode } from "@/lib/email-codes";

export default function PasswordSettings() {
  const router = useRouter();
  const { showToast } = useApp();
  const [target, setTarget] = useState<{ id: string; email: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(n => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const send = async () => {
    if (busy || cooldown) return;
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); setError(null);
    try {
      const user = await sb.auth.getUser();
      if (user.error || !user.data.user?.email) { router.replace("/sign-in"); return; }
      const result = await requestEmailCode(sb.auth, user.data.user.email);
      if (result.error) { setError(result.error.status === 429 ? t("Too many requests. Wait a few minutes and try again.") : t("We couldn’t send your code. Try again shortly.")); setCooldown(60); return; }
      setTarget({ id: user.data.user.id, email: user.data.user.email }); setCode(""); setCooldown(60);
    } catch { setError(t("Check your connection and try again.")); }
    finally { setBusy(false); }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy || !target || code.length !== 6 || password.length < 8 || password !== confirm) return;
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); setError(null);
    try {
      const result = await changePasswordWithCode(sb.auth, target, code, password);
      if (!result.saved) { setCode(""); setError(result.error); return; }
      setPassword(""); setConfirm(""); setCode(""); showToast("Password changed"); router.replace("/profile");
    } catch { setError(t("Check your connection and request a new code before trying again.")); setCode(""); }
    finally { setBusy(false); }
  };
  const input = "field mt-2 font-normal";
  return <><div className="px-4 pt-5">
    <p className="text-body text-muted">{t("Confirm your account with an email code before changing your password.")}</p>
    {!target ? <Button onClick={send} disabled={busy || cooldown > 0} className="mt-5 w-full">{busy ? t("Sending…") : cooldown ? t("Try again in {n}s", { n: cooldown }) : t("Send verification code")}</Button> : <>
      <p className="mt-4 text-body">{t("We sent a 6-digit code to {email}.", { email: target.email })}</p>
      <form onSubmit={save} className="mt-4 flex flex-col gap-4">
        <label className="text-subhead text-muted">{t("Email code")}<input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))} className={input} /></label>
        <label className="text-subhead text-muted">{t("New password")}<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} className={input} /></label>
        <label className="text-subhead text-muted">{t("Confirm new password")}<input type="password" autoComplete="new-password" minLength={8} value={confirm} onChange={e=>setConfirm(e.target.value)} className={input} /></label>
        <p className="text-footnote text-muted">{t("Use at least 8 characters.")}</p>
        {confirm && confirm !== password && <p className="text-subhead text-danger">{t("Passwords don’t match.")}</p>}
        <Button type="submit" disabled={busy || code.length!==6 || password.length<8 || confirm!==password}>{busy ? t("Checking…") : t("Verify code and change password")}</Button>
      </form>
      <Button variant="tinted" onClick={send} disabled={busy || cooldown>0} className="mt-3 w-full">{cooldown ? t("Resend code in {n}s", { n: cooldown }) : t("Resend code")}</Button>
    </>}
    {error && <p role="alert" className="mt-4 text-subhead text-danger">{t(error)}</p>}
  </div></>;
}

"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { t } from "@/lib/i18n";
import { codeError } from "@/lib/email-codes";
import { useApp } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { Button } from "./ui";

/** A new sign-in email: a code to the new address, then, when the account asks for it, one to the old address too. */
export function ChangeEmail() {
  const { me, showToast, refresh } = useApp(), router = useRouter();
  const [next, setNext] = useState(""), [old, setOld] = useState(""), [ask, setAsk] = useState<null | "new" | "old">(null), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const to = next.trim().toLowerCase(), good = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to) && to !== me.email.toLowerCase();
  const send = async () => {
    setBusy(true); setError(null);
    const { error: e } = await getSupabase()!.auth.updateUser({ email: to }).catch(() => ({ error: { status: 0, code: "" } }));
    setBusy(false);
    if (e) return setError(e.status === 429 ? t("Too many requests. Wait a few minutes and try again.") : e.code === "email_exists" ? t("Another account uses that email.") : t("We couldn’t send your code. Try again shortly."));
    setOld(me.email); setCode(""); setAsk("new");
  };
  const check = async () => {
    const auth = getSupabase()!.auth; setBusy(true); setError(null);
    try {
      const { error: e } = await auth.verifyOtp({ email: ask === "old" ? old : to, token: code, type: "email_change" });
      setCode(""); if (e) return setError(t(codeError(e)));
      await auth.refreshSession();
      const { data } = await auth.getUser();
      if (data.user?.email?.toLowerCase() === to) { await refresh(); showToast(t("Email changed")); router.replace("/settings/account"); }
      else if (ask === "new") setAsk("old"); else setError(t("We couldn't verify that code. Use the latest code, or request a new one."));
    } catch { setError(t("Check your connection and try again.")); } finally { setBusy(false); }
  };
  return (
    <form className="px-4 pt-5" onSubmit={(e) => { e.preventDefault(); if (!busy) void (ask ? check() : send()); }}>
      {!ask ? <><p className="px-4 text-body text-muted [overflow-wrap:anywhere]">{t("You sign in with {email}.", { email: me.email })}</p>
        <label className="mt-5 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("New email")}</span><input type="email" autoComplete="email" autoCapitalize="none" value={next} onChange={(e) => setNext(e.target.value)} className="field" /></label>
        <Button type="submit" className="mt-4 w-full" disabled={!good || busy}>{busy ? t("Sending…") : t("Send code")}</Button></>
        : <><p className="px-4 text-body [overflow-wrap:anywhere]">{ask === "new" ? t("We sent a 6-digit code to {email}.", { email: to }) : t("One more, to be sure it's you. Enter the code we sent to {email}.", { email: old })}</p>
          <label key={ask} className="mt-5 block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Email code")}</span><input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="field" /></label>
          <Button type="submit" className="mt-4 w-full" disabled={busy || code.length !== 6}>{busy ? t("Checking…") : t("Confirm")}</Button>
          <Button type="button" variant="tinted" className="mt-2.5 w-full" disabled={busy} onClick={() => { setAsk(null); setError(null); }}>{t("Start over")}</Button></>}
      {error && <p role="alert" className="px-4 pt-3 text-subhead text-danger">{error}</p>}
    </form>
  );
}

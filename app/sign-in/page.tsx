"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { SignInPageBody } from "@/components/sign-in-form";
import { t } from "@/lib/i18n";
import { NAME, WELCOME_PHOTO } from "@/lib/site";
import { useApp } from "@/lib/store";

export default function SignInPage() { return <Suspense><Enter /></Suspense>; }

/** Opened by itself, it's the iPhone app's first screen: the photo, the logo and three ways in. Sent here to finish something, it's the form right away. */
function Enter() {
  const params = useSearchParams(), router = useRouter(), { ready, signedIn } = useApp(), form = params.has("next") || params.has("mode");
  // Someone already signed in has nothing to do here. Signing in or up from this page goes on from the form itself.
  const looked = useRef(false);
  useEffect(() => { if (!ready || looked.current) return; looked.current = true; if (!form && signedIn) router.replace("/barbers"); }, [form, ready, signedIn, router]);
  if (form) return <SignInPageBody />;
  const open = (mode: "in" | "up") => window.dispatchEvent(new CustomEvent("open-auth", { detail: mode }));
  return (
    <div className="fixed inset-0 z-50 flex !max-w-none flex-col justify-end bg-black text-white">
      <img src={WELCOME_PHOTO} alt="" className="absolute inset-0 h-full w-full object-cover object-[38%_0%] lg:object-[50%_22%]" />
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.05)_30%,rgba(0,0,0,.55)_58%,rgba(0,0,0,.94)_86%)]" />
      <div className="relative mx-auto w-full max-w-[430px] px-6 pb-[calc(16px+var(--safe-bottom))]">
        <h1 aria-label={NAME} className="text-center text-[60px] leading-none" style={{ fontFamily: "'Rubik Spray Paint', system-ui" }}>{NAME.toLowerCase()}</h1>
        <p className="mt-3 text-center text-title3">{t("Find and book your barber.")}</p>
        <div className="mt-8 grid gap-2.5">
          <button type="button" onClick={() => open("up")} className="pressable min-h-[50px] rounded-full bg-white text-body font-semibold text-black">{t("Create an account")}</button>
          <button type="button" onClick={() => open("in")} className="theme-dark glass-ctl pressable min-h-[50px] rounded-full text-body text-white">{t("Sign in")}</button>
          <Link href="/barbers" className="grid min-h-[46px] place-items-center text-body">{t("Look around first")}</Link>
        </div>
        <p className="flex justify-center gap-4 text-[11px] text-white/70">{([["Terms", "/legal/terms"], ["Community rules", "/legal/guidelines"], ["Privacy", "/legal/privacy"]] as const).map(([l, to]) => <Link key={to} href={to} className="py-2">{t(l)}</Link>)}</p>
      </div>
    </div>
  );
}

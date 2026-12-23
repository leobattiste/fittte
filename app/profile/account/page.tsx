"use client";
import { safePath } from "@/lib/safe-path";
import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { NavBar } from "@/components/ui";
import { ProfileForm } from "@/components/profile-form";

export default function Page() { return <Suspense><SetupProfile /></Suspense>; }

/** First-run profile setup after sign-up. Editing later happens in the Edit profile sheet. */
function SetupProfile() {
  const params = useSearchParams();
  const setup = params.get("setup") === "1";
  const { signedIn, ready } = useApp();
  const router = useRouter();
  useEffect(() => { if (!setup) router.replace("/profile?edit=1"); }, [setup, router]);
  if (!setup || !ready || !signedIn) return null;
  return (
    <>
      <NavBar small title="Set up your profile" />
      <ProfileForm setup next={safePath(params.get("next")) ?? undefined} />
    </>
  );
}

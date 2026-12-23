"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Dumbbell, Edit, Mail, Lock, LayoutDashboard, ShieldCheck } from "@/components/hi";
import { useApp } from "@/lib/store";
import { partnerCta } from "@/lib/links";
import { useIdentityCheck } from "@/components/identity-check";
import { Group, Row } from "@/components/ui";
import { EditProfileSheet } from "@/components/edit-profile-sheet";

export default function Page() { return <Suspense><AccountSettings /></Suspense>; }

function AccountSettings() {
  const { me } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  useEffect(() => { if (params.get("edit") === "1") { setEdit(true); router.replace("/profile"); } }, [params, router]);

  return (
    <>
      <Group header="Account">
        <Row icon={<Edit className="h-6 w-6" />} label="Edit profile" sub="Photo, name, bio and links" onClick={() => setEdit(true)} chevron />
        <Row icon={<Mail className="h-6 w-6" />} label={<span className="break-all">{me.email || "Not set"}</span>} />
        <Row icon={<Lock className="h-6 w-6" />} label="Change password" href="/profile/password" />
      </Group>

      <Group header="Partner" footer={me.partner ? "Your partner profile, bookings, customers, reviews and payouts are in Dashboard." : undefined}>
        {me.partner
          ? <Row icon={<LayoutDashboard className="h-6 w-6" />} label="Dashboard" href="/dashboard" />
          : <Row icon={<Dumbbell className="h-6 w-6" />} label={partnerCta(me)} sub={me.application?.started ? "Your draft is saved. Pick up where you left off." : "Set up your profile, pay a one-time $39 fee, then connect payouts"} href="/dashboard" />}
        {(me.partner || me.application?.started) && <IdentityRow />}
      </Group>

      <EditProfileSheet open={edit} onClose={() => setEdit(false)} />
    </>
  );
}

/** Optional photo ID check, available anytime after starting the partner application. */
function IdentityRow() {
  const id = useIdentityCheck();
  return <Row icon={<ShieldCheck className="h-6 w-6" />} label={id.status === "verified" ? "ID verified" : "Verify your identity"}
    sub={id.status === "verified" ? "Clients see an ID-verified badge on your profile." : id.label}
    onClick={id.action && !id.busy && !id.checking ? () => void id.start() : undefined} chevron={Boolean(id.action)} />;
}

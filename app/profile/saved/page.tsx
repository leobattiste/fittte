"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BarberCard } from "@/components/barber-bits";
import { Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import { savedBarbers, type Barber } from "@/lib/barbers";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";

export default function Saved() {
  const { ready, signedIn } = useApp();
  const [list, setList] = useState<Barber[] | null>(null), [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); savedBarbers().then(setList).catch(() => setFailed(true)); }, []);
  useEffect(() => { if (ready && signedIn) load(); }, [ready, signedIn, load]);
  if (failed) return <LoadError text={t("We couldn't load this. Check your connection and try again.")} onRetry={load} />;
  if (!list) return <Skeleton className="mx-4 mt-4 h-[320px]" />;
  if (!list.length) return <Empty title={t("No saved barbers")} text={t("Tap the bookmark on a barber to keep them here.")} action={<Link href="/barbers" className={linkButton.tinted}>{t("Find a barber")}</Link>} />;
  return <div className="grid gap-4 px-4 pt-4 sm:grid-cols-2">{list.map((b) => <BarberCard key={b.id} b={b} />)}</div>;
}

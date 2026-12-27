"use client";
import { notFound, useParams } from "next/navigation";
import { SETTINGS } from "@/components/settings";
import { Skeleton } from "@/components/ui";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";

/** One settings page. The list of them is the Profile page. */
export default function SettingsPage() {
  const { page } = useParams<{ page: string }>(), { ready } = useApp(), s = Object.hasOwn(SETTINGS, page) ? SETTINGS[page] : null;
  if (!s) notFound();
  return <><h1 className="sr-only">{t(s.title)}</h1>{ready ? <s.Page /> : <div className="px-4 pt-3"><Skeleton className="h-[220px]" /></div>}</>;
}

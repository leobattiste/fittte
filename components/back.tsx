"use client";
import { useRouter } from "next/navigation";
import { CaretLeft } from "@/components/icons";
import { t } from "@/lib/i18n";

/** Pages opened in this visit, so Back never leaves the site from a link someone was sent. */
let opened = 0;
export const pageOpened = () => { opened += 1; };

/** The round button that goes back to where this page was opened from, or to `home` when it was opened from a link. */
export function BackButton({ home }: { home: string }) {
  const router = useRouter();
  return <button type="button" onClick={() => { if (opened > 1) router.back(); else router.push(home); }} aria-label={t("Back")} className="glass pressable grid h-11 w-11 shrink-0 place-items-center rounded-full"><CaretLeft className="h-6 w-6" /></button>;
}

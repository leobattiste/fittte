"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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

/** Puts a page's own button at the end of the back button's line. */
export function HeaderSlot({ children }: { children: React.ReactNode }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  useEffect(() => setAt(document.getElementById("header-slot")), []);
  return at && createPortal(children, at);
}

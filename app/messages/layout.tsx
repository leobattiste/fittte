"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import { t } from "@/lib/i18n";
import Messages from "./page";

/** Desktop: inbox on the left, the open conversation on the right. Phones: one page at a time. */
export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const root = path === "/messages";
  return (
    <div className="lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-x-8">
      <div className="hidden lg:sticky lg:top-6 lg:block lg:max-h-[calc(100dvh-140px)] lg:overflow-y-auto lg:no-scrollbar"><Messages /></div>
      <div className={clsx("min-w-0", root && "lg:hidden")}>{children}</div>
      {root && (
        <div className="hidden min-h-[420px] place-items-center card p-8 text-center lg:grid">
          <div>
            <p className="text-title3 font-semibold">{t("Select a conversation")}</p>
            <p className="mt-1 text-subhead text-muted">{t("Choose one on the left. To start a new one, open a barber's page and tap Message.")}</p>
            <Link href="/barbers" className="mt-4 pressable inline-flex h-[50px] items-center rounded-full bg-chip px-5 text-body">{t("Find a barber")}</Link>
          </div>
        </div>
      )}
    </div>
  );
}

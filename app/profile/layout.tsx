"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "@/components/hi";
import { t } from "@/lib/i18n";

const TITLES: Record<string, string> = { "/profile": "Settings", "/profile/account": "Your profile", "/profile/saved": "Saved barbers", "/profile/bookings": "Your own bookings", "/profile/password": "Change password", "/profile/notifications": "Notifications", "/profile/blocked": "Messages and blocked people" };
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname(), root = path === "/profile" || path === "/profile/account";
  return <div className="min-w-0"><div className="flex items-center gap-3 px-4 pb-1">{!root && <Link href="/profile" aria-label={t("Back")} className="glass pressable grid h-11 w-11 shrink-0 place-items-center rounded-full"><ChevronLeft className="h-6 w-6" /></Link>}<h1 className="text-largetitle font-bold">{t(TITLES[path] ?? "Settings")}</h1></div>{children}</div>;
}

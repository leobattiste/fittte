"use client";
import { usePathname } from "next/navigation";
import { t } from "@/lib/i18n";

const TITLES: Record<string, string> = { "/profile/account": "Your profile", "/profile/saved": "Saved barbers", "/profile/password": "Change password", "/profile/notifications": "Notifications", "/profile/blocked": "Messages and blocked people" };
export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0"><h1 className="sr-only">{t(TITLES[usePathname()] ?? "Profile")}</h1>{children}</div>;
}

"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useTabInView } from "@/components/tabs";

const sections = [
  { href: "/profile", label: "Account" },
  { href: "/profile/password", label: "Password" },
  { href: "/profile/notifications", label: "Notifications" },
  { href: "/profile/blocked", label: "Privacy" },
  { href: "/profile/settings", label: "Settings" },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const strip = useTabInView(path);
  return (
    <div className="min-w-0">
      <div className="px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">Settings</h1></div>
      <nav className="mx-4" aria-label="Settings"><div ref={strip} className="text-tabs no-scrollbar">
        {sections.map(section => <Link key={section.href} href={section.href} className="text-tab"
          onClick={() => { const active = document.activeElement; if (active instanceof HTMLElement && active.matches("input, textarea, select")) active.blur(); }}
          aria-current={path === section.href ? "page" : undefined}>{section.label}</Link>)}
      </div></nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

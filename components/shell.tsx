"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, CalendarDays, Chats, ChevronLeft, LayoutDashboard, Scissors, UserBadge, type LucideIcon } from "@/components/hi";
import { t } from "@/lib/i18n";
import { isBarber } from "@/lib/links";
import { useApp } from "@/lib/store";
import type { Me } from "@/lib/types";
import { Logo } from "./logo";
import { SignInModalBody } from "./sign-in-form";
import { Sheet, Toast } from "./ui";

/** The four places, the same as the iPhone app. A barber's Dashboard takes the place of Appointments. */
const tabsFor = (me: Me): { href: string; label: string; Icon: LucideIcon }[] => [
  { href: "/barbers", label: t("Barbers"), Icon: Scissors },
  isBarber(me) ? { href: "/dashboard", label: t("Dashboard"), Icon: LayoutDashboard } : { href: "/appointments", label: t("Appointments"), Icon: CalendarDays },
  { href: "/messages", label: t("Messages"), Icon: Chats },
  { href: "/profile", label: t("Profile"), Icon: UserBadge },
];
/** These say "sign in" on the page itself; every page under them, and a link to one appointment, asks right away. */
const OPEN = ["/appointments", "/messages", "/profile"];
const PRIVATE = ["/messages", "/profile", "/notifications", "/appointments", "/dashboard", "/admin"];
/** Pages with their own buttons or a box to type in at the bottom, where the menu bar would be in the way. */
const noBar = (path: string) => /^\/(@|%40|u\/|book\/|apply|sign-in|reset-password|messages\/.|profile\/account)/.test(path);

/** Desktop width for each page. See DESIGN.md › Layout. */
function pageWidth(path: string) {
  if (path === "/barbers" || path === "/dashboard" || path.startsWith("/@") || path.startsWith("/u/")) return "page-wide";
  if (path.startsWith("/dashboard/")) return "page-form";
  if (path.startsWith("/messages")) return "page-pane";
  return "page-narrow";
}

export function Shell({ children }: { children: React.ReactNode }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const on = () => setOffline(!navigator.onLine);
    on(); window.addEventListener("online", on); window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);
  const path = usePathname();
  const router = useRouter();
  const { toast, unread, ready, me, signedIn } = useApp();

  const scrollRef = useRef<HTMLElement>(null);
  const visited = useRef(0);
  useEffect(() => { visited.current += 1; scrollRef.current?.scrollTo(0, 0); window.scrollTo(0, 0); }, [path]);

  const tabs = tabsFor(me), root = tabs.some((l) => l.href === path), bar = !noBar(path);
  // Sign in / create account opens as a modal sheet anywhere in the app (also via requireAccount).
  const [auth, setAuth] = useState<null | "in" | "up">(null);
  useEffect(() => {
    const on = (e: Event) => setAuth(((e as CustomEvent).detail as "in" | "up") ?? "in");
    window.addEventListener("open-auth", on);
    return () => window.removeEventListener("open-auth", on);
  }, []);
  useEffect(() => { setAuth(null); }, [path]);
  useEffect(() => { if (signedIn) setAuth(null); }, [signedIn]);
  useEffect(() => {
    if (!ready || signedIn || (OPEN.includes(path) && !location.search)) return;
    // Come back to the same page (say, a booking linked from an email) after signing in.
    if (PRIVATE.some((p) => path === p || path.startsWith(p + "/"))) router.replace(`/sign-in?next=${encodeURIComponent(path + location.search)}`);
  }, [ready, signedIn, path, router]);
  /** Where this page was opened from, or the place it belongs to when it was opened from a link. */
  const back = () => {
    if (visited.current > 1) { router.back(); return; }
    router.push(PRIVATE.find((p) => path.startsWith(p + "/")) ?? "/barbers");
  };
  const dot = <span className="absolute right-[9px] top-[9px] h-2.5 w-2.5 rounded-full bg-blue" />;

  // The landing page has its own frame; /app pages show inside the iPhone app.
  if (path === "/" || path.startsWith("/app/")) return <>{children}<Toast text={toast} /></>;

  return (
    <div className="app-frame flex flex-col">
      <header className="sticky top-0 z-40 shrink-0 pt-[calc(var(--safe-top)+12px)]">
        <div className="header-fade" aria-hidden />
        <div className="header-inner relative grid grid-cols-[1fr_auto_1fr] items-center px-4">
          <div className="flex items-center gap-4 lg:gap-5">
            {!root && <button type="button" onClick={back} aria-label={t("Back")} className="glass pressable grid h-11 w-11 place-items-center rounded-full"><ChevronLeft className="h-6 w-6" /></button>}
            <span className="hidden lg:block"><Logo href="/barbers" /></span>
          </div>
          <div className={clsx("flex min-h-[44px] items-center lg:hidden", !root && "max-[350px]:invisible")}><Logo href="/barbers" className="px-1" /></div>
          <nav className="glass hidden h-[50px] items-center rounded-full p-1 lg:flex" aria-label={t("Main")}>
            {tabs.slice(0, 3).map((l) => {
              const on = path === l.href || path.startsWith(l.href + "/");
              return (
                <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}
                  className={clsx("relative flex h-[42px] items-center rounded-full px-5 text-subhead transition-colors", on ? "bg-chip font-semibold text-ink" : "text-muted hover:text-ink")}>
                  {l.label}
                  {l.href === "/messages" && unread > 0 && <span className="absolute right-2.5 top-2 h-2 w-2 rounded-full bg-blue" />}
                </Link>
              );
            })}
          </nav>
          <div className="flex justify-self-end">
            {!ready ? <span className="h-11 w-11" aria-hidden /> : signedIn ? (
              <div className="glass flex h-11 items-center rounded-full">
                <Link href="/notifications" aria-label={me.unreadNotifications > 0 ? t("Notifications, new") : t("Notifications")} aria-current={path === "/notifications" ? "page" : undefined} className="relative grid h-11 w-11 place-items-center">
                  <Bell className="h-6 w-6" />
                  {me.unreadNotifications > 0 && dot}
                </Link>
                <Link href="/profile" aria-label={t("Profile")} aria-current={path.startsWith("/profile") ? "page" : undefined} className="hidden h-11 w-11 place-items-center lg:grid">
                  <UserBadge className="h-6 w-6" />
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/profile" aria-label={t("Profile")} className="glass pressable hidden h-11 w-11 place-items-center rounded-full lg:grid"><UserBadge className="h-6 w-6" /></Link>
                <button type="button" onClick={() => setAuth("in")} className="glass pressable h-11 whitespace-nowrap rounded-full px-3.5 text-subhead lg:px-4 lg:text-body">{t("Sign in")}</button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main ref={scrollRef} className={clsx("app-scroll no-scrollbar pt-[26px]", bar ? "tab-room" : "pb-[calc(24px+var(--safe-bottom))]")} style={{ "--safe-top": "0px" } as React.CSSProperties}>
        <div className={clsx("page", pageWidth(path))}>{children}</div>
      </main>
      {bar && (
        <div className="lg:hidden">
          <div className="tab-fade z-30" aria-hidden />
          <nav aria-label={t("Menu")} className="pointer-events-none fixed inset-x-0 bottom-[calc(16px+var(--safe-bottom))] z-40 flex justify-center px-5">
            <div className="glass pointer-events-auto flex h-[62px] gap-0.5 rounded-full p-1">
              {tabs.map(({ href, label, Icon }) => {
                const on = path === href || path.startsWith(href + "/"), n = href === "/messages" ? unread : 0;
                return (
                  <Link key={href} href={href} aria-label={n ? `${label} (${n})` : label} aria-current={on ? "page" : undefined} className={clsx("pressable grid h-[54px] w-[68px] place-items-center rounded-full", on && "bg-chip")}>
                    <span className="relative"><Icon className="h-[26px] w-[26px]" />{n > 0 && <span aria-hidden className="absolute -right-2.5 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-blue px-1 text-[11px] font-semibold leading-none text-white">{n}</span>}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      )}
      {offline && (
        <div className="fixed inset-x-0 top-0 z-[65] mx-auto w-full max-w-[430px] bg-fill px-4 py-2 text-center text-footnote md:max-w-[760px] lg:max-w-none" role="status">
          {t("You're offline. Some things won't load until you reconnect.")}
        </div>
      )}
      <Toast text={toast} />
      <Sheet open={auth !== null && path !== "/sign-in"} onClose={() => setAuth(null)} title={t("Sign in")} hideTitle>
        {auth && <SignInModalBody key={auth} next={path} startMode={auth} />}
      </Sheet>
    </div>
  );
}

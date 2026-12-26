"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { barberCta, isBarber } from "@/lib/links";
import type { Me } from "@/lib/types";
import { Logo } from "./logo";
import { Bell, CalendarDays, ChevronRight, ChevronLeft, Info, LayoutDashboard, LogOut, Menu, MessageCircle, Search, Settings2, UserCircle } from "@/components/hi";
import { useApp } from "@/lib/store";
import { Toast, Sheet } from "./ui";
import { SignInModalBody } from "./sign-in-form";

type Tab = { href: string; label: string; Icon: typeof Menu };
/** Barbers see their Dashboard where clients see Appointments; what a barber books for themselves is in Settings. */
const tabsFor = (me: Me, signedIn: boolean): Tab[] => [
  { href: "/barbers", label: t("Barbers"), Icon: Search },
  ...(!signedIn ? [] : isBarber(me) ? [{ href: "/dashboard", label: t("Dashboard"), Icon: CalendarDays }] : [{ href: "/appointments", label: t("Appointments"), Icon: CalendarDays }]),
  ...(signedIn ? [{ href: "/messages", label: t("Messages"), Icon: MessageCircle }] : []),
  ...(isBarber(me) ? [] : [{ href: "/apply", label: barberCta(me), Icon: LayoutDashboard }]),
  ...(signedIn ? [{ href: "/profile", label: t("Settings"), Icon: Settings2 }] : []),
];

const item = "flex min-h-[50px] w-full items-center gap-4 rounded-[26px] px-4 text-left text-body transition-colors active:bg-[var(--chip)]";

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
  const { toast, unread, ready, session, signOut, showToast, me, signedIn } = useApp();
  
  const scrollRef = useRef<HTMLElement>(null);
  useEffect(() => { scrollRef.current?.scrollTo(0, 0); window.scrollTo(0, 0); }, [path]);

  const leaving = useRef(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [path]);
  const inNotifs = path === "/notifications";
  const PRIVATE = ["/messages", "/profile", "/notifications", "/appointments", "/dashboard", "/admin"];
  const tabs = tabsFor(me, signedIn);
  const aboutLinks = [["/legal/about", t("About us")], ["/legal/contact", t("Contact us")], ["/help", t("Help Center")], ["/legal", t("Legal")], ["/legal/safety", t("Trust and safety")]];
  const [about, setAbout] = useState(false);
  // Sign in / create account opens as a modal sheet anywhere in the app (also via requireAccount).
  const [auth, setAuth] = useState<null | "in" | "up">(null);
  const openAuth = (m: "in" | "up") => setAuth(m);
  useEffect(() => {
    const on = (e: Event) => setAuth(((e as CustomEvent).detail as "in" | "up") ?? "in");
    window.addEventListener("open-auth", on);
    return () => window.removeEventListener("open-auth", on);
  }, []);
  useEffect(() => { setAuth(null); }, [path]);
  useEffect(() => { if (signedIn) setAuth(null); }, [signedIn]);
  useEffect(() => {
    // Come back to the same page (say, a booking linked from an email) after signing in.
    if (ready && !signedIn && !leaving.current && PRIVATE.some((p) => path === p || path.startsWith(p + "/"))) router.replace(`/sign-in?next=${encodeURIComponent(path + location.search)}`);
    if (signedIn) leaving.current = false;
  }, [ready, signedIn, path, router]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => { leaving.current = true; setMenu(false); void signOut().then(() => { showToast(t("Signed out")); router.push("/barbers"); }); };
  const round = "glass pressable relative grid h-11 w-11 place-items-center rounded-full";
  const dot = <span className="absolute right-[9px] top-[9px] h-2.5 w-2.5 rounded-full bg-blue" />;

  // The landing page has its own frame; /app pages show inside the iPhone app.
  if (path === "/" || path.startsWith("/app/")) return <>{children}<Toast text={toast} /></>;

  return (
    <div className="app-frame flex flex-col">
      <header className="sticky top-0 z-40 shrink-0 pt-[calc(var(--safe-top)+12px)]">
          <div className="header-fade" aria-hidden />
          <div className="header-inner relative grid grid-cols-[1fr_auto_1fr] items-center px-4 lg:flex lg:justify-between">
            <button type="button" onClick={() => setMenu(true)} aria-label={unread > 0 ? t("Menu, unread messages") : t("Menu")} aria-expanded={menu} aria-haspopup="dialog" className={clsx(round, "lg:order-3 lg:ml-2.5")}>
              <Menu className="h-6 w-6" />
              {unread > 0 && dot}
            </button>
            <Logo href="/barbers" className="px-1 lg:order-1 lg:px-0" />
            <nav className="glass hidden h-[50px] items-center rounded-full p-1 lg:order-2 lg:mx-auto lg:flex" aria-label="Primary">
              {tabs.filter((l) => l.href !== "/profile").map((l) => {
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
            <div className="flex justify-self-end lg:order-2">
              {!ready ? <span className="h-11 w-[96px]" aria-hidden /> : signedIn ? (
                <div className="glass flex h-11 items-center rounded-full px-0.5">
                  <Link href="/notifications" aria-label={me.unreadNotifications > 0 ? t("Notifications, new") : t("Notifications")} aria-current={inNotifs ? "page" : undefined} className="relative grid h-11 w-[46px] place-items-center">
                    <Bell className="h-6 w-6" />
                    {me.unreadNotifications > 0 && dot}
                  </Link>
                  <Link href="/profile" aria-label={t("Settings")} aria-current={path.startsWith("/profile") ? "page" : undefined} className="grid h-11 w-[46px] place-items-center">
                    <UserCircle className="h-6 w-6" />
                  </Link>
                </div>
              ) : (
                <button type="button" onClick={() => openAuth("in")} className="glass pressable h-11 rounded-full px-5 text-body">{t("Sign in")}</button>
              )}
            </div>
          </div>
        </header>
      <main
        ref={scrollRef}
        className={clsx("app-scroll no-scrollbar", "pt-[26px] pb-[calc(24px+var(--safe-bottom))]")}
        style={{ "--safe-top": "0px" } as React.CSSProperties}
      ><div className={clsx("page", pageWidth(path))}>{children}</div></main>
      {offline && (
        <div className="fixed inset-x-0 top-0 z-[65] mx-auto w-full max-w-[430px] bg-fill px-4 py-2 text-center text-footnote md:max-w-[760px] lg:max-w-none" role="status">
          {t("You're offline. Some things won't load until you reconnect.")}
        </div>
      )}
      <Toast text={toast} />
      <Sheet open={menu} onClose={() => setMenu(false)} title={t("Menu")} menu>
        <nav className="flex flex-col p-2" aria-label="Main">
          {tabs.map(({ href, label, Icon }) => {
            const active = path === href || path.startsWith(href + "/");
            return (
              <div key={href}>
                <Link href={href} onClick={() => setMenu(false)} aria-current={active ? "page" : undefined} className={clsx(item, active && "bg-chip")}>
                  <Icon className="h-6 w-6" />
                  <span className="flex-1">{label}</span>
                  {href === "/messages" && unread > 0 && <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-blue px-1.5 text-footnote font-semibold text-white">{unread}</span>}
                </Link>
              </div>
            );
          })}
          <button type="button" onClick={() => { setMenu(false); setAbout(true); }} className={item}>
            <Info className="h-6 w-6" />
            <span className="flex-1">{t("About")}</span>
            <ChevronRight className="h-5 w-5 text-faint" />
          </button>
          {session && <div className="mx-4 my-1 h-px bg-[var(--chip)]" />}
          {session && <button type="button" onClick={leave} className={clsx(item, "text-danger")}><LogOut className="h-6 w-6" /><span className="flex-1">{t("Sign out")}</span></button>}
        </nav>
      </Sheet>
      <Sheet open={auth !== null && path !== "/sign-in"} onClose={() => setAuth(null)} title={t("Sign in")} hideTitle>
        {auth && <SignInModalBody key={auth} next={path} startMode={auth} />}
      </Sheet>
      <Sheet open={about} onClose={() => setAbout(false)} title={t("About")} menu>
        <nav className="flex flex-col p-2" aria-label="About">
          <button type="button" aria-label={t("Back to menu")} onClick={() => { setAbout(false); setMenu(true); }} className={clsx(item, "font-semibold")}><ChevronLeft className="h-6 w-6" />{t("About")}</button>
          <div className="mx-4 my-1 h-px bg-[var(--chip)]" />
          {aboutLinks.map(([href, label]) => <Link key={href} href={href} onClick={() => setAbout(false)} className={clsx(item, path === href && "bg-chip")}>{label}</Link>)}
        </nav>
      </Sheet>
    </div>
  );
}

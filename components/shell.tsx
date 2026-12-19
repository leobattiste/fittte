"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { partnerCta } from "@/lib/links";
import { UserCircle, LayoutDashboard, MessageCircle, Bell, Menu, Settings2, LogOut, Info, ChevronRight, ChevronLeft, CalendarDays, UserMultiple, Images, Layers } from "@/components/hi";
import { useApp } from "@/lib/store";
import { Toast, Sheet } from "./ui";
import { SignInModalBody } from "./sign-in-form";

const TABS = [
  { href: "/partners", label: "Partners", Icon: UserMultiple },
  { href: "/categories", label: "Categories", Icon: Layers },
  { href: "/posts", label: "Posts", Icon: Images },
  { href: "/bookings", label: "Bookings", Icon: CalendarDays },
  { href: "/messages", label: "Messages", Icon: MessageCircle },
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/profile", label: "Settings", Icon: Settings2 },
];

/** "About" opens its own sheet with these. */
const ABOUT_LINKS = [
  { href: "/legal/about", label: "About us" },
  { href: "/legal/contact", label: "Contact us" },
  { href: "/help", label: "Help Center" },
  { href: "/legal", label: "Legal" },
  { href: "/legal/safety", label: "Trust & safety" },
];



/** Desktop width for each page. See DESIGN.md › Layout. */
function pageWidth(path: string) {
  if (path === "/partners" || path.startsWith("/@") || path.startsWith("/u/")) return "page-wide";
  if (path === "/bookings") return "page-form";
  if (path === "/dashboard") return "page-wide";
  if (path.startsWith("/dashboard/")) return "page-form";
  if (path.startsWith("/messages") || path.startsWith("/profile") || path.startsWith("/admin")) return "page-pane";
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
  const { toast, unread, onboarded, hydrated, session, signOut, showToast, me, signedIn, loading } = useApp();
  const showTabs = path !== "/welcome";

  const scrollRef = useRef<HTMLElement>(null);
  useEffect(() => { scrollRef.current?.scrollTo(0, 0); window.scrollTo(0, 0); }, [path]);

  useEffect(() => {
    if (hydrated && !onboarded && !path.startsWith("/dashboard/payouts/") && path !== "/" && path !== "/welcome" && path !== "/sign-in" && path !== "/reset-password" && !path.startsWith("/legal") && !path.startsWith("/service/") && !path.startsWith("/partners") && !path.startsWith("/u/")) router.replace("/welcome");
  }, [hydrated, onboarded, path, router]);

  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [path]);
  const inNotifs = path === "/notifications";
  const publicProfile = signedIn && me.id ? `/@${me.username ?? me.id}` : "/sign-in";
  const PRIVATE = ["/messages", "/profile", "/notifications", "/bookings", "/dashboard"];
  // Dashboard is for approved partners: bookings with them, customers, reviews, profile.
  const seller = signedIn && me.partner;
  const tabs = (signedIn ? TABS : TABS.filter((t) => !PRIVATE.includes(t.href))).map((t) => t.href === "/dashboard" && !seller ? { ...t, label: partnerCta(me) } : t);
  const sepAfter = signedIn ? ["/posts", "/messages", "/profile"] : ["/posts"];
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
    if (hydrated && !loading && !signedIn && PRIVATE.some((p) => path === p || path.startsWith(p + "/"))) router.replace(path.startsWith("/dashboard/payouts/") ? `/sign-in?next=${encodeURIComponent(path)}` : "/sign-in");
  }, [hydrated, loading, signedIn, path, router]); // eslint-disable-line react-hooks/exhaustive-deps
  const iconBtn = "relative grid h-[46px] w-[46px] place-items-center rounded-full text-forest";

  if (path === "/") return <>{children}<Toast text={toast} /></>;

  return (
    <div className="app-frame flex flex-col">
      {showTabs && (
        <header className="relative z-40 shrink-0 bg-cream pb-3 pt-[calc(var(--safe-top)+12px)]">
          <div className="header-inner flex items-center justify-between px-4">
          <div className="flex items-center gap-8">
            <Link href="/partners" className="flex items-center" aria-label="fittte home">
              <span className="text-[20px] leading-none" style={{ fontFamily: "'Vampiro One', system-ui" }}>fittte</span>
            </Link>
            <nav className="hidden items-center border-b border-line lg:flex" aria-label="Primary">
              {[{ href: "/partners", label: "Partners" }, { href: "/categories", label: "Categories" }, { href: "/posts", label: "Posts" }, ...(signedIn ? [{ href: "/bookings", label: "Bookings" }, { href: "/messages", label: "Messages" }] : []), ...(signedIn ? [{ href: "/dashboard", label: seller ? "Dashboard" : partnerCta(me) }] : [])].map((l) => {
                const on = path === l.href || path.startsWith(l.href + "/");
                return (
                  <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}
                    className={clsx("relative flex h-[46px] min-w-24 xl:min-w-32 flex-none items-center justify-center whitespace-nowrap border-b px-3 py-2 text-body -mb-px", on ? "border-black text-black" : "border-transparent text-charcoal/60 hover:text-forest")}>
                    {l.label}
                    {l.href === "/messages" && unread > 0 && <span className="absolute right-1.5 top-2 h-2 w-2 rounded-full bg-alert" />}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="-mr-[11px] flex items-center">
            {signedIn ? (
              <>
                <Link href={publicProfile} aria-label="My profile" aria-current={path === publicProfile ? "page" : undefined} className={iconBtn}>
                  <UserCircle className="h-6 w-6" />
                </Link>
                <Link href="/notifications" aria-label="Notifications" aria-current={inNotifs ? "page" : undefined} className={iconBtn}>
                  <Bell className="h-6 w-6" />
                  {me.unreadNotifications > 0 && <span className="absolute right-[11px] top-[10px] h-2.5 w-2.5 rounded-full bg-alert" />}
                </Link>
              </>
            ) : (
              <button type="button" onClick={() => openAuth("in")} className="mr-1 grid h-[46px] place-items-center rounded-full px-3 text-body text-forest">Sign in</button>
            )}
            <button onClick={() => setMenu(true)} aria-label="Menu" aria-expanded={menu} aria-haspopup="dialog" className={iconBtn}>
              <Menu className="h-6 w-6" />
              {unread > 0 && <span className="absolute right-[9px] top-[9px] h-2.5 w-2.5 rounded-full bg-alert" />}
            </button>
          </div>
          </div>
        </header>
      )}
      <main
        ref={scrollRef}
        className={clsx("app-scroll no-scrollbar", showTabs && "pt-[30px] pb-[calc(24px+var(--safe-bottom))]")}
        style={showTabs ? ({ "--safe-top": "0px" } as React.CSSProperties) : undefined}
      ><div className={clsx("page", pageWidth(path))}>{children}</div></main>
      {offline && (
        <div className="fixed inset-x-0 top-0 z-[65] mx-auto w-full max-w-[430px] border-b border-line bg-cream px-4 py-2 text-center text-footnote md:max-w-[760px] lg:max-w-none" role="status">
          You&apos;re offline. Some things won&apos;t load until you reconnect.
        </div>
      )}
      <Toast text={toast} />
      <Sheet open={menu} onClose={() => setMenu(false)} title="Menu" hideTitle detent="auto" desktopMenu>
        <nav className="flex flex-col px-2 pb-[calc(16px+var(--safe-bottom))] pt-2" aria-label="Main">
          {tabs.map(({ href, label, Icon }) => {
            const active = path === href || path.startsWith(href + "/");
            return (
              <div key={href}>
              <Link href={href} onClick={() => setMenu(false)} aria-current={active ? "page" : undefined}
                className={clsx("flex min-h-[52px] items-center gap-3 px-4 py-4 transition-colors",
                  active ? "text-forest" : "text-charcoal/60")}>
                <Icon className="h-6 w-6" />
                <span className="flex-1 text-body font-normal">{label}</span>
                {href === "/messages" && unread > 0 && (
                  <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-alert px-1.5 text-[18px] font-semibold text-cream">{unread}</span>
                )}
              </Link>
              {sepAfter.includes(href) && <div className="mx-4 h-px bg-line" />}
              </div>
            );
          })}
          <button type="button" onClick={() => { setMenu(false); setAbout(true); }}
            className={clsx("flex min-h-[52px] w-full items-center gap-3 px-4 py-4 text-left", ABOUT_LINKS.some((l) => path === l.href || path.startsWith(l.href + "/")) ? "text-forest" : "text-charcoal/60")}>
            <Info className="h-6 w-6" />
            <span className="flex-1 text-body font-normal">About</span>
            <ChevronRight className="h-5 w-5 text-charcoal-30" />
          </button>
          {session && <div className="mx-4 h-px bg-line" />}
          {session && (
            <button onClick={() => { setMenu(false); signOut().then(() => showToast("Signed out")); }}
              className="flex min-h-[52px] items-center gap-3 px-4 py-4 text-left text-[#D92D20]">
              <LogOut className="h-6 w-6" />
              <span className="flex-1 text-body font-normal">Sign out</span>
            </button>
          )}
        </nav>
      </Sheet>
      <Sheet open={auth !== null && path !== "/sign-in"} onClose={() => setAuth(null)} title="Sign in" hideTitle detent="large" desktopMenu>
        {auth && <div className="pb-[calc(20px+var(--safe-bottom))]"><SignInModalBody key={auth} next={path} startMode={auth} /></div>}
      </Sheet>
      <Sheet open={about} onClose={() => setAbout(false)} title="About" hideTitle detent="auto" desktopMenu>
        <div className="relative flex h-[46px] items-center justify-center px-2">
          <button type="button" aria-label="Back to menu" onClick={() => { setAbout(false); setMenu(true); }}
            className="absolute left-2 top-0 grid h-[46px] w-[46px] place-items-center rounded-full"><ChevronLeft className="h-6 w-6" /></button>
          <h2 className="text-headline">About</h2>
        </div>
        <nav className="flex flex-col px-2 pb-[calc(16px+var(--safe-bottom))] pt-1" aria-label="About">
          {ABOUT_LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setAbout(false)}
              className={clsx("flex min-h-[52px] items-center px-4 py-4 text-body", path === l.href ? "text-forest" : "text-charcoal/60")}>{l.label}</Link>
          ))}
        </nav>
      </Sheet>
    </div>
  );
}

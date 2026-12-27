"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackButton, pageOpened } from "@/components/back";
import { Bell, Calendar, Chats, Grid, UserCircle, UsersThree, type Icon as IconType } from "@/components/icons";
import { t } from "@/lib/i18n";
import { useWorks } from "@/lib/mode";
import { useApp } from "@/lib/store";
import type { Me } from "@/lib/types";
import { SignInModalBody } from "./sign-in-form";
import { Sheet, Toast } from "./ui";

/** The five places, the same as the iPhone app. A barber's Dashboard is in the middle; it's their home page (app/home). */
const tabsFor = (me: Me, unread: number, works: boolean): { href: string; label: string; Icon: IconType; n?: number }[] => [
  { href: "/barbers", label: t("Barbers"), Icon: UsersThree },
  works ? { href: "/messages", label: t("Messages"), Icon: Chats, n: unread } : { href: "/appointments", label: t("Appointments"), Icon: Calendar },
  works ? { href: "/dashboard", label: t("Dashboard"), Icon: Grid } : { href: "/messages", label: t("Messages"), Icon: Chats, n: unread },
  { href: "/notifications", label: t("Notifications"), Icon: Bell, n: me.unreadNotifications },
  { href: "/profile", label: t("Profile"), Icon: UserCircle },
];
/** These say "sign in" on the page itself; every page under them, and a link to one appointment, asks right away. */
const OPEN = ["/appointments", "/messages", "/notifications", "/profile", "/settings/preferences", "/settings/legal", "/settings/about"];
const PRIVATE = ["/messages", "/profile", "/notifications", "/appointments", "/dashboard", "/settings", "/admin"];
/** Pages with their own buttons or a box to type in at the bottom, where the menu bar would be in the way. */
const noBar = (path: string) => /^\/(book\/|gift\/|apply|welcome|sign-in|reset-password|messages\/.|profile\/account)/.test(path);

/** Pages whose own bottom bar already ends at the edge of the screen. */
const noRoom = (path: string) => /^\/messages\/./.test(path);
const Count = ({ n }: { n: number }) => <span aria-hidden className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-blue px-1 text-[11px] font-semibold leading-none text-white">{n > 99 ? "99+" : n}</span>;

/** Desktop width for each page. See DESIGN.md › Layout. */
function pageWidth(path: string) {
  if (path === "/barbers" || path === "/dashboard" || path === "/dashboard/website" || path.startsWith("/dashboard/studio") || path.startsWith("/@") || path.startsWith("/u/")) return "page-wide";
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
  const path = usePathname(), own = useSelectedLayoutSegment() === "site";
  const router = useRouter();
  const { toast, unread, ready, me, signedIn } = useApp();

  const scrollRef = useRef<HTMLElement>(null);
  useEffect(() => { pageOpened(); scrollRef.current?.scrollTo(0, 0); window.scrollTo(0, 0); }, [path]);

  const tabs = tabsFor(me, unread, useWorks(me)), root = path === "/home" || tabs.some((l) => l.href === path), bar = !noBar(path), chat = path.startsWith("/messages/");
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
  // The landing page and a barber's own website have their own frame; /app pages show inside the iPhone app.
  if (path === "/" || own || path.startsWith("/app/")) return <>{children}<Toast text={toast} /></>;

  return (
    <div className="app-frame flex flex-col">
      {/* Phones have no header: the main pages start with their title, the others with a back button that scrolls away with the page. A conversation has its own row. */}
      <header className={clsx("relative z-40 lg:sticky lg:top-0 shrink-0 pt-[calc(var(--safe-top)+12px)]", (root || chat) && "hidden lg:block")}>
        <div className="header-fade hidden lg:block" aria-hidden />
        <div className="header-inner relative grid grid-cols-[1fr_auto_1fr] items-center px-4">
          <div>{!root && !chat && path !== "/welcome" && <BackButton home={path.match(/^(\/(?:@|u\/)[^/]+)\/photos$/)?.[1] ?? (path.startsWith("/settings/") ? "/profile" : PRIVATE.find((p) => path.startsWith(p + "/"))) ?? "/barbers"} />}</div>
          <nav className="glass-bar hidden h-[50px] items-center rounded-full p-1 lg:flex" aria-label={t("Main")}>
            {tabs.map(({ href, label, Icon, n }) => {
              const on = path === href || path.startsWith(href + "/") || (href === "/profile" && path.startsWith("/settings/"));
              return (
                <Link key={href} href={href} aria-label={n ? `${label} (${n})` : label} aria-current={on ? "page" : undefined}
                  className={clsx("flex h-[42px] items-center gap-2 rounded-full px-4 text-subhead transition-colors", on ? "bg-chip font-semibold text-ink" : "text-muted hover:text-ink")}>
                  <Icon filled={on} className="h-5 w-5" />{label}{n ? <Count n={n} /> : null}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2 justify-self-end col-start-3">{/* A page puts its own button here, on the back button's line (HeaderSlot). */}<div id="header-slot" />{ready && !signedIn && <button type="button" onClick={() => setAuth("in")} className="glass pressable hidden h-11 whitespace-nowrap rounded-full px-4 text-body lg:block">{t("Sign in")}</button>}</div>
        </div>
      </header>
      <main ref={scrollRef} className={clsx("app-scroll no-scrollbar lg:pt-[26px]", chat ? "pt-0" : root ? "pt-[calc(env(safe-area-inset-top,0px)+16px)]" : "pt-4", bar ? "tab-room" : noRoom(path) ? "" : "pb-[calc(24px+var(--safe-bottom))]")}>
        <div className={clsx("page", pageWidth(path))}>{children}</div>
      </main>
      {bar && (
        <div className="lg:hidden">
          <div className="tab-fade z-30" aria-hidden />
          <nav aria-label={t("Menu")} className="pointer-events-none fixed inset-x-0 bottom-[calc(16px+var(--safe-bottom))] z-40 flex justify-center px-4">
            <div className="glass-bar pointer-events-auto flex h-[62px] min-w-0 gap-0.5 rounded-full p-1">
              {tabs.map(({ href, label, Icon, n }) => {
                const on = path === href || path.startsWith(href + "/") || (href === "/profile" && path.startsWith("/settings/"));
                return (
                  <Link key={href} href={href} aria-label={n ? `${label} (${n})` : label} aria-current={on ? "page" : undefined} className={clsx("pressable grid h-[54px] w-[62px] min-w-0 shrink place-items-center rounded-full", on && "bg-chip")}>
                    <span className="relative"><Icon filled={on} className="h-[26px] w-[26px]" />{n ? <span className="absolute -right-2.5 -top-1"><Count n={n} /></span> : null}</span>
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
      <Sheet open={auth !== null && !(path === "/sign-in" && /[?&](next|mode)=/.test(location.search))} onClose={() => setAuth(null)} title={t("Sign in")} hideTitle>
        {auth && <SignInModalBody key={auth} next={path === "/sign-in" ? "/" : path} startMode={auth} />}
      </Sheet>
    </div>
  );
}

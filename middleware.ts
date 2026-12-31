import { NextResponse, type NextRequest } from "next/server";
import { SITE } from "@/lib/site";

/*
 * Sends the old fittte.com address here. Otherwise it's for addresses that aren't ours: a barber's own domain (lib/domains.ts). Its front page is their website; any other page
 * (booking, for one) opens on our own address, where people are signed in.
 */
const OURS = SITE;
const own = (host: string) => host === new URL(OURS).host || /(^|\.)(haircutte\.com|frechcut\.com|vercel\.app)$|^(localhost|127\.0\.0\.1)$/.test(host.replace(/:\d+$/, ""));
export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  // Links and saved pages from the old address open the same page here. 308 keeps the method, so an older app's requests still work.
  if (/^(www\.)?fittte\.com$/.test(host)) return NextResponse.redirect(OURS + req.nextUrl.pathname + req.nextUrl.search, 308);
  if (own(host)) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (pathname === "/") return NextResponse.rewrite(new URL(`/site/at/${encodeURIComponent(host.replace(/:\d+$/, ""))}`, req.url));
  if (pathname === "/robots.txt" || pathname === "/favicon.ico") return NextResponse.next();
  return NextResponse.redirect(OURS + pathname + search, 307);
}
export const config = {
  matcher: [
    { source: "/:path*", has: [{ type: "host", value: "(?:www\\.)?fittte\\.com" }] },
    "/((?!_next/|fonts/|sentry-tunnel|icon.svg|apple-touch-icon.png|og.png|manifest.webmanifest).*)",
  ],
};

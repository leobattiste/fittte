import { NextResponse, type NextRequest } from "next/server";
import { SITE } from "@/lib/site";

/*
 * Only runs for addresses that aren't ours: a barber's own domain (lib/domains.ts). Its front page is their website; any other page
 * (booking, for one) opens on our own address, where people are signed in.
 */
const OURS = SITE;
const own = (host: string) => host === new URL(OURS).host || /(^|\.)(haircutte\.com|frechcut\.com|vercel\.app)$|^(localhost|127\.0\.0\.1)$/.test(host.replace(/:\d+$/, ""));
export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (/^(www\.)?fittte\.com$/.test(host)) {
    return new NextResponse("Haircutte is at https://www.haircutte.com.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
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

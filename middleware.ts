import { NextResponse, type NextRequest } from "next/server";

/*
 * Only runs for addresses that aren't ours: a barber's own domain (lib/domains.ts). Its front page is their website; any other page
 * (booking, for one) opens on our own address, where people are signed in.
 */
const OURS = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.fittte.com").replace(/\/$/, "");
const own = (host: string) => host === new URL(OURS).host || /(^|\.)(fittte\.com|haircutte\.com|frechcut\.com|vercel\.app)$|^(localhost|127\.0\.0\.1)$/.test(host.replace(/:\d+$/, ""));
export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (own(host)) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (pathname === "/") return NextResponse.rewrite(new URL(`/site/at/${encodeURIComponent(host.replace(/:\d+$/, ""))}`, req.url));
  if (pathname === "/robots.txt" || pathname === "/favicon.ico") return NextResponse.next();
  return NextResponse.redirect(OURS + pathname + search, 307);
}
export const config = { matcher: [{ source: "/((?!_next/|fonts/|sentry-tunnel|icon.svg|apple-touch-icon.png|og.png|manifest.webmanifest).*)", missing: [{ type: "host", value: "www.fittte.com" }] }] };

import "server-only";
import type { Metadata } from "next";
import { cache } from "react";
import { camel, photosOf, type BarberDetail } from "@/lib/barbers";
import { NAME, SITE } from "@/lib/site";

/** Asks the database as a visitor, so it only ever gets what everyone may see. A change shows within a minute. */
export async function askAsVisitor(name: string, args: object, seconds = 60): Promise<unknown> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(args), next: { revalidate: seconds }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Couldn't load ${name} (${r.status})`);
  return r.json();
}

/** Null when there's no such page, or when it couldn't be read: the page itself says what went wrong. */
const barber = cache(async (who: string): Promise<BarberDetail | null> => {
  try { return camel(await askAsVisitor("barber_detail", { p_who: who })) as BarberDetail | null; } catch { return null; }
});
export const placeOf = (b: Pick<BarberDetail, "city" | "state">) => [b.city, b.state].filter(Boolean).join(", ");

/** What a barber's link shows in a message, a post or a search result. `kind`: their page, or a page about booking or gift cards, which search engines skip. */
export async function barberMeta(raw: string, kind: "page" | "photos" | "book" | "gift" = "page"): Promise<Metadata> {
  const who = decodeURIComponent(raw), b = await barber(who);
  // A member who isn't a barber, or a link that leads nowhere, gets no name here.
  if (!b) return { robots: { index: false } };
  const where = placeOf(b), image = photosOf(b)[0]?.url ?? b.avatarUrl ?? "/og.png";
  const title = { page: `${b.name}${where ? ` | Barber in ${where}` : ""}`, photos: `Photos by ${b.name}`, book: `Book with ${b.name}`, gift: `Gift card for ${b.name}` }[kind];
  const description = `See prices, photos and open times, and book ${b.name}${where ? ` in ${where}` : ""} on ${NAME}.`, url = `${SITE}/@${b.username ?? b.id}`;
  return {
    title: { absolute: title }, description, ...(kind === "page" ? { alternates: { canonical: url } } : {}),
    openGraph: { siteName: NAME, type: "website", title, description, images: [image], ...(kind === "page" ? { url } : {}) },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    ...(b.demo || kind !== "page" ? { robots: { index: false } } : {}),
  };
}

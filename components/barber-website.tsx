import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SiteView } from "@/components/site-view";
import { camel, type BarberDetail, type BarberSite } from "@/lib/barbers";
import { SITE } from "@/lib/site";

type Site = BarberDetail & { site: BarberSite };
const ask = async (name: string, args: object, seconds = 60): Promise<unknown> => {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(args), next: { revalidate: seconds }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Website couldn't load (${r.status})`);
  return r.json();
};
/** What everyone may see, asked as a visitor. A change shows within a minute. */
export const websiteOf = cache(async (who: string): Promise<Site | null> => (/^[a-z0-9_]{3,20}$/i.test(who) ? (camel(await ask("barber_site", { p_who: who })) as Site | null) : null));
/** Whose website answers at a barber's own address. */
export const whoIsAt = cache(async (host: string): Promise<string | null> => (/^[a-z0-9.-]{4,200}$/.test(host) ? ((await ask("site_at", { p_domain: host })) as string | null) : null));
/** Their own address once it works, otherwise the one under ours, so search engines count one. */
const homeOf = (b: Site) => (b.site.domain ? `https://${b.site.domain}` : `${SITE}/${b.username}`);

export async function websiteMeta(who: string | null): Promise<Metadata> {
  const b = who ? await websiteOf(who) : null; if (!b) return { title: "Not found", robots: { index: false } };
  const where = [b.city, b.state].filter(Boolean).join(", "), description = b.site.headline || `${b.name}, barber${where ? ` in ${where}` : ""}. See prices and photos, and book online.`, image = b.photos[0]?.url ?? b.avatarUrl, url = homeOf(b);
  return { title: { absolute: `${b.name}${where ? ` | Barber in ${where}` : ""}` }, description, alternates: { canonical: url }, openGraph: { title: b.name, description, url, type: "website", ...(image ? { images: [image] } : {}) }, robots: b.demo ? { index: false } : undefined };
}
/** `away`: on their own address, so every link goes back to ours by its full address. */
export async function Website({ who, away }: { who: string | null; away?: boolean }) {
  const b = who ? await websiteOf(who) : null; if (!b) notFound();
  const shop = b.place === "shop" ? { address: { "@type": "PostalAddress", streetAddress: b.address, addressLocality: b.city, addressRegion: b.state, addressCountry: "US" } } : { areaServed: b.city };
  const about = { "@context": "https://schema.org", "@type": "HairSalon", name: b.shopName || b.name, url: homeOf(b), ...(b.photos.length ? { image: b.photos.slice(0, 3).map((p) => p.url) } : {}), ...(b.site.phone ? { telephone: b.site.phone } : {}), ...shop };
  return <>{!b.demo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(about).replace(/</g, "\\u003c") }} />}<div className="min-h-[100dvh]"><SiteView b={b} site={b.site} base={away ? SITE : ""} /></div></>;
}

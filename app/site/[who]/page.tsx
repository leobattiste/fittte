import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { SiteView } from "@/components/site-view";
import { camel, type BarberDetail, type BarberSite } from "@/lib/barbers";
import { SITE } from "@/lib/site";

type Site = BarberDetail & { site: BarberSite };
/** What everyone may see, asked as a visitor. A change shows within a minute. */
const load = cache(async (who: string): Promise<Site | null> => {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!/^[a-z0-9_]{3,20}$/i.test(who)) return null;
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/barber_site`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ p_who: who }), next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Website couldn't load (${r.status})`);
  return camel(await r.json()) as Site | null;
});
type Props = { params: Promise<{ who: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const b = await load((await params).who); if (!b) return { title: "Not found", robots: { index: false } };
  const where = [b.city, b.state].filter(Boolean).join(", "), description = b.site.headline || `${b.name}, Haitian barber${where ? ` in ${where}` : ""}. See prices and photos, and book online.`, image = b.photos[0]?.url ?? b.avatarUrl;
  return { title: { absolute: `${b.name}${where ? ` | Barber in ${where}` : ""}` }, description, alternates: { canonical: `${SITE}/${b.username}` }, openGraph: { title: b.name, description, url: `${SITE}/${b.username}`, type: "website", ...(image ? { images: [image] } : {}) }, robots: b.demo ? { index: false } : undefined };
}

export default async function BarberWebsite({ params }: Props) {
  const b = await load((await params).who); if (!b) notFound();
  const shop = b.place === "shop" ? { address: { "@type": "PostalAddress", streetAddress: b.address, addressLocality: b.city, addressRegion: b.state, addressCountry: "US" } } : { areaServed: b.city };
  const about = { "@context": "https://schema.org", "@type": "HairSalon", name: b.shopName || b.name, url: `${SITE}/${b.username}`, ...(b.photos.length ? { image: b.photos.slice(0, 3).map((p) => p.url) } : {}), ...(b.site.phone ? { telephone: b.site.phone } : {}), ...shop };
  return <>{!b.demo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(about).replace(/</g, "\\u003c") }} />}<div className="min-h-[100dvh]"><SiteView b={b} site={b.site} /></div></>;
}

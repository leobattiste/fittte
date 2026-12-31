import type { MetadataRoute } from "next";
import { askAsVisitor } from "@/lib/barber-meta";
import type { Barber } from "@/lib/barbers";
import { DOCS } from "@/lib/legal";
import { profileHref } from "@/lib/links";
import { SITE } from "@/lib/site";

export const revalidate = 3600;

/** Every public page. Example barbers are left out, as they are from search results. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/barbers", "/apply", "/help", ...Object.keys(DOCS).map((d) => `/legal/${d}`)];
  let barbers: Pick<Barber, "id" | "username" | "demo">[] = [];
  try { barbers = (await askAsVisitor("browse_barbers", {}, 3600)) as typeof barbers; } catch { /* The rest of the list is still right. */ }
  return [...pages, ...barbers.filter((b) => !b.demo).map(profileHref)].map((path) => ({ url: SITE + path }));
}

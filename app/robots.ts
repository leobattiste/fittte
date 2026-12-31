import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** Signed-in pages and server addresses have nothing for a search engine. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/app/", "/admin", "/dashboard", "/messages", "/notifications", "/appointments", "/profile", "/settings"] }, sitemap: `${SITE}/sitemap.xml` };
}

/** The brand and its address, in one place. Set NEXT_PUBLIC_SITE_URL to run the same code on another address (a preview, or before the domain is live). */
import { siteDomain } from "./site-domain";

export const NAME = "Haircutte";
export const SITE = siteDomain(process.env.NEXT_PUBLIC_SITE_URL);
export const HOST = SITE.replace(/^https?:\/\//, "");
/** The barber behind the first screen, on the site and in the app: Leonardo Hidalgo on Pexels (free to use), photo 7781845. */
export const WELCOME_PHOTO = "https://images.pexels.com/photos/7781845/pexels-photo-7781845.jpeg?auto=compress&cs=tinysrgb&w=1600";
export const SUPPORT_EMAIL = "support@haircutte.com";

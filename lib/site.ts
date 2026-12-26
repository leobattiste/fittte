/** The brand and its address, in one place. Set NEXT_PUBLIC_SITE_URL to run the same code on another address (a preview, or before the domain is live). */
export const NAME = "Haitian Barbers";
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.haitianbarbers.com").replace(/\/$/, "");
export const HOST = SITE.replace(/^https?:\/\//, "");
export const SUPPORT_EMAIL = "support@haitianbarbers.com";

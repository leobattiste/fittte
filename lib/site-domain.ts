export const HAIRCUTTE_SITE = "https://www.haircutte.com";
export const APP_LINK_HOSTS = ["www.haircutte.com", "haircutte.com", "www.fittte.com", "fittte.com"] as const;

/** Keep preview and test overrides. An older production setting follows the move to Haircutte. */
export function siteDomain(configured?: string) {
  const value = configured?.trim().replace(/\/+$/, "");
  return value && !/^https?:\/\/(www\.)?fittte\.com$/i.test(value) ? value : HAIRCUTTE_SITE;
}

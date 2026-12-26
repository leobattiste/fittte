/** Only paths inside this site: never another site, however the address is written. */
export const safePath = (p: string | null | undefined) => {
  if (!p || !p.startsWith("/") || /^\/[\\/]/.test(p) || /[\u0000-\u001f]/.test(p)) return null;
  try { return new URL(p, "https://site.invalid").origin === "https://site.invalid" ? p : null; } catch { return null; }
};

/** Only paths inside fittte: never another site, however the address is written. */
export const safePath = (p: string | null | undefined) => {
  if (!p || !p.startsWith("/") || /^\/[\\/]/.test(p) || /[\u0000-\u001f]/.test(p)) return null;
  try { return new URL(p, "https://fittte.invalid").origin === "https://fittte.invalid" ? p : null; } catch { return null; }
};

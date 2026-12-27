"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { mySite, saveSite, type Kit, type MyBarber, type MySite } from "./barbers";
import { SITE } from "./site";
import { useApp } from "./store";
import { shopOf, type Shop } from "./studio";
import { useMyBarber } from "./use-my-barber";
import { t } from "./i18n";

/** Their page as Studio and the website builder need it, with what they chose. Typing saves by itself a moment later. */
export function useStudio(): { site: MySite | null | undefined; shop: Shop | null; b: MyBarber | null | undefined; failed: boolean; load: () => Promise<void>; change: (p: Partial<MySite>) => void; live: boolean } {
  const { me, ready, signedIn, showToast } = useApp(), { b, failed, load: loadBarber } = useMyBarber();
  const [site, setSite] = useState<MySite | null | undefined>(undefined), [bad, setBad] = useState(false);
  const load = useCallback(async () => { try { setSite(await mySite()); setBad(false); } catch { setBad(true); } }, []);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load]);
  const waiting = useRef<Partial<MySite>>({}), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useCallback(async () => {
    clearTimeout(timer.current); const p = waiting.current; waiting.current = {};
    if (!Object.keys(p).length) return;
    try { await saveSite(p); } catch (e) { showToast((e as Error).message || t("Something went wrong. Try again.")); await load(); }
  }, [load, showToast]);
  useEffect(() => { const out = () => void flush(); window.addEventListener("pagehide", out); return () => { window.removeEventListener("pagehide", out); out(); }; }, [flush]);
  const change = useCallback((p: Partial<MySite>) => { waiting.current = { ...waiting.current, ...p }; setSite((s) => (s ? { ...s, ...p } : s)); clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 700); }, [flush]);
  const insta = (me.links?.instagram ?? "").replace(/^.*instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  return { site: b === null ? null : site, shop: b ? shopOf(b, me, insta, SITE) : null, b, failed: failed || bad, load: async () => { await Promise.all([load(), loadBarber()]); }, change, live: b?.status === "live" };
}
export type { Kit };

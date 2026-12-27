"use client";
import { useSyncExternalStore } from "react";

/** Light unless this browser was switched to dark in Profile. Kept in the browser, so it is right before the page draws (THEME_SCRIPT). */
export type Theme = "light" | "dark";
const KEY = "theme", BAR = { light: "#F4F4F4", dark: "#191919" } as const;
export const themeNow = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export function setTheme(to: Theme) {
  document.documentElement.dataset.theme = to;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[to]);
  try { localStorage.setItem(KEY, to); } catch { /* private browsing: it lasts for this visit */ }
  window.dispatchEvent(new Event("theme"));
}
const listen = (f: () => void) => { window.addEventListener("theme", f); return () => window.removeEventListener("theme", f); };
export const useTheme = () => useSyncExternalStore(listen, themeNow, (): Theme => "light");

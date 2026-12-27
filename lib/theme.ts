"use client";
import { useSyncExternalStore } from "react";

/** Light unless this browser chose dark, or to follow the device, in Settings, Preferences. Kept in the browser, so it is right before the page draws (THEME_SCRIPT). */
export type Theme = "light" | "dark";
export type ThemeChoice = Theme | "system";
const KEY = "theme", BAR = { light: "#F4F4F4", dark: "#191919" } as const;
const device = () => window.matchMedia("(prefers-color-scheme: dark)");
const saved = (): ThemeChoice => { try { const v = localStorage.getItem(KEY); return v === "dark" || v === "system" ? v : "light"; } catch { return "light"; } };
export const themeNow = (): Theme => (typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light");
function draw(choice: ThemeChoice) {
  const to: Theme = choice === "system" ? (device().matches ? "dark" : "light") : choice;
  document.documentElement.dataset.theme = to;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[to]);
  window.dispatchEvent(new Event("theme"));
}
export function setTheme(to: ThemeChoice) { try { localStorage.setItem(KEY, to); } catch { /* private browsing: it lasts for this visit */ } draw(to); }
const listen = (f: () => void) => {
  const turned = () => { if (saved() === "system") draw("system"); };
  window.addEventListener("theme", f); device().addEventListener("change", turned);
  return () => { window.removeEventListener("theme", f); device().removeEventListener("change", turned); };
};
export const useTheme = () => useSyncExternalStore(listen, themeNow, (): Theme => "light");
export const useThemeChoice = () => useSyncExternalStore(listen, saved, (): ThemeChoice => "light");

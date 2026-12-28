"use client";
import { useEffect, useSyncExternalStore } from "react";

export const ICON_CHOICES = [["black", "Black"], ["blue", "Blue"], ["red", "Red"]] as const;
export type IconChoice = (typeof ICON_CHOICES)[number][0];
const KEY = "app.icon";
const EVENT = "app-icon";
let memory: IconChoice = "black";
const valid = (value: string | null): IconChoice => value === "blue" || value === "red" ? value : "black";
const saved = (): IconChoice => {
  try { return valid(localStorage.getItem(KEY) ?? memory); } catch { return memory; }
};
function apply(color: IconChoice) {
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((link) => { link.href = `/icon-${color}.svg`; });
  document.querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-icon"]').forEach((link) => { link.href = `/apple-touch-icon-${color}.png`; });
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = `/manifest-${color}.webmanifest`;
}
export function setIconChoice(color: IconChoice) {
  memory = color;
  try { localStorage.setItem(KEY, color); } catch { /* This visit can still use the choice. */ }
  apply(color);
  window.dispatchEvent(new Event(EVENT));
}
const listen = (changed: () => void) => {
  const update = () => { apply(saved()); changed(); };
  window.addEventListener(EVENT, update);
  window.addEventListener("storage", update);
  return () => { window.removeEventListener(EVENT, update); window.removeEventListener("storage", update); };
};
export const useIconChoice = () => useSyncExternalStore(listen, saved, (): IconChoice => "black");
export function IconChoiceBridge() {
  useEffect(() => { apply(saved()); }, []);
  return null;
}

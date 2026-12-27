import { useSyncExternalStore } from "react";
import { t } from "./i18n";

/** Miles or kilometers, as chosen in Settings, Preferences. The database always counts in miles. The same file is in the iPhone app; each keeps the choice its own way. */
export type Unit = "mi" | "km";
let unit: Unit = "mi";
const listeners = new Set<() => void>();
export const unitNow = () => unit;
export function setUnit(to: Unit) { unit = to; listeners.forEach((f) => f()); }
export const useUnit = (): Unit => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, unitNow, (): Unit => "mi");
/** "3 mi" or "5 km". */
export const far = (miles: number) => (unit === "km" ? t("{n} km", { n: Math.round(miles * 1.609) || (miles ? 1 : 0) }) : t("{n} mi", { n: miles }));

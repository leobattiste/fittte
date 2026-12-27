"use client";
import { useSyncExternalStore } from "react";
import { isBarber } from "./links";
import type { Me } from "./types";

/** A barber can look at the place as a client: Appointments comes back in the menu instead of the Dashboard. Kept in this browser. */
const KEY = "mode";
const now = () => { try { return localStorage.getItem(KEY) === "client"; } catch { return false; } };
const listen = (f: () => void) => { window.addEventListener("mode", f); return () => window.removeEventListener("mode", f); };
export const useClientMode = () => useSyncExternalStore(listen, now, () => false);
export function setClientMode(on: boolean) { try { if (on) localStorage.setItem(KEY, "client"); else localStorage.removeItem(KEY); } catch { /* it lasts for this visit */ } window.dispatchEvent(new Event("mode")); }
/** Works from the Dashboard right now. */
export const useWorks = (me: Pick<Me, "barber">) => { const client = useClientMode(); return isBarber(me) && !client; };

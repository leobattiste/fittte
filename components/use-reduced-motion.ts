"use client";
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => { const m = matchMedia(QUERY); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };

/** Whether the person asked for less motion. Starts false to match the server's HTML, then updates right after the page loads. */
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);

"use client";
import { setUnit, useUnit, type Unit } from "./units";

/** Remembers miles or kilometers in this browser. */
const KEY = "unit";
export { useUnit };
export function chooseUnit(to: Unit) { try { localStorage.setItem(KEY, to); } catch { /* it lasts for this visit */ } setUnit(to); }
export function loadUnit() { try { if (localStorage.getItem(KEY) === "km") setUnit("km"); } catch { /* miles */ } }

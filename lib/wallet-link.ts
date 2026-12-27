"use client";
import { useEffect, useState } from "react";
import { post } from "./pay";

let ready: Promise<boolean> | null = null;
/** Wallet is on iPhones and Macs, and only once an admin has set it up. */
export function useWallet() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)) return;
    ready ??= fetch("/api/wallet/link").then((r) => r.json()).then((r: { ready?: boolean }) => Boolean(r.ready)).catch(() => { ready = null; return false; });
    void ready.then(setOn);
  }, []);
  return on;
}
export const openPass = async (id: string) => { const { path } = await post<{ path: string }>("/api/wallet/link", { id }); location.href = path; };

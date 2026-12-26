"use client";
import { useCallback, useEffect, useState } from "react";
import { myAppointments, type Appointment } from "./barbers";
import { useApp } from "./store";

/** My appointments on one side of the chair. Refreshes when the page comes back into view and when a notification arrives. */
export function useAppointments(side: "client" | "barber") {
  const { ready, signedIn, me } = useApp();
  const [list, setList] = useState<Appointment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try { setList((await myAppointments()).filter((a) => a.side === side)); setFailed(false); } catch { setFailed(true); }
  }, [side]);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load, me.unreadNotifications]);
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible" && signedIn) void load(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load, signedIn]);
  return { list, failed: failed && !list, load };
}

"use client";
import { useCallback, useEffect, useState } from "react";
import { myBarber, saveBarber, type BarberPatch, type MyBarber } from "./barbers";
import { t } from "./i18n";
import { useApp } from "./store";

export interface Editor {
  b: MyBarber;
  /** Saves one part. Says what's wrong and puts the old value back when it can't. */
  save: (p: BarberPatch) => Promise<boolean>;
  reload: () => Promise<void>;
  /** Runs a change and reloads, with the error as a toast. */
  run: (f: () => Promise<unknown>, done?: string) => Promise<boolean>;
  busy: boolean;
  say: (text: string) => void;
}
export function useMyBarber(): { b: MyBarber | null | undefined; failed: boolean; load: () => Promise<void>; editor: Editor | null; start: () => Promise<void>; busy: boolean } {
  const { ready, signedIn, showToast, me } = useApp();
  const [b, setB] = useState<MyBarber | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setB(await myBarber()); setFailed(false); } catch { setFailed(true); } }, []);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load, me.barber]);
  const run = useCallback(async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await f(); await load(); if (done) showToast(done); return true; }
    catch (e) { showToast((e as Error).message); await load(); return false; }
    finally { setBusy(false); }
  }, [load, showToast]);
  const save = useCallback((p: BarberPatch) => run(() => saveBarber(p)), [run]);
  const start = useCallback(async () => { await run(() => saveBarber({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }), t("Saved as a draft")); }, [run]);
  return { b, failed: failed && b === undefined, load, editor: b ? { b, save, reload: load, run, busy, say: showToast } : null, start, busy };
}

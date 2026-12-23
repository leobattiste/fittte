"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_PAGES, isAppPage, type AppPage } from "@/lib/app-link";
import { getSupabase } from "@/lib/supabase";
import { Button, Skeleton } from "@/components/ui";

/** Where the iPhone app lands when it opens a fittte.com page: signs in with the app's single-use ticket, then moves on. */
export default function OpenFromApp() {
  const ticket = useRef<{ token: string; to: AppPage } | null>(null);
  const [state, setState] = useState<"working" | "switch" | "failed">("working");

  const enter = useCallback(async () => {
    const sb = getSupabase(), t = ticket.current;
    if (!sb || !t) return setState("failed");
    setState("working");
    const { error } = await sb.auth.verifyOtp({ token_hash: t.token, type: "magiclink" });
    if (error) return setState("failed");
    // A full load, so every part of the page starts as the right person.
    location.replace(APP_PAGES[t.to]);
  }, []);

  useEffect(() => {
    if (ticket.current) return;
    const q = new URLSearchParams(location.hash.slice(1));
    const token = q.get("t") ?? "", to = q.get("to");
    history.replaceState(null, "", location.pathname); // keep the ticket out of the history
    if (!token || !isAppPage(to)) { setState("failed"); return; }
    ticket.current = { token, to };
    void getSupabase()?.auth.getUser().then(({ data }) => {
      if (!data.user) void enter();
      // Already in with the same account: nothing to do. Someone else: ask before replacing them.
      else if (data.user.id === q.get("u")) location.replace(APP_PAGES[to]);
      else setState("switch");
    });
  }, [enter]);

  if (state === "working") return <div className="px-4 pt-6" aria-busy="true" aria-label="Opening"><Skeleton className="h-[160px] rounded-[20px]" /></div>;
  return (
    <div className="px-4 pt-6">
      <h1 className="text-title3 font-semibold">{state === "switch" ? "Continue from the app" : "This link has expired"}</h1>
      <p className="mt-1.5 text-subhead text-charcoal-60">{state === "switch" ? "This signs this browser in with the account you use in the fittte app." : "Go back to the fittte app and open the page again."}</p>
      {state === "switch" && <Button className="mt-5" onClick={() => void enter()}>Continue</Button>}
    </div>
  );
}

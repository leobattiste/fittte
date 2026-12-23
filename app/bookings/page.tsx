"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { BookingList } from "@/components/booking-list";
import { myBookings, type Booking } from "@/lib/bookings-api";

export default function Page() { return <Suspense><Bookings /></Suspense>; }

/** What you've booked as a customer. Partners manage bookings with them in Dashboard. */
function Bookings() {
  const { me, signedIn, ready, showToast } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const [list, setList] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const target = params.get("b");
  const load = useCallback(() => myBookings().then((l) => {
    // A link to a booking of your own service (from a notification) belongs in Dashboard.
    setError(null);
    const linked = l.find((b) => b.id === target);
    if (linked && linked.partnerId === me.id) { router.replace(`/dashboard?b=${linked.id}`); return; }
    setList(l.filter((b) => b.clientId === me.id));
  }).catch(() => { setError("We couldn't load your bookings. Check your connection and try again."); showToast("Couldn't load your bookings"); }), [showToast, me.id, target, router]);
  useEffect(() => { if (ready && signedIn) void load(); }, [ready, signedIn, load]);

  if (ready && !signedIn) return <div className="px-4"><h1 className="text-largetitle font-bold">Bookings</h1><p className="mt-2 text-body text-charcoal-60"><button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))} className="underline underline-offset-4">Sign in</button> to see your bookings.</p></div>;
  return (
    <div className="min-w-0 pb-10">
      <div className="px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">Bookings</h1></div>
      <BookingList side="client" list={list} load={load} highlight={target} error={error} />
    </div>
  );
}

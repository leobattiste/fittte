"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppointmentCard } from "@/components/appointment";
import { Tabs } from "@/components/tabs";
import { Button, Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import { isUpcoming } from "@/lib/barbers";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { useAppointments } from "@/lib/use-appointments";

type Tab = "upcoming" | "completed" | "cancelled";
export default function Page() { return <Suspense><Appointments /></Suspense>; }

/** What this person booked as a client. A barber's own clients are in the Dashboard. */
function Appointments() {
  const { ready, signedIn } = useApp();
  const wanted = useSearchParams().get("a");
  const { list, failed, load } = useAppointments("client");
  const [tab, setTab] = useState<Tab | null>(null);
  const of = (x: Tab) => (list ?? []).filter((a) => (x === "upcoming" ? isUpcoming(a) : x === "completed" ? a.status === "completed" || (a.status === "confirmed" && !isUpcoming(a)) : ["cancelled", "declined", "no_show"].includes(a.status) || (["requested", "held"].includes(a.status) && !isUpcoming(a))));
  const now = tab ?? (wanted && list ? (["upcoming", "completed", "cancelled"] as const).find((x) => of(x).some((a) => a.id === wanted)) ?? "upcoming" : "upcoming");
  const shown = now === "upcoming" ? of(now).reverse() : of(now);
  useEffect(() => { if (wanted && list) document.getElementById(`a-${wanted}`)?.scrollIntoView({ block: "center" }); }, [wanted, list]);
  const title = <div className="px-4"><h1 className="text-largetitle font-bold">{t("Appointments")}</h1></div>;
  if (ready && !signedIn) return <>{title}<Empty title={t("Sign in to see your appointments")} text={t("Everything you book shows up here.")} action={<Button onClick={() => window.dispatchEvent(new CustomEvent("open-auth", { detail: "in" }))}>{t("Sign in")}</Button>} /></>;
  return (
    <>
      {title}
      <div className="mx-4 mt-2"><Tabs id="appointments" label={t("Appointments")} value={now} onChange={setTab} options={[{ value: "upcoming", label: t("Upcoming") }, { value: "completed", label: t("Completed") }, { value: "cancelled", label: t("Cancelled") }]} /></div>
      <div role="tabpanel" id={`appointments-panel-${now}`} aria-labelledby={`appointments-tab-${now}`} className="flex flex-col gap-3 pt-3">
        {failed ? <LoadError text={t("We couldn't load your appointments. Check your connection and try again.")} onRetry={() => void load()} />
          : !list ? [0, 1].map((i) => <Skeleton key={i} className="mx-4 h-[170px]" />)
          : !shown.length ? <Empty title={now === "upcoming" ? t("Nothing booked yet") : now === "completed" ? t("No past appointments") : t("Nothing cancelled")} text={now === "upcoming" ? t("Find a barber and pick a time. It takes under a minute.") : t("They'll show up here.")} action={now === "upcoming" && <Link href="/barbers" className={linkButton.filled}>{t("Find a barber")}</Link>} />
          : shown.map((a) => <div key={a.id} className="px-4"><AppointmentCard a={a} onChange={() => void load()} on={a.id === wanted} /></div>)}
      </div>
    </>
  );
}

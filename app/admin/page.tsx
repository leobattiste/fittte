"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase, errText } from "@/lib/supabase";
import { adminAppointments, adminBarbers, manageBarber, placeName, type AdminAppointment, type AdminBarber } from "@/lib/barbers";
import { useApp } from "@/lib/store";
import { Tabs } from "@/components/tabs";
import { AccountsPanel, SettingsPanel, SuspendSheet, type Target } from "@/components/admin-tools";
import { NavBar, Button, Empty, linkButton, LoadError, Skeleton } from "@/components/ui";

type Tab = "barbers" | "drafts" | "appointments" | "reports" | "accounts" | "settings";
const STATUS: Record<AdminBarber["status"], string> = { draft: "Draft", live: "Live", paused: "Paused by them", removed: "Taken down" };
interface AdminFeedback { id: string; kind: "problem" | "idea"; body: string; created_at: string; name: string; user_id: string | null }
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
interface AdminReport {
  review: boolean;
  id: string; reason: string; details: string | null; status: string; created_at: string;
  subject: { id: string; name: string; username: string | null; suspended?: boolean; admin?: boolean }; reporter: string;
  appointment?: { id: string; services: { name: string }[]; starts_at: string; price_cents: number; status: string; deposit: string } | null;
}

export default function Admin() {
  const { showToast, me, ready } = useApp();
  const [tab, setTab] = useState<Tab>("barbers");
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [notes, setNotes] = useState<AdminFeedback[]>([]);
  const [failed, setFailed] = useState(false);
  const [barbers, setBarbers] = useState<AdminBarber[] | null>(null);
  const [visits, setVisits] = useState<AdminAppointment[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspending, setSuspending] = useState<Target | null>(null);
  const [accountsKey, setAccountsKey] = useState(0);
  /** Barbers publish themselves. Here a page is only taken down, put back, or given the plan for free. */
  const act = async (b: AdminBarber, action: Parameters<typeof manageBarber>[1], done: string) => {
    setBusyId(b.id);
    try { await manageBarber(b.id, action); showToast(done); await load(); }
    catch (e) { showToast((e as Error).message); } finally { setBusyId(null); }
  };
  const sb = getSupabase();

  const load = useCallback(async () => {
    if (!me.isAdmin) return;
    setFailed(false);
    const [r, b, v, f] = await Promise.allSettled([sb!.rpc("admin_reports"), adminBarbers(), adminAppointments(), sb!.rpc("admin_feedback")]);
    if (f.status === "fulfilled" && !f.value.error) setNotes((f.value.data ?? []) as AdminFeedback[]); else setFailed(true);
    if (r.status === "fulfilled" && !r.value.error) setReports((r.value.data ?? []) as AdminReport[]); else setFailed(true);
    if (b.status === "fulfilled") setBarbers(b.value); else setFailed(true);
    if (v.status === "fulfilled") setVisits(v.value); else setFailed(true);
  }, [sb, me.isAdmin]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);

  if (!ready) return <><NavBar title="Admin" /><Skeleton className="mx-4 h-[160px] rounded-card" /></>;
  if (!me.isAdmin) return <><NavBar title="Admin" /><Empty title="Admins only" text="This area is for the Haircutte review team." /></>;

  const resolve = async (id: string, status: "actioned" | "dismissed") => {
    if (!sb) return;
    setBusyId(id);
    const { error } = await sb.from("reports").update({ status }).eq("id", id);
    setBusyId(null);
    if (error) return showToast(errText(error));
    showToast(status === "actioned" ? "Marked handled" : "Dismissed");
    void load();
  };

  const removeReview = async (id: string) => {
    if (!sb) return;
    setBusyId(id);
    const { error } = await sb.rpc("admin_remove_review", { p_report: id });
    setBusyId(null);
    if (error) return showToast(errText(error));
    showToast("Review deleted");
    void load();
  };

  const listed = (barbers ?? []).filter((b) => b.status !== "draft"), drafts = (barbers ?? []).filter((b) => b.status === "draft"), shown = tab === "drafts" ? drafts : listed;
  return (
    <>
      <NavBar title="Admin" />
      <div className="mx-4"><Tabs id="admin" label="Admin" value={tab} onChange={setTab} options={[
        { value: "barbers", label: "Barbers" }, { value: "drafts", label: `Drafts${drafts.length ? ` (${drafts.length})` : ""}` }, { value: "appointments", label: "Appointments" },
        { value: "reports", label: `Reports${(reports?.length ?? 0) + notes.length ? ` (${(reports?.length ?? 0) + notes.length})` : ""}` }, { value: "accounts", label: "Accounts" }, { value: "settings", label: "Settings" },
      ]} /></div>
      {failed && <LoadError text="Some of this couldn't load. Check your connection and try again." onRetry={() => void load()} />}
      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`}>

      {tab === "accounts" && <AccountsPanel key={accountsKey} onSuspend={setSuspending} />}
      {tab === "settings" && <SettingsPanel />}

      {(tab === "barbers" || tab === "drafts") && (
        <div className="flex flex-col gap-3 px-4 pt-4">
          {barbers === null ? !failed && <Skeleton className="h-[220px]" /> : !shown.length && <p className="text-subhead text-muted">{tab === "drafts" ? "Nobody is filling in a page right now." : "No barbers yet."}</p>}
          {shown.map((b) => (
            <article key={b.id} className="card p-4">
              <p className="text-headline"><Link href={`/@${b.username ?? b.id}`} className="underline-offset-4 hover:underline">{b.name}</Link> <span className="font-normal text-muted">· {STATUS[b.status]}</span></p>
              <p className="break-words text-subhead text-muted">{b.email}{b.phone ? ` · ${b.phone}` : ""}</p>
              {b.shop && <p className="mt-2 text-subhead">{b.shop}{b.place ? ` · ${placeName(b.place)}${b.travelMiles && b.place === "mobile" ? `, ${b.travelMiles} miles` : ""}` : ""}</p>}
              {b.fullName && <p className="mt-2 text-subhead">{b.fullName}{b.birthdate ? `, born ${b.birthdate}` : ""}{b.licenseAt ? ` · Confirmed their license on ${new Date(b.licenseAt).toLocaleDateString()}` : ""}</p>}
              {b.fullName && b.status !== "draft" && <a href="https://www.myfloridalicense.com/wl11.asp" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-subhead underline underline-offset-4">Look up a license at MyFloridaLicense</a>}
              {b.photos.length > 0 && <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">{b.photos.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="shrink-0"><img src={u} alt="" loading="lazy" className="h-[110px] w-[88px] rounded-[14px] object-cover" /></a>)}</div>}
              <p className="mt-2 text-subhead text-muted">{b.status === "draft" && b.missing ? `${b.missing} ${b.missing === 1 ? "thing" : "things"} missing` : `Plan: ${b.plan.free ? "free" : b.plan.status === "none" ? "none" : `${b.plan.status}${b.plan.every ? `, ${b.plan.every}ly` : ""}${b.plan.live === false ? " (test)" : ""}`} · Deposits ${b.payouts ? "on" : "off"}`}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!b.plan.ok && b.status !== "removed" && <Button small variant="tinted" disabled={busyId === b.id} onClick={() => { if (window.confirm(`Give ${b.name} the plan for free? They can publish without paying.`)) void act(b, "waive", "Free plan given"); }}>Free plan</Button>}
                {["live", "paused"].includes(b.status) && <Button small variant="tinted" disabled={busyId === b.id} onClick={() => { if (window.confirm(`Take ${b.name} off Barbers? Appointments they already have stay.`)) void act(b, "unlist", "Taken off Barbers"); }}>Take down</Button>}
                {b.status === "removed" && <Button small variant="tinted" disabled={busyId === b.id} onClick={() => void act(b, "relist", "Back on Barbers")}>Put back</Button>}
              </div>
            </article>))}
        </div>
      )}
      {tab === "appointments" && (
        <div className="flex flex-col gap-3 px-4 pt-4">
          {visits === null ? !failed && <Skeleton className="h-[160px]" /> : !visits.length && <p className="text-subhead text-muted">No appointments yet.</p>}
          {visits?.map((a) => <article key={a.id} className="card p-4"><p className="text-footnote text-muted">{new Date(a.startsAt).toLocaleString()}</p><p className="mt-1 text-headline">{a.client} → {a.barber}</p><p className="text-subhead">{a.services} · {usd(a.priceCents)} · {a.status.replace("_", " ")}</p>{a.deposit !== "none" && <p className="mt-1 break-words text-subhead text-muted">Deposit {usd(a.depositCents)} · {a.deposit.replace("_", " ")}{a.live === false ? " (test)" : ""}{a.paymentIntent ? ` · ${a.paymentIntent}` : ""}</p>}</article>)}
        </div>
      )}

      {tab !== "reports" ? null : (
        <div className="flex flex-col gap-3 px-4 pt-4">
          {reports === null ? !failed && <Skeleton className="h-[160px] rounded-card" /> : !reports.length && !notes.length && <p className="text-subhead text-muted">No open reports.</p>}
          {notes.map((n) => <article key={n.id} className="card p-4"><p className="text-footnote text-muted">{new Date(n.created_at).toLocaleString()} · from {n.name}</p><p className="mt-1 text-headline">{n.kind === "idea" ? "Idea" : "Problem"}</p><p className="mt-1 whitespace-pre-line text-body [overflow-wrap:anywhere]">{n.body}</p>
            <div className="mt-3 flex gap-2">{n.user_id && n.user_id !== me.id && <Link href={`/messages/new?to=${n.user_id}&name=${encodeURIComponent(n.name)}`} className={`${linkButton.tinted} flex-1`}>Message</Link>}<Button className="flex-1" disabled={busyId === n.id} onClick={async () => { setBusyId(n.id); const { error } = await sb!.rpc("admin_close_feedback", { p_id: n.id }); setBusyId(null); if (error) showToast(errText(error)); else { showToast("Marked handled"); setNotes((l) => l.filter((x) => x.id !== n.id)); } }}>Mark handled</Button></div></article>)}
          {reports?.map((r) => (
            <article key={r.id} className="card p-4">
              <p className="text-footnote text-muted">{new Date(r.created_at).toLocaleString()} · from {r.reporter}</p>
              <p className="mt-1 text-headline font-semibold">{r.reason}</p>
              <p className="text-subhead">About <Link className="underline underline-offset-4" href={`/@${r.subject.username ?? r.subject.id}`}>{r.subject.name}</Link>{r.subject.suspended && <span className="text-danger"> · Suspended</span>}</p>
              {r.details && <p className="mt-1 whitespace-pre-line break-words text-subhead text-muted">{r.details}</p>}
              {r.appointment && <p className="mt-1 text-subhead text-muted">Appointment: {r.appointment.services.map((x) => x.name).join(", ")}, {new Date(r.appointment.starts_at).toLocaleString()} · {usd(r.appointment.price_cents)} · {r.appointment.status} · deposit {r.appointment.deposit}</p>}
              <div className="mt-3 flex gap-2">
                <Button variant="tinted" className="flex-1" disabled={busyId === r.id} onClick={() => resolve(r.id, "dismissed")}>Dismiss</Button>
                <Button className="flex-1" disabled={busyId === r.id} onClick={() => resolve(r.id, "actioned")}>Mark handled</Button>
                {r.review && <Button variant="danger" className="flex-1" disabled={busyId === r.id} onClick={() => void removeReview(r.id)}>Delete review</Button>}
              </div>
              {!r.subject.suspended && !r.subject.admin && r.subject.id !== me.id && <button type="button" onClick={() => setSuspending(r.subject)} className="mt-1 min-h-[44px] text-body text-danger">Suspend {r.subject.name}</button>}
            </article>
          ))}
        </div>
      )}
      </div>
      <SuspendSheet target={suspending} onClose={() => setSuspending(null)} onDone={() => { setAccountsKey((k) => k + 1); void load(); }} />
    </>
  );
}

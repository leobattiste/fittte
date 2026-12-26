"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase, errText } from "@/lib/supabase";
import { Flag } from "@/components/hi";
import { adminAppointments, adminBarbers, reviewApplication, type AdminAppointment, type AdminBarber } from "@/lib/barbers";
import { useApp } from "@/lib/store";
import { Tabs } from "@/components/tabs";
import { AccountsPanel, SettingsPanel, SuspendSheet, type Target } from "@/components/admin-tools";
import { NavBar, Button, Empty, LoadError, Sheet, Skeleton } from "@/components/ui";

type Tab = "applications" | "barbers" | "appointments" | "reports" | "accounts" | "settings";
const STATUS: Record<AdminBarber["status"], string> = { draft: "Draft", submitted: "Waiting for you", changes: "Asked for a change", approved: "Approved, fee due", live: "Live", paused: "Paused by them", removed: "Taken down" };
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
interface AdminReport {
  id: string; reason: string; details: string | null; status: string; created_at: string;
  subject: { id: string; name: string; username: string | null; suspended?: boolean; admin?: boolean }; reporter: string;
  appointment?: { id: string; services: { name: string }[]; starts_at: string; price_cents: number; status: string; deposit: string } | null;
}

export default function Admin() {
  const { showToast, me, ready } = useApp();
  const [tab, setTab] = useState<Tab>("applications");
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [barbers, setBarbers] = useState<AdminBarber[] | null>(null);
  const [visits, setVisits] = useState<AdminAppointment[] | null>(null);
  const [changing, setChanging] = useState<AdminBarber | null>(null);
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspending, setSuspending] = useState<Target | null>(null);
  const [accountsKey, setAccountsKey] = useState(0);
  /** The fee is due only after approval, so nobody pays before their license is checked. */
  const act = async (b: AdminBarber, action: Parameters<typeof reviewApplication>[1], done: string, note = "") => {
    setBusyId(b.id);
    try { const status = await reviewApplication(b.id, action, note); showToast(action === "approve" && status === "live" ? "Approved. Their page is live." : done); setChanging(null); await load(); }
    catch (e) { showToast((e as Error).message); } finally { setBusyId(null); }
  };
  const sb = getSupabase();

  const load = useCallback(async () => {
    if (!me.isAdmin) return;
    setFailed(false);
    const [r, b, v] = await Promise.allSettled([sb!.rpc("admin_reports"), adminBarbers(), adminAppointments()]);
    if (r.status === "fulfilled" && !r.value.error) setReports((r.value.data ?? []) as AdminReport[]); else setFailed(true);
    if (b.status === "fulfilled") setBarbers(b.value); else setFailed(true);
    if (v.status === "fulfilled") setVisits(v.value); else setFailed(true);
  }, [sb, me.isAdmin]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);

  if (!ready) return <><NavBar title="Admin" /><Skeleton className="mx-4 h-[160px] rounded-card" /></>;
  if (!me.isAdmin) return <><NavBar title="Admin" /><Empty icon={<Flag className="h-6 w-6" />} title="Admins only" text="This area is for the Haitian Barbers review team." /></>;

  const resolve = async (id: string, status: "actioned" | "dismissed") => {
    if (!sb) return;
    setBusyId(id);
    const { error } = await sb.from("reports").update({ status }).eq("id", id);
    setBusyId(null);
    if (error) return showToast(errText(error));
    showToast(status === "actioned" ? "Marked handled" : "Dismissed");
    void load();
  };

  const waiting = (barbers ?? []).filter((b) => b.status === "submitted"), listed = (barbers ?? []).filter((b) => ["live", "paused", "approved", "removed"].includes(b.status)), drafts = (barbers ?? []).filter((b) => ["draft", "changes"].includes(b.status));
  return (
    <>
      <NavBar title="Admin" />
      <div className="mx-4"><Tabs id="admin" label="Admin" value={tab} onChange={setTab} options={[
        { value: "applications", label: `Applications${waiting.length ? ` (${waiting.length})` : ""}` },
        { value: "barbers", label: "Barbers" }, { value: "appointments", label: "Appointments" },
        { value: "reports", label: `Reports${reports?.length ? ` (${reports.length})` : ""}` }, { value: "accounts", label: "Accounts" }, { value: "settings", label: "Settings" },
      ]} /></div>
      {failed && <LoadError text="Some of this couldn't load. Check your connection and try again." onRetry={() => void load()} />}
      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`}>

      {tab === "accounts" && <AccountsPanel key={accountsKey} onSuspend={setSuspending} />}
      {tab === "settings" && <SettingsPanel />}

      {(tab === "applications" || tab === "barbers") && (
        <div className="flex flex-col gap-3 px-4 pt-4">
          {barbers === null ? !failed && <Skeleton className="h-[220px]" /> : !(tab === "applications" ? [...waiting, ...drafts] : listed).length && <p className="text-subhead text-muted">{tab === "applications" ? "No applications yet." : "No barbers yet."}</p>}
          {(tab === "applications" ? [...waiting, ...drafts] : listed).map((b) => (
            <article key={b.id} className="card p-4">
              <p className="text-headline"><Link href={`/@${b.username ?? b.id}`} className="underline-offset-4 hover:underline">{b.name}</Link> <span className="font-normal text-muted">· {STATUS[b.status]}</span></p>
              <p className="break-words text-subhead text-muted">{b.email}{b.phone ? ` · ${b.phone}` : ""}</p>
              {b.shop && <p className="mt-2 text-subhead">{b.shop}{b.works ? ` · ${{ own: "own shop", chair: "rents a chair", employee: "works for the shop" }[b.works] ?? ""}` : ""}</p>}
              {b.licenseNumber && <p className="mt-2 text-body">License <b className="select-all">{b.licenseNumber}</b> ({b.licenseState}) · {b.fullName}{b.birthdate ? `, born ${b.birthdate}` : ""}</p>}
              {b.licenseNumber && b.licenseState === "FL" && <a href="https://www.myfloridalicense.com/wl11.asp" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-subhead underline underline-offset-4">Look it up at MyFloridaLicense</a>}
              {b.photos.length > 0 && <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">{b.photos.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="shrink-0"><img src={u} alt="" loading="lazy" className="h-[110px] w-[88px] rounded-[14px] object-cover" /></a>)}</div>}
              <p className="mt-2 text-subhead text-muted">{b.status === "draft" ? `${b.missing} ${b.missing === 1 ? "thing" : "things"} missing` : `Fee ${b.feeWaived ? "waived" : b.feePaid ? `paid${b.feeLive ? "" : " (test)"}` : "not paid"} · Deposits ${b.payouts ? "on" : "off"}`}{b.reviewNote ? ` · Your note: ${b.reviewNote}` : ""}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {b.status === "submitted" && <><Button small disabled={busyId === b.id} onClick={() => void act(b, "approve", "Approved. They can pay the $50 now.")}>Approve</Button><Button small variant="tinted" onClick={() => { setNote(""); setChanging(b); }}>Ask for a change</Button></>}
                {!b.feePaid && !b.feeWaived && b.status !== "removed" && <Button small variant="tinted" disabled={busyId === b.id} onClick={() => { if (window.confirm(`Waive the $50 for ${b.name}? ${b.status === "approved" ? "Their page goes live now." : "Their page goes live as soon as you approve them."}`)) void act(b, "waive", "Fee waived"); }}>Waive fee</Button>}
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
          {reports === null ? !failed && <Skeleton className="h-[160px] rounded-card" /> : !reports.length && <p className="text-subhead text-muted">No open reports.</p>}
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
              </div>
              {!r.subject.suspended && !r.subject.admin && r.subject.id !== me.id && <button type="button" onClick={() => setSuspending(r.subject)} className="mt-1 min-h-[44px] text-body text-danger">Suspend {r.subject.name}</button>}
            </article>
          ))}
        </div>
      )}
      </div>
      <Sheet open={changing !== null} onClose={() => setChanging(null)} title="Ask for a change" detent="auto"><div className="px-4"><label className="block"><span className="block px-4 pb-2 text-subhead text-muted">What should {changing?.name} fix? They see this.</span><textarea rows={4} value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} className="field-area" /></label><Button className="mt-3 w-full" disabled={!note.trim() || busyId !== null} onClick={() => changing && void act(changing, "changes", "Sent", note)}>Send</Button></div></Sheet>
      <SuspendSheet target={suspending} onClose={() => setSuspending(null)} onDone={() => { setAccountsKey((k) => k + 1); void load(); }} />
    </>
  );
}

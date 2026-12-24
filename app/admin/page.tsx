"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase, errText } from "@/lib/supabase";
import { Flag } from "@/components/hi";
import { useApp } from "@/lib/store";
import { Tabs } from "@/components/tabs";
import { AccountsPanel, LaunchPanel, SuspendSheet, type Target } from "@/components/admin-tools";
import { NavBar, Button, Empty, LoadError, Skeleton } from "@/components/ui";

type Tab = "reports" | "accounts" | "applications" | "payments" | "launch";
interface AdminApplication {
  user_id: string; name: string | null; username: string | null; started_at: string | null; updated_at: string; submitted_at: string | null;
  identity: string; identity_live: boolean; fee_paid: boolean; fee_live: boolean; fee_amount: number | null; fee_waived: boolean; fee_refunded_at: string | null;
  missing: number; payouts: boolean | null; approved: boolean;
}
interface AdminPayment {
  id: string; status: string; amount_cents: number; fee_cents: number; starts_at: string; paid_at: string | null; charge_error: string | null;
  payment_intent: string | null; client: string | null; partner: string | null;
}
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
interface AdminReport {
  id: string; reason: string; details: string | null; status: string; created_at: string;
  subject: { id: string; name: string; username: string | null; suspended?: boolean; admin?: boolean }; reporter: string;
  booking?: { id: string; activity: string; starts_at: string; amount_cents: number; status: string } | null;
}

export default function Admin() {
  const { showToast, mode, me, ready } = useApp();
  const [tab, setTab] = useState<Tab>("reports");
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [apps, setApps] = useState<AdminApplication[] | null>(null);
  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [suspending, setSuspending] = useState<Target | null>(null);
  const [accountsKey, setAccountsKey] = useState(0);
  /** Waive an applicant's fee (lists them if their application is complete), or take a partner off Partners. */
  const appAction = async (a: AdminApplication, action: "waive" | "unlist") => {
    const who = a.name || "this member";
    if (!window.confirm(action === "waive" ? `Waive the $39 fee for ${who}? They'll be listed as soon as their application is complete.` : `Take ${who} off Partners? Their application stays saved and they can pay to relist.`)) return;
    if (!sb) return;
    setBusyId(a.user_id);
    const r = action === "waive" ? await sb!.rpc("admin_waive_partner_fee", { p_user: a.user_id }) : await sb!.rpc("admin_unlist_partner", { p_user: a.user_id });
    setBusyId(null);
    if (r.error) return showToast(errText(r.error));
    const d = r.data as { listed?: boolean; missing?: number } | null;
    showToast(action === "unlist" ? "Removed from Partners" : d?.listed ? "Fee waived. They're listed." : `Fee waived. They'll be listed once ${d?.missing ?? "the remaining"} missing items are done.`);
    void load();
  };
  const sb = getSupabase();

  const load = useCallback(async () => {
    if (mode !== "live") { setReports([]); setApps([]); setPayments([]); return; }
    if (!me.isAdmin) return;
    setFailed(false);
    const [r, a, p] = await Promise.all([sb!.rpc("admin_reports"), sb!.rpc("admin_partner_applications"), sb!.rpc("admin_booking_payments")]);
    if (r.error || a.error || p.error) setFailed(true);
    if (!r.error) setReports((r.data ?? []) as AdminReport[]);
    if (!a.error) setApps((a.data ?? []) as AdminApplication[]);
    if (!p.error) setPayments((p.data ?? []) as AdminPayment[]);
  }, [mode, sb, me.isAdmin]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);

  if (!ready) return <><NavBar title="Admin" /><Skeleton className="mx-4 h-[160px] rounded-card" /></>;
  if (mode === "live" && !me.isAdmin) return <><NavBar title="Admin" /><Empty icon={<Flag className="h-6 w-6" />} title="Admins only" text="This area is for the fittte review team." /></>;

  const resolve = async (id: string, status: "actioned" | "dismissed") => {
    if (!sb) return;
    setBusyId(id);
    const { error } = await sb.from("reports").update({ status }).eq("id", id);
    setBusyId(null);
    if (error) return showToast(errText(error));
    showToast(status === "actioned" ? "Marked handled" : "Dismissed");
    void load();
  };

  return (
    <>
      <NavBar title="Admin" />
      <div className="mx-4"><Tabs id="admin" label="Admin" value={tab} onChange={setTab} options={[
        { value: "reports", label: `Reports${reports?.length ? ` (${reports.length})` : ""}` },
        { value: "accounts", label: "Accounts" },
        { value: "applications", label: "Applications" },
        { value: "payments", label: "Payments" },
        { value: "launch", label: "Launch" },
      ]} /></div>
      {failed && <LoadError text="Some of this couldn't load. Check your connection and try again." onRetry={() => void load()} />}
      <div role="tabpanel" id={`admin-panel-${tab}`} aria-labelledby={`admin-tab-${tab}`}>

      {tab === "accounts" && <AccountsPanel key={accountsKey} onSuspend={setSuspending} />}
      {tab === "launch" && <LaunchPanel />}

      {tab === "applications" && (
        <div className="flex flex-col gap-3 px-4 pt-4">
          {apps === null ? !failed && <Skeleton className="h-[160px] rounded-card" /> : !apps.length && <p className="text-subhead text-muted">No partner applications yet.</p>}
          {apps?.map((a) => (
            <article key={a.user_id} className="card p-4">
              <p className="text-footnote text-muted">Updated {new Date(a.updated_at).toLocaleString()}</p>
              <p className="mt-1 text-headline font-semibold"><Link className="underline-offset-4 hover:underline" href={`/@${a.username ?? a.user_id}`}>{a.name || "Member"}</Link></p>
              <p className="text-subhead">{a.approved ? "Listed partner" : a.submitted_at ? "Submitted" : a.missing ? `Draft · ${a.missing} ${a.missing === 1 ? "item" : "items"} missing` : "Draft · ready to submit"}</p>
              <p className="mt-1 text-subhead text-muted">
                Fee {a.fee_waived ? "waived" : a.fee_paid ? `${usd(a.fee_amount ?? 0)} paid${a.fee_live ? "" : " (test)"}` : a.fee_refunded_at ? "refunded" : "unpaid"} · Payouts {a.payouts ? "ready" : a.payouts === false ? "in setup" : "not connected"} · ID {a.identity === "verified" ? (a.identity_live ? "verified" : "verified (test)") : a.identity}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!a.approved && <Button variant="tinted" disabled={busyId === a.user_id} onClick={() => void appAction(a, "waive")}>{a.missing ? "Waive fee" : "Waive fee and list"}</Button>}
                {a.approved && <Button variant="tinted" disabled={busyId === a.user_id} onClick={() => void appAction(a, "unlist")}>Remove from Partners</Button>}
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === "payments" && (
        <div className="flex flex-col gap-3 px-4 pt-4">
          {payments === null ? !failed && <Skeleton className="h-[160px] rounded-card" /> : !payments.length && <p className="text-subhead text-muted">No booking payments yet.</p>}
          {payments?.map((b) => (
            <article key={b.id} className="card p-4">
              <p className="text-footnote text-muted">Session {new Date(b.starts_at).toLocaleString()}</p>
              <p className="mt-1 text-headline font-semibold tabular-nums">{usd(b.amount_cents)} <span className="font-normal text-muted">· {b.status}</span></p>
              <p className="text-subhead">{b.client ?? "Client"} → {b.partner ?? "Partner"}</p>
              <p className="mt-1 text-subhead text-muted">{b.paid_at ? `Paid ${new Date(b.paid_at).toLocaleDateString()}` : "Not paid"} · card fee {usd(Math.round(b.amount_cents * 0.029) + 30)} (passed on to the partner){b.payment_intent ? ` · ${b.payment_intent}` : ""}</p>
              {b.charge_error && <p className="mt-1 text-subhead text-danger">{b.charge_error}</p>}
            </article>
          ))}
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
              {r.booking && <p className="mt-1 text-subhead text-muted">Booking: {r.booking.activity}, {new Date(r.booking.starts_at).toLocaleString()} · {usd(r.booking.amount_cents)} · {r.booking.status}</p>}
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
      <SuspendSheet target={suspending} onClose={() => setSuspending(null)} onDone={() => { setAccountsKey((k) => k + 1); void load(); }} />
    </>
  );
}

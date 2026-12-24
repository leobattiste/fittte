"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabase, errText } from "@/lib/supabase";
import { useApp } from "@/lib/store";
import { profileHref } from "@/lib/links";
import { Button, Group, LoadError, Row, Sheet, Skeleton, Switch } from "@/components/ui";

export interface Target { id: string; name: string }
interface Member { id: string; name: string; username: string | null; email: string; partner: boolean; admin: boolean; joined: string; suspended_at: string | null; reason: string | null }

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Suspended accounts, and a search for one person by exact username or email. */
export function AccountsPanel({ onSuspend }: { onSuspend: (t: Target) => void }) {
  const { showToast, mode, me } = useApp();
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [list, setList] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (q: string) => {
    setFailed(false); setAsked(q);
    if (mode !== "live") return setList([]);
    const { data, error } = await getSupabase()!.rpc("admin_members", { p_search: q || null });
    if (error) return setFailed(true);
    setList((data ?? []) as Member[]);
  }, [mode]);
  useEffect(() => { void load(""); }, [load]);

  const restore = async (m: Member) => {
    if (!window.confirm(`Restore ${m.name}? They can sign in again, and their profile and posts come back.`)) return;
    setBusy(true);
    const { error } = await getSupabase()!.rpc("admin_restore_member", { p_user: m.id });
    setBusy(false);
    if (error) return showToast(errText(error));
    showToast(`${m.name} restored`);
    void load(asked);
  };
  const search = (e: FormEvent) => { e.preventDefault(); void load(query.trim()); };

  return (
    <div className="px-4 pt-4">
      <form onSubmit={search} className="flex gap-2">
        <input value={query} onChange={(e) => { setQuery(e.target.value); if (!e.target.value) void load(""); }} type="search" enterKeyHint="search" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Exact username or email" placeholder="Exact username or email" className="field flex-1" />
        <Button type="submit" variant="tinted">Find</Button>
      </form>
      <h2 className="mt-7 px-4 pb-2 text-subhead text-muted">{asked ? "Result" : "Suspended accounts"}</h2>
      {failed ? <LoadError text="This couldn't load. Check your connection and try again." onRetry={() => void load(asked)} />
        : list === null ? <Skeleton className="h-[110px]" />
        : !list.length ? <p className="panel p-4 text-body text-muted">{asked ? "Nobody has that exact username or email." : "No one is suspended."}</p>
        : <ul className="group-list">{list.map((m) => (
          <li key={m.id} className="p-4">
            <p className="text-headline"><a href={profileHref({ username: m.username ?? "", id: m.id })}>{m.name}</a></p>
            <p className="break-words text-subhead text-muted">{m.username ? `@${m.username} · ` : ""}{m.email}</p>
            <p className="text-subhead text-muted">{m.admin ? "Admin" : m.partner ? "Partner" : "Client"} · joined {day(m.joined)}</p>
            {m.suspended_at && <p className="mt-1 text-subhead"><span className="text-danger">Suspended {day(m.suspended_at)}</span>{m.reason ? `: ${m.reason}` : ""}</p>}
            {m.suspended_at ? <Button small variant="tinted" className="mt-3" disabled={busy} onClick={() => void restore(m)}>Restore</Button>
              : !m.admin && m.id !== me.id && <Button small variant="tinted" className="mt-3 !text-danger" onClick={() => onSuspend(m)}>Suspend</Button>}
          </li>))}</ul>}
    </div>
  );
}

/** Says what suspending does before it happens. */
export function SuspendSheet({ target, onClose, onDone }: { target: Target | null; onClose: () => void; onDone: () => void }) {
  const { showToast, mode } = useApp();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(""); }, [target?.id]);
  const suspend = async () => {
    if (!target || mode !== "live") return;
    setBusy(true);
    const { data, error } = await getSupabase()!.rpc("admin_suspend_member", { p_user: target.id, p_reason: reason });
    setBusy(false);
    if (error) return showToast(errText(error));
    const paid = (data as { paid_ahead?: number } | null)?.paid_ahead ?? 0;
    showToast(paid ? `Suspended. ${paid} paid ${paid === 1 ? "session needs" : "sessions need"} a refund: see Payments.` : `${target.name} is suspended`);
    onClose(); onDone();
  };
  return (
    <Sheet open={target !== null} onClose={onClose} title={target ? `Suspend ${target.name}` : ""} detent="auto">
      <div className="space-y-4 px-4">
        <p className="text-body">They&apos;re signed out and can&apos;t sign back in. Their profile, posts and comments are hidden, and bookings that aren&apos;t paid yet are cancelled. You can restore them any time.</p>
        <p className="text-body">Sessions that are already paid aren&apos;t refunded automatically. We tell the other person to refund or cancel them.</p>
        <label className="block"><span className="mb-2 block px-4 text-subhead text-muted">Reason, only admins see it</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} className="field-area" /></label>
        <Button variant="danger" className="w-full" disabled={busy} onClick={() => void suspend()}>{busy ? "Suspending…" : "Suspend account"}</Button>
      </div>
    </Sheet>
  );
}

/** Switches the homepage from the launch list to finding a partner. */
export function LaunchPanel() {
  const { showToast, mode } = useApp();
  const [launched, setLaunched] = useState<boolean | null>(null);
  const [url, setUrl] = useState("");
  const [saved, setSaved] = useState("");
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    if (mode !== "live") return setLaunched(false);
    const { data, error } = await getSupabase()!.from("app_settings").select("launched, app_store_url").single();
    if (error) return setFailed(true);
    setLaunched(Boolean(data.launched)); setUrl(data.app_store_url ?? ""); setSaved(data.app_store_url ?? "");
  }, [mode]);
  useEffect(() => { void load(); }, [load]);
  const save = async (on: boolean, link: string) => {
    if (mode !== "live") return;
    const { error } = await getSupabase()!.rpc("admin_set_launch", { p_launched: on, p_app_store: link });
    if (error) return showToast(errText(error));
    setLaunched(on); setSaved(link.trim());
    showToast("Saved. The homepage updates within a minute.");
  };
  if (failed) return <LoadError text="This couldn't load. Check your connection and try again." onRetry={() => void load()} />;
  if (launched === null) return <Skeleton className="mx-4 mt-7 h-[110px]" />;
  return (
    <>
      <Group footer="Off: the homepage collects emails for the launch list. On: it sends people to Partners.">
        <Row label="fittte is open" sub="Homepage button says Find a partner" right={<Switch label="fittte is open" checked={launched} onChange={(on) => { if (window.confirm(on ? "Open fittte to everyone? The homepage stops collecting launch emails." : "Go back to the launch list on the homepage?")) void save(on, saved); }} />} />
      </Group>
      <form className="px-4 pt-7" onSubmit={(e) => { e.preventDefault(); void save(launched, url); }}>
        <label htmlFor="store-url" className="mb-2 block px-4 text-subhead text-muted">App Store address</label>
        <input id="store-url" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://apps.apple.com/…" className="field" />
        <p className="px-4 pt-2 text-footnote text-muted">Shown on the homepage once fittte is open.</p>
        <Button type="submit" className="mt-3" disabled={url.trim() === saved}>Save</Button>
      </form>
    </>
  );
}

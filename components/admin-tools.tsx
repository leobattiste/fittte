"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabase, errText } from "@/lib/supabase";
import { useApp } from "@/lib/store";
import { profileHref } from "@/lib/links";
import { Button, LoadError, Sheet, Skeleton } from "@/components/ui";

export interface Target { id: string; name: string }
interface Member { id: string; name: string; username: string | null; email: string; partner: boolean; admin: boolean; joined: string; suspended_at: string | null; reason: string | null }

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Suspended accounts, and a search for one person by exact username or email. */
export function AccountsPanel({ onSuspend }: { onSuspend: (t: Target) => void }) {
  const { showToast, me } = useApp();
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [list, setList] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (q: string) => {
    setFailed(false); setAsked(q);
    const { data, error } = await getSupabase()!.rpc("admin_members", { p_search: q || null });
    if (error) return setFailed(true);
    setList((data ?? []) as Member[]);
  }, []);
  useEffect(() => { void load(""); }, [load]);

  const restore = async (m: Member) => {
    if (!window.confirm(`Restore ${m.name}? They can sign in again, and their page comes back.`)) return;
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
            <p className="text-subhead text-muted">{m.admin ? "Admin" : m.partner ? "fittte partner" : "Member"} · joined {day(m.joined)}</p>
            {m.suspended_at && <p className="mt-1 text-subhead"><span className="text-danger">Suspended {day(m.suspended_at)}</span>{m.reason ? `: ${m.reason}` : ""}</p>}
            {m.suspended_at ? <Button small variant="tinted" className="mt-3" disabled={busy} onClick={() => void restore(m)}>Restore</Button>
              : !m.admin && m.id !== me.id && <Button small variant="tinted" className="mt-3 !text-danger" onClick={() => onSuspend(m)}>Suspend</Button>}
          </li>))}</ul>}
    </div>
  );
}

/** Says what suspending does before it happens. */
export function SuspendSheet({ target, onClose, onDone }: { target: Target | null; onClose: () => void; onDone: () => void }) {
  const { showToast } = useApp();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(""); }, [target?.id]);
  const suspend = async () => {
    if (!target) return;
    setBusy(true);
    const { error } = await getSupabase()!.rpc("admin_suspend_member", { p_user: target.id, p_reason: reason });
    setBusy(false);
    if (error) return showToast(errText(error));
    showToast(`${target.name} is suspended`);
    onClose(); onDone();
  };
  return (
    <Sheet open={target !== null} onClose={onClose} title={target ? `Suspend ${target.name}` : ""} detent="auto">
      <div className="space-y-4 px-4">
        <p className="text-body">They&apos;re signed out and can&apos;t sign back in. Their page is hidden. Appointments ahead are cancelled, the other person is told, and paid deposits are sent back. You can restore the account any time.</p>
        <label className="block"><span className="mb-2 block px-4 text-subhead text-muted">Reason, only admins see it</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} className="field-area" /></label>
        <Button variant="danger" className="w-full" disabled={busy} onClick={() => void suspend()}>{busy ? "Suspending…" : "Suspend account"}</Button>
      </div>
    </Sheet>
  );
}

/** The App Store address. The homepage shows its button once there is one. */
export function SettingsPanel() {
  const { showToast } = useApp();
  const [url, setUrl] = useState(""), [saved, setSaved] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await getSupabase()!.from("app_settings").select("app_store_url").single();
    if (error) return setFailed(true);
    setUrl(data.app_store_url ?? ""); setSaved(data.app_store_url ?? "");
  }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async () => {
    const { error } = await getSupabase()!.rpc("admin_set_launch", { p_launched: true, p_app_store: url });
    if (error) return showToast(errText(error));
    setSaved(url.trim()); showToast("Saved. The homepage updates within a minute.");
  };
  if (failed) return <LoadError text="This couldn't load. Check your connection and try again." onRetry={() => void load()} />;
  if (saved === null) return <Skeleton className="mx-4 mt-7 h-[110px]" />;
  return (
    <form className="px-4 pt-7" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label htmlFor="store-url" className="mb-2 block px-4 text-subhead text-muted">App Store address</label>
      <input id="store-url" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://apps.apple.com/…" className="field" />
      <p className="px-4 pt-2 text-footnote text-muted">Adds a “Get the iPhone app” button to the homepage.</p>
      <Button type="submit" className="mt-3" disabled={url.trim() === saved}>Save</Button>
    </form>
  );
}

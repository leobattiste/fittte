"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getSupabase, errText } from "@/lib/supabase";
import { ownDomain, post } from "@/lib/pay";
import { useApp } from "@/lib/store";
import { profileHref } from "@/lib/links";
import { Button, LoadError, Sheet, Skeleton } from "@/components/ui";

export interface Target { id: string; name: string }
interface Member { id: string; name: string; username: string | null; email: string; admin: boolean; joined: string; suspended_at: string | null; reason: string | null }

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
            <p className="text-subhead text-muted">{m.admin ? "Admin" : "Member"} · joined {day(m.joined)}</p>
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
  return (<>
    <form className="px-4 pt-7" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label htmlFor="store-url" className="mb-2 block px-4 text-subhead text-muted">App Store address</label>
      <input id="store-url" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://apps.apple.com/…" className="field" />
      <p className="px-4 pt-2 text-footnote text-muted">Adds a “Get the iPhone app” button to the homepage.</p>
      <Button type="submit" className="mt-3" disabled={url.trim() === saved}>Save</Button>
    </form>
    <WalletSetup />
    <AddressSetup />
  </>);
}

/** Whether barbers can connect their own web address yet, and the one thing that turns it on. */
function AddressSetup() {
  const [d, setD] = useState<{ on: boolean; works?: boolean } | null>(null);
  useEffect(() => { void ownDomain("test").then(setD).catch(() => {}); }, []);
  if (!d) return null;
  const on = d.on && d.works;
  return (
    <section className="px-4 pb-6 pt-6">
      <h2 className="px-4 text-headline">Barbers’ own web addresses</h2>
      <p className="px-4 pt-1 text-subhead text-muted">{on ? "On. Barbers connect theirs in Your website." : d.on ? "Vercel doesn’t accept the token. Make a new one for your team and replace FRECH_DOMAIN with it." : "Off, and hidden from barbers. Three steps turn it on."}</p>
      {!on && <ol className="list-decimal space-y-2 px-9 pt-3 text-body"><li>In Vercel, open Account Settings, Tokens, and make a token for your team.</li><li>In this project’s Settings, Environment Variables, add it for Production as <span className="break-all">FRECH_DOMAIN</span>. Mark it Sensitive.</li><li>Redeploy. When the token has an end date, put a new one in before it.</li></ol>}
    </section>
  );
}

type WalletState = { state: "none" | "asked" | "ready"; passType?: string; expires?: string; expired?: boolean; asked?: boolean };
/** Turns on "Add to Apple Wallet": download our request file, give it to Apple, add the certificate Apple answers with. */
function WalletSetup() {
  const { showToast } = useApp(), [w, setW] = useState<WalletState | null>(null), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const { data } = await getSupabase()!.auth.getSession(), r = await fetch("/api/admin/wallet", { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } }).catch(() => null);
    if (r?.ok) setW((await r.json()) as WalletState);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } };
  const ask = () => run(async () => {
    const r = await post<{ file: string }>("/api/admin/wallet", { action: "request" }), a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([r.file], { type: "application/octet-stream" })); a.download = "haircutte.certSigningRequest"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); await load();
  });
  const add = (f: File) => run(async () => { const bytes = new Uint8Array(await f.arrayBuffer()); if (bytes.length > 14000) throw new Error("That file isn't a certificate. Choose pass.cer, the file Apple gave you."); setW(await post<WalletState>("/api/admin/wallet", { action: "certificate", file: btoa(String.fromCharCode(...bytes)) })); showToast("Wallet is on"); });
  if (!w) return null;
  return (
    <section className="px-4 pb-6 pt-10">
      <h2 className="px-4 text-headline">Apple Wallet</h2>
      <p className="px-4 pt-1 text-subhead text-muted">{w.state === "ready" ? `On. Renew it before ${new Date(w.expires!).toLocaleDateString()} with the same steps.` : w.expired ? "The certificate has expired. Do the steps again." : "Off. Three steps turn on Add to Apple Wallet for clients."}</p>
      <ol className="list-decimal space-y-2 px-9 pt-3 text-body"><li>Download the request file below.</li><li>In <a className="underline underline-offset-4" href="https://developer.apple.com/account/resources/identifiers/list/passTypeId" target="_blank" rel="noopener noreferrer">Apple’s developer site</a>, make a Pass Type ID named pass.com.haircutte.appointment, choose Create Certificate and upload the file.</li><li>Download pass.cer from Apple and add it here.</li></ol>
      <div className="flex flex-wrap gap-2 pt-4"><Button small variant="tinted" disabled={busy} onClick={() => { if (!w.asked && w.state !== "asked" || window.confirm("Make a new request file? The last one stops working.")) void ask(); }}>Download request file</Button><Button small disabled={busy || (w.state !== "asked" && !w.asked)} onClick={() => file.current?.click()}>Add certificate</Button></div>
      <input ref={file} type="file" accept=".cer,.pem,.crt,application/x-x509-ca-cert,application/pkix-cert" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
    </section>
  );
}

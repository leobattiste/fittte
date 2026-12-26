"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Camera } from "@/components/icons";
import { t } from "@/lib/i18n";
import { RESERVED_USERNAMES } from "@/lib/profile-fields";
import { useApp } from "@/lib/store";
import { Avatar, Button } from "./ui";

/** Name, photo and username. Barbers edit the rest of their page in Dashboard, Setup. With `setup`, the first page after signing up. */
export function ProfileForm({ setup = false, next = "/barbers", onSaved }: { setup?: boolean; next?: string; onSaved?: () => void }) {
  const { me, updateProfile, uploadPhoto, showToast } = useApp();
  const router = useRouter(), file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(setup && me.email.startsWith(`${me.name}@`) ? "" : me.name), [username, setUsername] = useState(me.username ?? ""), [avatar, setAvatar] = useState(me.avatarUrl), [busy, setBusy] = useState(false);
  const reserved = RESERVED_USERNAMES.has(username), ok = !username || (/^[a-z0-9_]{3,20}$/.test(username) && !reserved);
  const save = async () => {
    if (!name.trim()) return showToast(t("Add your name"));
    if (!ok) return showToast(t(reserved ? "That username isn't available" : "Usernames are 3 to 20 letters, numbers or _"));
    setBusy(true);
    const done = await updateProfile({ name: name.trim(), username: username || null, avatarUrl: avatar });
    setBusy(false);
    if (!done) return;
    if (setup) router.replace(next); else { showToast(t("Saved")); onSaved?.(); }
  };
  return (
    <div className="space-y-4 px-4 pt-2">
      {setup && <p className="text-body text-muted">{t("Your barber sees this when you book.")}</p>}
      <div className="flex items-center gap-4"><Avatar person={{ id: me.id || "me", name: name || "?", avatarUrl: avatar }} size={88} />
        <div><Button small variant="tinted" disabled={busy} onClick={() => file.current?.click()}><Camera className="h-5 w-5" />{avatar ? t("Change photo") : t("Add photo")}</Button>{avatar && <button type="button" onClick={() => setAvatar(null)} className="ml-2 min-h-[44px] text-subhead text-muted">{t("Remove")}</button>}</div>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setBusy(true); const url = await uploadPhoto(f); if (url) setAvatar(url); setBusy(false); } }} /></div>
      <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Name")}</span><input value={name} autoComplete="name" onChange={(e) => setName(e.target.value.slice(0, 60))} className="field" /></label>
      <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Username, optional")}</span><span className="field-box flex h-[50px] items-center rounded-full glass-ctl px-4 text-body">@<input value={username} autoCapitalize="none" autoCorrect="off" onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))} className="min-w-0 flex-1 bg-transparent outline-none" /></span>{!ok && <span className="block px-4 pt-1.5 text-footnote text-danger">{t(reserved ? "That username isn't available" : "Usernames are 3 to 20 letters, numbers or _")}</span>}</label>
      <Button className="w-full" onClick={() => void save()} disabled={busy}>{busy ? t("Saving…") : setup ? t("Continue") : t("Save")}</Button>
    </div>
  );
}

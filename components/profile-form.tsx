"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ChevronDown } from "@/components/hi";
import { ACTIVITY_CATEGORIES, LANGUAGES } from "@/lib/companions-catalog";
import clsx from "clsx";
import type { ProfileDetails } from "@/lib/types";
import { RESERVED_USERNAMES } from "@/lib/profile-fields";
import { Field } from "@/components/fields";
import { useApp, cleanLinks } from "@/lib/store";
import { Group, Avatar, Button } from "@/components/ui";

/**
 * Profile form, used in the Edit profile sheet and, with `setup`, on the first-run page after sign-up.
 * Everything except name, photo and bio follows the Private profile setting in Privacy.
 */
export function ProfileForm({ setup = false, next = "/partners", onSaved }: { setup?: boolean; next?: string; onSaved?: () => void }) {
  const { me, updateProfile, uploadPhoto, showToast } = useApp();
  const router = useRouter();
  const [name, setName] = useState(me.name);
  const [username, setUsername] = useState(me.username ?? "");
  const [bio, setBio] = useState(me.bio);
  const [avatar, setAvatar] = useState(me.avatarUrl);
  const pick = (): ProfileDetails => ({ city: me.city, state: me.state, career: me.career, interests: me.interests, languages: me.languages, links: me.links });
  const [det, setDet] = useState<ProfileDetails>(pick);
  const upd = (p: Partial<ProfileDetails>) => setDet((d) => ({ ...d, ...p }));
  const detKey = JSON.stringify(pick());
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setName(me.name); setUsername(me.username ?? ""); setBio(me.bio); setAvatar(me.avatarUrl); setDet(pick()); }, [me.name, me.username, me.bio, me.avatarUrl, detKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const reserved = RESERVED_USERNAMES.has(username);
  const userOk = !username || (/^[a-z0-9_]{3,20}$/.test(username) && !reserved);
  const dirty = name !== me.name || username !== (me.username ?? "") || bio !== me.bio || avatar !== me.avatarUrl || JSON.stringify(det) !== detKey;

  const save = async () => {
    if (!userOk) { showToast(reserved ? "That username isn't available" : "Usernames are 3 to 20 lowercase letters, numbers or _"); return; }
    if (!name.trim()) { showToast("Add your name"); return; }
    if (setup && !username) { showToast("Choose a username"); return; }
    const kept = cleanLinks(det.links);
    const bad = (["instagram", "strava", "website"] as const).find((k) => det.links[k]?.trim() && !kept[k]);
    if (bad) { showToast(`Check your ${bad === "instagram" ? "Instagram" : bad === "strava" ? "Strava" : "website"} link`); return; }
    setBusy(true);
    const ok = await updateProfile({ name: name.trim(), username: username || null, bio, avatarUrl: avatar, ...det });
    setBusy(false);
    if (!ok) return;
    if (setup) { showToast("You're all set"); router.replace(next); } else { showToast("Profile saved"); onSaved?.(); }
  };

  return (
    <>
      {setup && <p className="px-4 pb-3 text-subhead text-charcoal-60">Add your name and a username so people know who they&apos;re booking or talking with. You can change these anytime.</p>}
      <div className="flex flex-col items-center pt-2">
        <button type="button" disabled={busy} onClick={() => file.current?.click()} className="relative disabled:opacity-60" aria-label="Change profile photo">
          <Avatar person={{ id: me.id || "me", name: name || "?", avatarUrl: avatar }} size={96} />
          <span className="absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full border border-line bg-cream"><Camera className="h-5 w-5" /></span>
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setBusy(true); const url = await uploadPhoto(f); if (url) setAvatar(url); setBusy(false); } }} />
        {avatar && <button onClick={() => setAvatar(null)} className="mt-2 text-subhead text-charcoal-60 underline underline-offset-4">Remove photo</button>}
      </div>

      <Group header="Profile">
        <Field label="Name" value={name} onChange={(v) => setName(v.slice(0, 60))} />
        <Field label="Username" value={username} onChange={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))} prefix="@" />
        {!userOk && <p className="px-4 text-footnote text-[#D92D20]">{reserved ? "That username isn't available" : "At least 3 characters: letters, numbers or _"}</p>}
        <label className="block rounded-[20px] border border-line p-4">
          <span className="text-headline">Bio</span>
          <textarea value={bio} onChange={(e) => setBio(e.target.value.slice(0, 600))} rows={4} placeholder="A little about you"
            className="mt-1 w-full resize-none bg-transparent text-body text-charcoal-60 outline-none focus:text-charcoal" />
          <span className="block text-right text-caption text-charcoal-60">{bio.length}/600</span>
        </label>
      </Group>

      {setup ? (
        <div className="px-4 pt-6">
          <Button className="w-full" onClick={save} disabled={busy}>{busy ? "Saving…" : "Continue"}</Button>
          <button type="button" onClick={() => router.replace(next)} className="mt-2 h-[46px] w-full text-body text-charcoal-60">Skip for now</button>
        </div>
      ) : (<>
      <Group header="About you">
        <Field label="City" value={det.city ?? ""} onChange={(v) => upd({ city: v.slice(0, 60) })} placeholder="Orlando" />
        <Field label="State" value={det.state ?? ""} onChange={(v) => upd({ state: v.slice(0, 40) })} placeholder="Florida" />
        <label className="block rounded-[20px] border border-line p-4">
          <span className="text-headline">Fitness goals</span>
          <textarea value={det.career ?? ""} onChange={(e) => upd({ career: e.target.value.slice(0, 200) })} rows={2} placeholder="Training for a half marathon, getting back into lifting…"
            className="mt-1 w-full resize-none bg-transparent text-body text-charcoal-60 outline-none focus:text-charcoal" />
        </label>
        <ChipPicker label="Favorite activities" selected={det.interests} onChange={(interests) => upd({ interests })} max={25}
          groups={ACTIVITY_CATEGORIES.map((c) => ({ name: c.name, items: c.activities }))} />
        <ChipPicker label="Languages" selected={det.languages} onChange={(languages) => upd({ languages })} max={10}
          groups={[{ name: "", items: LANGUAGES }]} />
      </Group>

      <Group header="Links" footer="About you and Links show on your public profile. Leave anything blank to hide it, or make your profile private in Privacy.">
        <Field label="Instagram" value={det.links.instagram ?? ""} onChange={(v) => upd({ links: { ...det.links, instagram: v.slice(0, 200) } })} placeholder="instagram.com/you" />
        <Field label="Strava" value={det.links.strava ?? ""} onChange={(v) => upd({ links: { ...det.links, strava: v.slice(0, 200) } })} placeholder="strava.com/athletes/you" />
        <Field label="Website" value={det.links.website ?? ""} onChange={(v) => upd({ links: { ...det.links, website: v.slice(0, 200) } })} placeholder="yoursite.com" />
      </Group>

      <div className="sticky bottom-0 z-10 mt-6 bg-white px-4 pb-[calc(16px+var(--safe-bottom))] pt-3">
        <Button className="w-full" disabled={!dirty || busy} onClick={save}>{busy ? "Saving…" : "Save"}</Button>
      </div>
      </>)}
    </>
  );
}

/** Multi-select from a fixed list: picked items show as chips; tap to open the list (grouped by category when there are groups). */
function ChipPicker({ label, selected, onChange, groups, max }: { label: string; selected: string[]; onChange: (v: string[]) => void; groups: { name: string; items: string[] }[]; max: number }) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState("");
  const toggle = (x: string) => onChange(selected.includes(x) ? selected.filter((y) => y !== x) : selected.length >= max ? selected : [...selected, x]);
  const chip = (on: boolean) => clsx("pressable inline-flex h-9 items-center rounded-full border px-3 text-subhead", on ? "border-forest bg-forest text-cream" : "border-line");
  return (
    <div className="rounded-[20px] border border-line p-4">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between text-left">
        <span className="text-headline">{label}</span>
        <span className="flex items-center gap-1 text-subhead text-charcoal-60">{selected.length ? `${selected.length} picked` : "Choose"}<ChevronDown className={clsx("h-5 w-5 transition-transform", open && "rotate-180")} /></span>
      </button>
      {!open && selected.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{selected.map((x) => <button key={x} type="button" onClick={() => toggle(x)} aria-label={`Remove ${x}`} className={chip(true)}>{x} ×</button>)}</div>}
      {open && (groups.length === 1 ? (
        <div className="mt-3 flex flex-wrap gap-2">{groups[0].items.map((x) => <button key={x} type="button" aria-pressed={selected.includes(x)} onClick={() => toggle(x)} className={chip(selected.includes(x))}>{x}</button>)}</div>
      ) : (
        <ul className="mt-2 divide-y divide-line">{groups.map((g) => {
          const n = g.items.filter((x) => selected.includes(x)).length;
          return (
            <li key={g.name}>
              <button type="button" onClick={() => setSection(section === g.name ? "" : g.name)} aria-expanded={section === g.name} className="flex min-h-[46px] w-full items-center justify-between text-left">
                <span className={clsx("text-body", n > 0 && "font-semibold")}>{g.name}</span><span className="text-subhead text-charcoal-60">{n || ""}</span>
              </button>
              {section === g.name && <div className="flex flex-wrap gap-2 pb-3">{g.items.map((x) => <button key={x} type="button" aria-pressed={selected.includes(x)} onClick={() => toggle(x)} className={chip(selected.includes(x))}>{x}</button>)}</div>}
            </li>
          );
        })}</ul>
      ))}
      {selected.length >= max && <p className="mt-2 text-subhead text-charcoal-60">You can pick up to {max}.</p>}
    </div>
  );
}

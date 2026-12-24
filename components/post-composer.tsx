"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { Button, Sheet } from "./ui";
import { ImageAdd, X } from "./hi";
import { createPost, POST_CAPTION_MAX, POST_PHOTOS_MAX } from "@/lib/posts";

/** New post: up to 10 photos and a caption. Only approved partners see the button that opens this. */
export function PostComposer({ open, onClose, onPosted }: { open: boolean; onClose: () => void; onPosted?: (id: string) => void }) {
  const { me, uploadPhoto, showToast } = useApp();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);

  const add = async (files: FileList | null) => {
    const list = Array.from(files ?? []).slice(0, POST_PHOTOS_MAX - photos.length);
    if (!list.length) return;
    setUploading((n) => n + list.length);
    for (const f of list) {
      const url = await uploadPhoto(f);
      if (url) setPhotos((l) => (l.length < POST_PHOTOS_MAX ? [...l, url] : l));
      setUploading((n) => n - 1);
    }
  };
  const close = () => { if (!busy) { setPhotos([]); setCaption(""); onClose(); } };
  const post = async () => {
    setBusy(true);
    try {
      const id = await createPost({ id: me.id, name: me.name, username: me.username, avatarUrl: me.avatarUrl }, photos, caption);
      showToast("Posted"); setPhotos([]); setCaption(""); onClose();
      if (onPosted) onPosted(id); else router.push(`/p/${id}`);
    } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Sheet open={open} onClose={close} title="New post" detent="large">
      <div className="px-4 pb-[calc(20px+var(--safe-bottom))] pt-1">
        <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {photos.map((src, i) => (
            <div key={src} className="relative aspect-[4/5] w-[140px] shrink-0 overflow-hidden rounded-photo bg-fill">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((l) => l.filter((x) => x !== src))}
                className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full glass-clear"><X className="h-4 w-4" /></button>
            </div>
          ))}
          {Array.from({ length: uploading }).map((_, i) => <div key={`u${i}`} className="aspect-[4/5] w-[140px] shrink-0 animate-pulse rounded-photo bg-fill" />)}
          {photos.length + uploading < POST_PHOTOS_MAX && (
            <button type="button" onClick={() => file.current?.click()} className="pressable grid aspect-[4/5] w-[140px] shrink-0 place-items-center rounded-photo bg-chip text-muted">
              <span className="flex flex-col items-center gap-1.5 text-subhead"><ImageAdd className="h-7 w-7" />{photos.length ? "Add more" : "Add photos"}</span>
            </button>
          )}
        </div>
        <p className="mt-2 text-footnote text-muted">Up to {POST_PHOTOS_MAX} photos. Swipe to see them all once posted.</p>
        <label className="mt-4 block">
          <span className="mb-2 block px-4 text-subhead text-muted">Caption</span>
          <textarea value={caption} onChange={(e) => setCaption(e.target.value.slice(0, POST_CAPTION_MAX))} rows={4} placeholder="What did you work on?"
            className="field-area" />
        </label>
        <p className="mt-1 text-right text-footnote text-muted">{caption.length}/{POST_CAPTION_MAX}</p>
        <p className="mt-2 text-footnote text-muted">Only post photos you took or have permission to share. Keep it platonic and fitness-related.</p>
        <Button className="mt-4 w-full" onClick={post} disabled={busy || uploading > 0 || photos.length === 0}>{busy ? "Posting…" : uploading ? "Uploading…" : "Share"}</Button>
      </div>
    </Sheet>
  );
}

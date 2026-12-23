"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useApp } from "@/lib/store";
import { Avatar } from "./ui";
import { ReportSheet } from "./report-sheet";
import { Bookmark, ChevronLeft, ChevronRight, Comment, HeartLike, MoreHorizontal, Send } from "./hi";
import { profileHref } from "@/lib/links";
import { ago, deletePost, setLiked, setSaved, type Post } from "@/lib/posts";

const LIKED = "#E5484D";

/** One post: author row, swipeable photos, actions (like, comment, share, bookmark), likes, caption, comment count. */
export function PostCard({ post, onDeleted, linkComments = true }: { post: Post; onDeleted?: () => void; linkComments?: boolean }) {
  const { me, signedIn, requireAccount, showToast } = useApp();
  const [p, setP] = useState(post);
  const [index, setIndex] = useState(0);
  const [burst, setBurst] = useState(false);
  const [more, setMore] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [full, setFull] = useState(p.caption.length <= 140);
  const strip = useRef<HTMLDivElement>(null);
  const lastTap = useRef(0);
  const mine = signedIn && me.id === p.author.id;
  const href = `/p/${p.id}`;

  const like = async (on = !p.liked) => {
    if (!requireAccount()) return;
    if (on === p.liked) return;
    setP((x) => ({ ...x, liked: on, likes: Math.max(0, x.likes + (on ? 1 : -1)) }));
    try { await setLiked(p.id, me.id, on); } catch (e) { setP((x) => ({ ...x, liked: !on, likes: Math.max(0, x.likes + (on ? -1 : 1)) })); showToast((e as Error).message); }
  };
  const save = async () => {
    if (!requireAccount()) return;
    const on = !p.saved;
    setP((x) => ({ ...x, saved: on }));
    try { await setSaved(p.id, me.id, on); showToast(on ? "Saved" : "Removed from saved"); } catch (e) { setP((x) => ({ ...x, saved: !on })); showToast((e as Error).message); }
  };
  const share = async () => {
    const url = `${location.origin}${href}`;
    try {
      if (navigator.share) await navigator.share({ title: `${p.author.name} on fittte`, url });
      else { await navigator.clipboard.writeText(url); showToast("Link copied"); }
    } catch { /* share sheet closed */ }
  };
  const remove = async () => {
    setMore(false);
    if (!confirm("Delete this post? This can't be undone.")) return;
    try { await deletePost(p.id); showToast("Post deleted"); onDeleted?.(); } catch (e) { showToast((e as Error).message); }
  };
  // Double-tap a photo to like, like Instagram.
  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) { like(true); setBurst(true); setTimeout(() => setBurst(false), 700); }
    lastTap.current = now;
  };
  const go = (i: number) => { const el = strip.current; if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" }); };
  const onScroll = () => { const el = strip.current; if (el) setIndex(Math.round(el.scrollLeft / el.clientWidth)); };

  return (
    <article className="mx-4 mb-4 min-w-0 rounded-[20px] border border-line p-3">
      <header className="flex items-center gap-3 pb-3">
        <Link href={profileHref(p.author)} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar person={p.author} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-subhead font-semibold">{p.author.name}</span>
            <span className="block truncate text-[12px] leading-4 text-charcoal-60">{p.author.username ? `@${p.author.username} · ` : ""}{ago(p.createdAt)}</span>
          </span>
        </Link>
        {signedIn && (
          <div className="relative -my-2 -mr-2">
            <button type="button" aria-label="Post options" aria-expanded={more} onClick={() => setMore((v) => !v)} className="grid h-[46px] w-[46px] place-items-center rounded-full"><MoreHorizontal className="h-5 w-5" /></button>
            {more && <div className="absolute right-0 top-12 z-10 w-44 overflow-hidden rounded-[20px] border border-line bg-cream">
              {mine ? <button type="button" onClick={remove} className="h-[46px] w-full px-4 text-left text-body text-[#D92D20]">Delete post</button>
                : <button type="button" onClick={() => { setMore(false); setReporting(true); }} className="h-[46px] w-full px-4 text-left text-body">Report post</button>}
              {!mine && me.isAdmin && <button type="button" onClick={remove} className="h-[46px] w-full border-t border-line px-4 text-left text-body text-[#D92D20]">Delete post</button>}
            </div>}
          </div>
        )}
      </header>

      <div className="relative overflow-hidden rounded-[14px]">
        <div ref={strip} onScroll={onScroll} onClick={tap} className="no-scrollbar flex aspect-[4/5] snap-x snap-mandatory overflow-x-auto bg-cream-200">
          {p.photos.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src + i} src={src} alt={p.caption ? `${p.author.name}: ${p.caption.slice(0, 80)}` : `Photo ${i + 1} by ${p.author.name}`}
              className="h-full w-full shrink-0 snap-center object-cover" loading={i === 0 ? "eager" : "lazy"} draggable={false} />
          ))}
        </div>
        {p.photos.length > 1 && (
          <>
            {index > 0 && <button type="button" aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); go(index - 1); }}
              className="absolute left-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white"><ChevronLeft className="h-4 w-4" /></button>}
            {index < p.photos.length - 1 && <button type="button" aria-label="Next photo" onClick={(e) => { e.stopPropagation(); go(index + 1); }}
              className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white"><ChevronRight className="h-4 w-4" /></button>}
            {/* Pill indicator: the current photo stretches into a bar. */}
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center" aria-hidden>
              <div className="flex items-center gap-1 rounded-full bg-black/35 px-2 py-1.5">
                {p.photos.map((_, i) => <span key={i} className={clsx("h-1.5 rounded-full bg-white transition-all duration-300", i === index ? "w-4" : "w-1.5 opacity-60")} />)}
              </div>
            </div>
          </>
        )}
        {burst && <HeartLike className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 animate-ping text-white [&_path]:fill-white" />}
      </div>

      <div className="-mx-2 mt-1 flex items-center">
        <button type="button" aria-label={p.liked ? "Unlike" : "Like"} aria-pressed={p.liked} onClick={() => like()} className="grid h-[46px] w-[46px] place-items-center">
          <HeartLike className={clsx("h-[26px] w-[26px]", p.liked && "[&_path]:fill-current")} style={p.liked ? { color: LIKED } : undefined} />
        </button>
        {linkComments
          ? <Link href={href} aria-label="Comments" className="grid h-[46px] w-[46px] place-items-center"><Comment className="h-[26px] w-[26px]" /></Link>
          : <button type="button" aria-label="Comment" onClick={() => document.getElementById("comment-box")?.focus()} className="grid h-[46px] w-[46px] place-items-center"><Comment className="h-[26px] w-[26px]" /></button>}
        <button type="button" aria-label="Share" onClick={share} className="grid h-[46px] w-[46px] place-items-center"><Send className="h-[26px] w-[26px]" /></button>
        <button type="button" aria-label={p.saved ? "Remove from saved" : "Save"} aria-pressed={p.saved} onClick={save} className="ml-auto grid h-[46px] w-[46px] place-items-center">
          <Bookmark className={clsx("h-[26px] w-[26px]", p.saved && "[&_path]:fill-current")} />
        </button>
      </div>

      <div className="space-y-1 px-1">
        {p.likes > 0 && <p className="text-subhead font-semibold">{p.likes.toLocaleString()} {p.likes === 1 ? "like" : "likes"}</p>}
        {p.caption && (
          <p className="whitespace-pre-line break-words text-subhead">
            {full ? p.caption : <>{p.caption.slice(0, 140).trimEnd()}… <button type="button" onClick={() => setFull(true)} className="text-charcoal-60">more</button></>}
          </p>
        )}
        {linkComments && p.comments > 0 && <Link href={href} className="block text-subhead text-charcoal-60">View {p.comments === 1 ? "1 comment" : `all ${p.comments} comments`}</Link>}
      </div>
      <ReportSheet open={reporting} onClose={() => setReporting(false)} name={p.author.name.split(" ")[0]} subjectId={p.author.id} postId={p.id} />
    </article>
  );
}

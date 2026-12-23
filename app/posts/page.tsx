"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { Button, LoadError } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { Plus } from "@/components/hi";
import { PostCard } from "@/components/post-card";
import { PostComposer } from "@/components/post-composer";
import { listFeed, type FeedMode, type Post } from "@/lib/posts";

/** Main feed: everyone's posts, newest first, plus your saved posts. Partners can post. */
export default function PostsPage() {
  const { me, signedIn, showToast } = useApp();
  const [mode, setMode] = useState<Exclude<FeedMode, "author">>("all");
  const [list, setList] = useState<Post[] | null>(null);
  const [more, setMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [compose, setCompose] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setList(null); setMore(true); setFailed(false);
    listFeed(mode).then((l) => { setList(l); setMore(l.length === 20); }).catch(() => setFailed(true));
  }, [mode]);
  useEffect(() => { load(); }, [load]);

  const next = async () => {
    if (!list?.length) return;
    setLoadingMore(true);
    try { const l = await listFeed(mode, undefined, list[list.length - 1].createdAt); setList([...list, ...l]); setMore(l.length === 20); }
    catch (e) { showToast((e as Error).message); } finally { setLoadingMore(false); }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[560px] pb-10">
      <div className="flex items-center justify-between px-4 pb-1 pt-0.5">
        <h1 className="text-largetitle font-bold">Posts</h1>
        {signedIn && me.partner && (
          <button type="button" onClick={() => setCompose(true)} aria-label="New post" className="pressable grid h-[46px] w-[46px] place-items-center rounded-full border border-line"><Plus className="h-5 w-5" /></button>
        )}
      </div>
      <p className="px-4 text-body text-charcoal-60">Workout photos from fittte partners. Like, comment and save the ones that inspire you.</p>
      {signedIn && <div className="mx-4 mt-2"><Tabs id="feed" label="Posts" value={mode} onChange={setMode} options={[{ value: "all", label: "For you" }, { value: "saved", label: "Saved" }]} /></div>}

      <div className="mt-4">
        {failed ? <LoadError text="We couldn't load posts. Check your connection and try again." onRetry={load} /> : !list ? (
          <div className="space-y-4 px-4 pt-3">{[0, 1].map((i) => <div key={i} className="aspect-[4/5] animate-pulse rounded-[20px] bg-cream-200" />)}</div>
        ) : list.length === 0 ? (
          <div className="px-4 pt-6">
            <p className="text-headline">{mode === "saved" ? "No saved posts yet" : "No posts yet"}</p>
            <p className="mt-1 text-body text-charcoal-60">{mode === "saved" ? "Tap the bookmark on any post to save it here." : me.partner ? "Share your first workout photo." : "Partners' workout photos show up here."}</p>
            {mode === "all" && me.partner && <Button className="mt-4" onClick={() => setCompose(true)}>New post</Button>}
            {mode === "all" && !me.partner && <Link href="/partners" className="mt-4 inline-block text-body underline underline-offset-4">Browse partners</Link>}
          </div>
        ) : (
          <>
            {list.map((p) => <PostCard key={p.id} post={p} onDeleted={() => setList((l) => l?.filter((x) => x.id !== p.id) ?? null)} />)}
            {more && <div className="px-4 pt-4"><Button variant="tinted" className="w-full" disabled={loadingMore} onClick={next}>{loadingMore ? "Loading…" : "Load more"}</Button></div>}
          </>
        )}
      </div>
      <PostComposer open={compose} onClose={() => setCompose(false)} onPosted={() => { setMode("all"); load(); }} />
    </div>
  );
}

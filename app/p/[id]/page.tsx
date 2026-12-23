"use client";
import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { Avatar, LoadError, NavBar } from "@/components/ui";
import { ArrowUp } from "@/components/hi";
import { PostCard } from "@/components/post-card";
import { profileHref } from "@/lib/links";
import { addComment, ago, COMMENT_MAX, deleteComment, getPost, type PostDetail } from "@/lib/posts";
import { screenMessage } from "@/lib/format";

/** A single post with its comments. */
export default function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { me, signedIn, requireAccount, showToast } = useApp();
  const [post, setPost] = useState<PostDetail | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { setFailed(false); getPost(id).then(setPost).catch((e) => { if (/invalid input syntax/i.test((e as Error).message)) setPost(null); else setFailed(true); }); }, [id]);
  useEffect(() => { load(); }, [load]);

  if (failed && !post) return <LoadError text="We couldn't load this post. Check your connection and try again." onRetry={load} />;

  if (post === undefined) return <div className="mx-auto max-w-[560px] px-4"><div className="aspect-[4/5] animate-pulse rounded-[20px] bg-cream-200" /></div>;
  if (post === null) return <div className="mx-auto max-w-[560px]"><NavBar back="/posts" title="Post" /><p className="px-4 text-body text-charcoal-60">This post isn&apos;t available. It may have been deleted.</p></div>;

  const send = async () => {
    if (!requireAccount() || !text.trim()) return;
    const warn = screenMessage(text);
    if (warn) { showToast(warn); return; }
    setBusy(true);
    try {
      const c = await addComment(post.id, { id: me.id, name: me.name, username: me.username, avatarUrl: me.avatarUrl }, text);
      setPost({ ...post, comments: post.comments + 1, commentList: [...post.commentList, c] }); setText("");
    } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (cid: string) => {
    try { await deleteComment(post.id, cid); setPost({ ...post, comments: Math.max(0, post.comments - 1), commentList: post.commentList.filter((c) => c.id !== cid) }); }
    catch (e) { showToast((e as Error).message); }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[560px] pb-28">
      <NavBar back="/posts" title="Post" large={false} />
      <div className="h-2" />
      <PostCard key={post.id} post={post} linkComments={false} onDeleted={() => router.replace("/posts")} />
      <section aria-label="Comments" className="px-4 pt-4">
        <h2 className="text-headline">{post.comments ? `Comments · ${post.comments}` : "Comments"}</h2>
        {post.commentList.length === 0 && <p className="mt-2 text-subhead text-charcoal-60">No comments yet. Start the conversation.</p>}
        <ul className="mt-3 space-y-4">
          {post.commentList.map((c) => (
            <li key={c.id} className="flex gap-3">
              <Link href={profileHref(c.author)}><Avatar person={c.author} size={32} /></Link>
              <div className="min-w-0 flex-1">
                <p className="break-words text-subhead"><Link href={profileHref(c.author)} className="font-semibold">{c.author.name}</Link> {c.body}</p>
                <p className="mt-0.5 text-footnote text-charcoal-60">
                  {ago(c.createdAt)}
                  {signedIn && (c.author.id === me.id || post.author.id === me.id || me.isAdmin) && <> · <button type="button" onClick={() => remove(c.id)} className="underline underline-offset-2">Delete</button></>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-cream px-4 pb-[calc(12px+var(--safe-bottom))] pt-3">
        <div className="mx-auto flex max-w-[560px] items-center gap-2">
          <input id="comment-box" value={text} onChange={(e) => setText(e.target.value.slice(0, COMMENT_MAX))} placeholder={signedIn ? "Add a comment…" : "Sign in to comment"}
            onFocus={() => { if (!signedIn) requireAccount(); }} aria-label="Add a comment"
            className="h-[46px] min-w-0 flex-1 rounded-full border border-line px-4 text-body outline-none placeholder:text-charcoal-60" />
          <button type="submit" disabled={busy || !text.trim()} aria-label="Post comment" className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-forest text-cream disabled:opacity-40"><ArrowUp className="h-5 w-5" /></button>
        </div>
      </form>
    </div>
  );
}

-- Applied to production as migration 20261217191936 "posts_feed" (exported from supabase_migrations.schema_migrations).
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  photos text[] not null check (cardinality(photos) between 1 and 10),
  caption text not null default '' check (char_length(caption) <= 2200),
  created_at timestamptz not null default now()
);
create index if not exists posts_author on public.posts (author_id, created_at desc);
create index if not exists posts_recent on public.posts (created_at desc);
create table if not exists public.post_likes (post_id uuid references public.posts(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), primary key (post_id, user_id));
create table if not exists public.post_bookmarks (post_id uuid references public.posts(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), primary key (post_id, user_id));
create index if not exists post_bookmarks_user on public.post_bookmarks (user_id, created_at desc);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post on public.post_comments (post_id, created_at);

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_bookmarks enable row level security;
alter table public.post_comments enable row level security;

create or replace function private.photos_ok(p text[]) returns boolean language sql immutable as $$
  select coalesce(bool_and(u ~ '^https://'), false) from unnest(p) u;
$$;
grant usage on schema private to authenticated;
grant execute on function private.photos_ok(text[]) to authenticated;

create policy "posts visible" on public.posts for select to anon, authenticated using (auth.uid() is null or not public.blocked_between(auth.uid(), author_id));
create policy "partners post" on public.posts for insert to authenticated with check (author_id = auth.uid() and public.is_student(auth.uid()) and private.photos_ok(photos));
create policy "own post edit" on public.posts for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "own post delete" on public.posts for delete to authenticated using (author_id = auth.uid());
grant select on public.posts to anon, authenticated;
grant insert (author_id, photos, caption), update (caption), delete on public.posts to authenticated;

create policy "likes own" on public.post_likes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "bookmarks own" on public.post_bookmarks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.post_likes, public.post_bookmarks to authenticated;

create policy "comments visible" on public.post_comments for select to anon, authenticated using (auth.uid() is null or not public.blocked_between(auth.uid(), user_id));
create policy "comment add" on public.post_comments for insert to authenticated with check (user_id = auth.uid()
  and not exists (select 1 from public.posts p where p.id = post_id and public.blocked_between(auth.uid(), p.author_id)));
create policy "comment delete" on public.post_comments for delete to authenticated using (user_id = auth.uid() or exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));
grant select on public.post_comments to anon, authenticated;
grant insert (post_id, user_id, body), delete on public.post_comments to authenticated;

create or replace function public.post_json(p public.posts) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', p.id, 'photos', to_jsonb(p.photos), 'caption', p.caption, 'created_at', p.created_at,
    'author', jsonb_build_object('id', a.id, 'name', coalesce(nullif(a.display_name,''), a.first_name), 'username', a.username, 'avatar_url', a.avatar_url, 'verified', a.student_verified_at is not null),
    'likes', (select count(*) from public.post_likes l where l.post_id = p.id),
    'comments', (select count(*) from public.post_comments c where c.post_id = p.id and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id))),
    'liked', exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
    'saved', exists (select 1 from public.post_bookmarks b where b.post_id = p.id and b.user_id = auth.uid()))
  from public.profiles a where a.id = p.author_id;
$$;

create or replace function public.feed(p_mode text default 'all', p_author uuid default null, p_before timestamptz default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(public.post_json(x) order by x.created_at desc), '[]'::jsonb) from (
    select p.* from public.posts p
    where (auth.uid() is null or not public.blocked_between(auth.uid(), p.author_id))
      and (p_before is null or p.created_at < p_before)
      and (p_mode <> 'author' or p.author_id = p_author)
      and (p_mode <> 'saved' or exists (select 1 from public.post_bookmarks b where b.post_id = p.id and b.user_id = auth.uid()))
    order by p.created_at desc limit 20) x;
$$;

create or replace function public.post_detail(p_post uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select public.post_json(p) || jsonb_build_object('comment_list', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'created_at', c.created_at,
      'author', jsonb_build_object('id', u.id, 'name', coalesce(nullif(u.display_name,''), u.first_name), 'username', u.username, 'avatar_url', u.avatar_url)) order by c.created_at)
    from public.post_comments c join public.profiles u on u.id = c.user_id
    where c.post_id = p.id and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id))), '[]'::jsonb))
  from public.posts p where p.id = p_post and (auth.uid() is null or not public.blocked_between(auth.uid(), p.author_id));
$$;
grant execute on function public.feed(text, uuid, timestamptz), public.post_detail(uuid), public.post_json(public.posts) to anon, authenticated;

insert into public.posts (author_id, photos, caption, created_at)
select g.user_id, array[g.url], g.caption, g.created_at from public.profile_photos g
where public.is_student(g.user_id) and not exists (select 1 from public.posts p where p.author_id = g.user_id and p.photos = array[g.url]);

alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username not in
  ('admin','api','bookings','dashboard','explore','feed','help','legal','messages','notifications','p','partners','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search')) not valid;

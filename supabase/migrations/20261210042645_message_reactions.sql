-- Applied to production as migration 20261210042645 "message_reactions" (exported from supabase_migrations.schema_migrations).
create table if not exists public.thread_message_reactions (
  message_id uuid not null references public.thread_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  thread_id uuid not null references public.threads (id) on delete cascade,
  emoji text not null check (emoji in ('❤️','👍','😂','🙏','😮','😢','🎉','🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists thread_message_reactions_thread_idx on public.thread_message_reactions (thread_id);
alter table public.thread_message_reactions enable row level security;
drop policy if exists "reaction parties" on public.thread_message_reactions;
create policy "reaction parties" on public.thread_message_reactions for select
  using (exists (select 1 from public.threads t where t.id = thread_id and (select auth.uid()) in (t.user_a, t.user_b)));

create or replace function public.react_message(p_message uuid, p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); th uuid; peer uuid;
begin
  if me is null then raise exception 'Sign in to react'; end if;
  select t.id, case when t.user_a = me then t.user_b else t.user_a end into th, peer
    from thread_messages m join threads t on t.id = m.thread_id
    where m.id = p_message and me in (t.user_a, t.user_b) and t.status <> 'declined';
  if th is null then raise exception 'Message not found'; end if;
  if blocked_between(me, peer) then raise exception 'You can''t react in this conversation'; end if;
  if p_emoji is null then
    delete from thread_message_reactions where message_id = p_message and user_id = me;
  else
    insert into thread_message_reactions (message_id, user_id, thread_id, emoji) values (p_message, me, th, p_emoji)
      on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;

create or replace function public.unsend_message(p_message uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from thread_messages where id = p_message and sender_id = auth.uid();
  if not found then raise exception 'Message not found'; end if;
end $$;

revoke execute on function public.react_message(uuid, text), public.unsend_message(uuid) from public, anon;
grant execute on function public.react_message(uuid, text), public.unsend_message(uuid) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.thread_message_reactions;
exception when duplicate_object then null; end $$;

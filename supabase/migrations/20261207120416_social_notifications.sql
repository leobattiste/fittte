-- Applied to production as migration 20261207120416 "social_notifications" (exported from supabase_migrations.schema_migrations).
alter table public.profiles add column if not exists notification_prefs jsonb not null
  default '{"donations": true, "requests": true, "follows": true, "updates": true, "reviews": true}';
grant update (notification_prefs) on public.profiles to authenticated;

create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on public.follows (followee_id);
alter table public.follows enable row level security;
create policy "follows readable" on public.follows for select using (true);
create policy "unfollow own" on public.follows for delete using (follower_id = (select auth.uid()));

create or replace function public.set_follow(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to follow people'; end if;
  if p_on then
    if public.blocked_between(me, p_user) then raise exception 'You can''t follow this person'; end if;
    insert into follows (follower_id, followee_id) values (me, p_user) on conflict do nothing;
  else
    delete from follows where follower_id = me and followee_id = p_user;
  end if;
end $$;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('donation','approved','rejected','request','follow','update')),
  actor_id uuid references public.profiles (id) on delete set null,
  campaign_id uuid references public.campaigns (id) on delete cascade,
  thread_id uuid references public.threads (id) on delete cascade,
  amount_cents integer,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy "own notifications" on public.notifications for select using (user_id = (select auth.uid()));
create policy "own notifications delete" on public.notifications for delete using (user_id = (select auth.uid()));

create or replace function public.notify(p_user uuid, p_kind text, p_pref text, p_actor uuid, p_campaign uuid, p_thread uuid, p_amount integer, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_pref is not null and coalesce(((select notification_prefs from profiles where id = p_user) ->> p_pref)::boolean, true) = false then return; end if;
  insert into notifications (user_id, kind, actor_id, campaign_id, thread_id, amount_cents, body)
  values (p_user, p_kind, p_actor, p_campaign, p_thread, p_amount, p_body);
end $$;

create or replace function public.on_donation_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select student_id from campaigns where id = new.campaign_id), 'donation', 'donations',
    case when new.anonymous then null else new.donor_id end, new.campaign_id, null, new.amount_cents, new.message);
  return new;
end $$;
drop trigger if exists donation_notify on public.donations;
create trigger donation_notify after insert on public.donations for each row execute function public.on_donation_notify();

create or replace function public.on_campaign_review_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('active','rejected') and old.status = 'pending' then
    perform public.notify(new.student_id, case when new.status = 'active' then 'approved' else 'rejected' end, null, null, new.id, null, null, new.review_note);
  end if;
  return new;
end $$;
drop trigger if exists campaign_review_notify on public.campaigns;
create trigger campaign_review_notify after update on public.campaigns for each row execute function public.on_campaign_review_notify();

create or replace function public.on_thread_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify(case when new.user_a = new.requested_by then new.user_b else new.user_a end, 'request', 'requests', new.requested_by, null, new.id, null, null);
  return new;
end $$;
drop trigger if exists thread_notify on public.threads;
create trigger thread_notify after insert on public.threads for each row execute function public.on_thread_notify();

create or replace function public.on_follow_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify(new.followee_id, 'follow', 'follows', new.follower_id, null, null, null, null);
  return new;
end $$;
drop trigger if exists follow_notify on public.follows;
create trigger follow_notify after insert on public.follows for each row execute function public.on_follow_notify();

create or replace function public.on_update_notify() returns trigger language plpgsql security definer set search_path = public as $$
declare s uuid := (select student_id from campaigns where id = new.campaign_id); r uuid;
begin
  for r in
    select distinct u from (
      select donor_id u from donations where campaign_id = new.campaign_id and donor_id is not null
      union select follower_id from follows where followee_id = s) x
  loop
    perform public.notify(r, 'update', 'updates', s, new.campaign_id, null, null, left(new.body, 200));
  end loop;
  return new;
end $$;
drop trigger if exists update_notify on public.campaign_updates;
create trigger update_notify after insert on public.campaign_updates for each row execute function public.on_update_notify();

create or replace function public.my_notifications()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', n.id, 'kind', n.kind, 'created_at', n.created_at, 'read', n.read_at is not null,
    'amount_cents', n.amount_cents, 'body', n.body, 'thread_id', n.thread_id, 'campaign_id', n.campaign_id, 'campaign_title', c.title,
    'actor', case when a.id is null then null else jsonb_build_object('id', a.id, 'name', coalesce(nullif(a.display_name, ''), a.first_name), 'username', a.username, 'avatar_url', a.avatar_url, 'verified', a.student_verified_at is not null) end)
  from notifications n
  left join profiles a on a.id = n.actor_id
  left join campaigns c on c.id = n.campaign_id
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit 200;
$$;

create or replace function public.mark_notifications_read()
returns void language sql security definer set search_path = public as $$
  update notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;

create or replace function public.supporters_directory()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
    'avatar_url', p.avatar_url, 'verified', p.student_verified_at is not null,
    'campaigns_supported', s.n, 'last_gave', s.last)
  from (select donor_id, count(distinct campaign_id) n, max(created_at) last from donations
        where not anonymous and donor_id is not null group by donor_id) s
  join profiles p on p.id = s.donor_id
  where auth.uid() is null or not public.blocked_between(auth.uid(), p.id)
  order by s.last desc
  limit 300;
$$;

create or replace function public.my_blocked()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url)
  from blocks b join profiles p on p.id = b.blocked_id where b.blocker_id = auth.uid() order by b.created_at desc;
$$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  update campaigns set status = 'closed' where student_id = me and status <> 'closed';
  delete from auth.users where id = me;
end $$;

create or replace function public.public_profile(p_username text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username, 'bio', p.bio,
    'avatar_url', p.avatar_url, 'college', p.college, 'verified', p.student_verified_at is not null, 'joined', p.created_at,
    'allow_requests', p.allow_requests,
    'followers', (select count(*) from follows f where f.followee_id = p.id),
    'following', (select count(*) from follows f where f.follower_id = p.id),
    'i_follow', exists (select 1 from follows f where f.follower_id = auth.uid() and f.followee_id = p.id),
    'supported', (select count(distinct d.campaign_id) from donations d where d.donor_id = p.id and not d.anonymous),
    'campaigns', coalesce((select jsonb_agg(public.campaign_card(c) order by c.created_at desc) from campaigns c
                           where c.student_id = p.id and (c.status in ('active','closed') or c.student_id = auth.uid())), '[]'))
  from profiles p
  where (p.username = lower(p_username) or p.id::text = p_username)
    and (auth.uid() is null or not public.blocked_between(auth.uid(), p.id));
$$;

create or replace function public.my_account()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'college', p.college, 'school_email', p.school_email,
    'student', p.student_verified_at is not null, 'allow_requests', p.allow_requests, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'saved', coalesce((select jsonb_agg(s.campaign_id) from saved_campaigns s where s.user_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'campaigns', coalesce((select jsonb_agg(public.campaign_card(c) order by c.created_at desc) from campaigns c where c.student_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'pending_code_email', (select sc.email from private.school_codes sc where sc.user_id = p.id and sc.expires_at > now()),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$$;

create or replace function public.on_email_confirmed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and lower(new.email) ~ '^[^@\s]+@([a-z0-9-]+\.)+edu$' then
    update profiles set school_email = lower(new.email), student_verified_at = coalesce(student_verified_at, now())
    where id = new.id and not exists (select 1 from profiles o where o.school_email = lower(new.email) and o.id <> new.id);
  end if;
  return new;
end $$;
drop trigger if exists email_confirmed_verify on auth.users;
create trigger email_confirmed_verify after update of email_confirmed_at on auth.users for each row execute function public.on_email_confirmed();

alter publication supabase_realtime add table public.notifications;

revoke execute on function public.notify(uuid, text, text, uuid, uuid, uuid, integer, text), public.on_donation_notify(), public.on_campaign_review_notify(),
  public.on_thread_notify(), public.on_follow_notify(), public.on_update_notify(), public.on_email_confirmed() from public, anon, authenticated;
revoke execute on function public.set_follow(uuid, boolean), public.my_notifications(), public.mark_notifications_read(), public.my_blocked(), public.delete_my_account() from public, anon;
grant execute on function public.set_follow(uuid, boolean), public.my_notifications(), public.mark_notifications_read(), public.my_blocked(), public.delete_my_account() to authenticated;

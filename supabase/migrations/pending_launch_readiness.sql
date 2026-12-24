-- Launch readiness: suspend and restore accounts, tell admins about reports, a launch switch, and no home sessions.

-- 1. Suspension -------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists suspended_at timestamptz;

create table if not exists private.account_actions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('suspended', 'restored')),
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists account_actions_user on private.account_actions (user_id, created_at desc);
create index if not exists account_actions_admin on private.account_actions (admin_id);
alter table private.account_actions enable row level security;

create or replace function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select suspended_at is not null from public.profiles where id = p_user), false);
$$;

-- A suspended partner can't be listed, booked or accept bookings.
create or replace function public.partner_can_be_paid(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.payout_accounts pa where pa.user_id = p_user and pa.charges_enabled) and not public.is_suspended(p_user);
$$;

-- A sign-in that is still open for a few minutes can't write anything.
create or replace function private.refuse_suspended() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is not null and public.is_suspended(auth.uid()) then raise exception 'This account is suspended. Email support@fittte.com.'; end if;
  return new;
end $$;
revoke all on function private.refuse_suspended() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['posts','post_comments','post_likes','follows','bookings','thread_messages','threads','companions','reviews'] loop
    execute format('drop trigger if exists refuse_suspended on public.%I', t);
    execute format('create trigger refuse_suspended before insert on public.%I for each row execute function private.refuse_suspended()', t);
  end loop;
end $$;

-- What suspended members wrote disappears for everyone but admins.
create policy "hide suspended authors" on public.posts as restrictive for select using (not public.is_suspended(author_id) or author_id = (select auth.uid()) or public.is_admin((select auth.uid())));
create policy "hide suspended commenters" on public.post_comments as restrictive for select using (not public.is_suspended(user_id) or user_id = (select auth.uid()) or public.is_admin((select auth.uid())));

-- Edits a live function by replacing one exact piece, and stops if that piece isn't there.
do $do$
declare e record; d text;
begin
  for e in select * from (values
    ('public.feed(text,uuid,timestamptz)', $a$where (auth.uid() is null or not public.blocked_between(auth.uid(), p.author_id))$a$, $b$where not public.is_suspended(p.author_id) and (auth.uid() is null or not public.blocked_between(auth.uid(), p.author_id))$b$),
    ('public.post_detail(uuid)', $a$where c.post_id = p.id and (auth.uid()$a$, $b$where c.post_id = p.id and not public.is_suspended(c.user_id) and (auth.uid()$b$),
    ('public.post_detail(uuid)', $a$where p.id = p_post and (auth.uid()$a$, $b$where p.id = p_post and (not public.is_suspended(p.author_id) or public.is_admin(auth.uid())) and (auth.uid()$b$),
    ('public.post_json(public.posts)', $a$where c.post_id = p.id and (auth.uid()$a$, $b$where c.post_id = p.id and not public.is_suspended(c.user_id) and (auth.uid()$b$),
    ('public.public_profile(text)', $a$or p.id::text=p_username) and (auth.uid()$a$, $b$or p.id::text=p_username) and (not public.is_suspended(p.id) or public.is_admin(auth.uid())) and (auth.uid()$b$),
    ('public.send_dm(uuid,text)', $a$if not exists (select 1 from profiles where id = p_peer) then$a$, $b$if public.is_suspended(p_peer) or not exists (select 1 from profiles where id = p_peer) then$b$),
    ('public.admin_reports()', $a$'username', s.username)$a$, $b$'username', s.username, 'suspended', s.suspended_at is not null, 'admin', s.is_admin)$b$),
    -- No sessions at someone's home: gyms, studios, parks and other public places only.
    ('public.save_companion(jsonb,text[])', $a$array['gym','outdoors','home','studio']$a$, $b$array['gym','outdoors','studio']$b$),
    ('private.partner_draft_problems(jsonb)', $a$array['gym','outdoors','home','studio']$a$, $b$array['gym','outdoors','studio']$b$),
    ('private.email_notification()', $a$'review', 'follow')$a$, $b$'review', 'follow', 'report')$b$)
  ) v(f, was, now_) loop
    d := pg_get_functiondef(e.f::regprocedure);
    if position(e.was in d) = 0 then raise exception 'Nothing to change in %', e.f; end if;
    execute replace(d, e.was, e.now_);
  end loop;
end $do$;

create or replace function public.admin_suspend_member(p_user uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); b record; paid int := 0; ended int := 0; n int;
begin
  if not public.is_admin(me) then raise exception 'Admins only'; end if;
  if p_user = me then raise exception 'You can''t suspend yourself'; end if;
  if exists (select 1 from public.profiles where id = p_user and is_admin) then raise exception 'Admins can''t be suspended'; end if;
  update public.profiles set suspended_at = now() where id = p_user and suspended_at is null;
  if not found then raise exception 'That account doesn''t exist or is already suspended'; end if;
  insert into private.account_actions (user_id, admin_id, action, reason) values (p_user, me, 'suspended', nullif(left(trim(coalesce(p_reason, '')), 500), ''));
  update public.booking_series set status = 'ended', ended_at = now(), ended_by = me where p_user in (client_id, student_id) and status <> 'ended';
  update public.bookings set status = 'cancelled', updated_at = now() where p_user in (client_id, student_id) and status in ('requested', 'accepted') and starts_at > now();
  get diagnostics ended = row_count;
  -- Paid sessions still ahead: the other person is told, and refunds from the booking.
  for b in select id, activity, client_id, student_id, amount_cents from public.bookings where p_user in (client_id, student_id) and status = 'paid' and starts_at > now() loop
    paid := paid + 1;
    insert into public.notifications (user_id, kind, amount_cents, body)
    select x.who, 'booking', b.amount_cents, x.what || '|' || b.activity || '|' || b.id
    from (select case when b.client_id = p_user then b.student_id else b.client_id end who, case when b.client_id = p_user then 'client_unavailable' else 'partner_unavailable' end what) x
    where x.who is not null;
  end loop;
  -- Signed out everywhere, and no way back in until restored.
  update auth.users set banned_until = '2999-12-31' where id = p_user;
  delete from auth.sessions where user_id = p_user;
  delete from private.push_devices where user_id = p_user;
  return jsonb_build_object('cancelled', ended, 'paid_ahead', paid);
end $$;

create or replace function public.admin_restore_member(p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  update public.profiles set suspended_at = null where id = p_user and suspended_at is not null;
  if not found then raise exception 'That account isn''t suspended'; end if;
  update auth.users set banned_until = null where id = p_user;
  insert into private.account_actions (user_id, admin_id, action) values (p_user, auth.uid(), 'restored');
end $$;

-- Empty search: everyone suspended. Otherwise one exact username or email.
create or replace function public.admin_members(p_search text default null) returns setof jsonb
language plpgsql stable security definer set search_path to '' as $$
declare q text := lower(ltrim(trim(coalesce(p_search, '')), '@'));
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return query
    select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), nullif(p.first_name, ''), 'Member'), 'username', p.username, 'email', u.email,
      'partner', p.student_verified_at is not null, 'admin', p.is_admin, 'joined', p.created_at, 'suspended_at', p.suspended_at,
      'reason', case when p.suspended_at is not null then (select a.reason from private.account_actions a where a.user_id = p.id and a.action = 'suspended' order by a.created_at desc limit 1) end)
    from public.profiles p join auth.users u on u.id = p.id
    where case when q = '' then p.suspended_at is not null else p.username = q or lower(u.email) = lower(trim(p_search)) end
    order by p.suspended_at desc nulls last limit 100;
end $$;

-- 2. Reports reach the admins ------------------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind = any (array['donation','approved','rejected','request','follow','update','booking','review','service_approved','service_rejected','message','report']));

create or replace function private.notify_report() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  -- One person sending many reports in a day stops alerting; the reports themselves are all kept.
  if (select count(*) from public.reports r where r.reporter_id = new.reporter_id and r.created_at > now() - interval '1 day') > 10 then return new; end if;
  insert into public.notifications (user_id, kind, body)
  select a.id, 'report', replace(new.reason, '|', ' ') || '|' || coalesce((select replace(coalesce(nullif(s.display_name, ''), s.first_name), '|', ' ') from public.profiles s where s.id = new.subject_id), 'a member')
  from public.profiles a where a.is_admin;
  return new;
exception when others then
  return new; -- never lose a report because an alert failed
end $$;
drop trigger if exists notify_report on public.reports;
create trigger notify_report after insert on public.reports for each row execute function private.notify_report();
revoke all on function private.notify_report() from public, anon, authenticated;

-- 3. Launch switch -----------------------------------------------------------------------------------------------
alter table public.app_settings add column if not exists launched boolean not null default false,
  add column if not exists app_store_url text check (app_store_url ~ '^https://apps\.apple\.com/\S+$');

create or replace function public.admin_set_launch(p_launched boolean, p_app_store text default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  if nullif(trim(p_app_store), '') is not null and trim(p_app_store) !~ '^https://apps\.apple\.com/\S+$' then raise exception 'Paste the app''s apps.apple.com address'; end if;
  update public.app_settings set launched = p_launched, app_store_url = nullif(trim(p_app_store), '') where true;
end $$;

revoke all on function public.is_suspended(uuid) from public;
grant execute on function public.is_suspended(uuid) to anon, authenticated, service_role;
revoke all on function public.partner_can_be_paid(uuid) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['public.admin_suspend_member(uuid,text)','public.admin_restore_member(uuid)','public.admin_members(text)','public.admin_set_launch(boolean,text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated, service_role';
  end loop;
end $$;

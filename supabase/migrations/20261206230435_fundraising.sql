-- Applied to production as migration 20261206230435 "fundraising" (exported from supabase_migrations.schema_migrations).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter table public.profiles
  add column if not exists display_name text not null default '',
  add column if not exists username text,
  add column if not exists bio text not null default '',
  add column if not exists avatar_url text,
  add column if not exists college text,
  add column if not exists school_email text,
  add column if not exists student_verified_at timestamptz,
  add column if not exists allow_requests boolean not null default true;

do $$ begin
  alter table public.profiles add constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_bio_len check (char_length(bio) <= 500);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_display_name_len check (char_length(display_name) <= 60);
exception when duplicate_object then null; end $$;
create unique index if not exists profiles_username_key on public.profiles (username);

update public.profiles
set display_name = trim(first_name || case when last_initial <> '' then ' ' || last_initial || '.' else '' end)
where display_name = '';

revoke update on public.profiles from authenticated;
grant update (display_name, username, bio, avatar_url, college, allow_requests, first_name, last_initial, city, state)
  on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  full_name text := trim(coalesce(new.raw_user_meta_data->>'full_name', ''));
  wanted text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
begin
  if wanted !~ '^[a-z0-9_]{3,20}$' or exists (select 1 from profiles where username = wanted) then
    wanted := null;
  end if;
  insert into profiles (id, first_name, last_initial, display_name, username, birthdate, city, state)
  values (new.id, split_part(full_name, ' ', 1), upper(left(split_part(full_name, ' ', 2), 1)), left(full_name, 60), wanted,
          nullif(new.raw_user_meta_data->>'birthdate', '')::date,
          nullif(new.raw_user_meta_data->>'city', ''),
          nullif(new.raw_user_meta_data->>'state', ''));
  return new;
end $$;

create or replace function public.is_student(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select student_verified_at is not null from profiles where id = uid), false);
$$;

create table if not exists private.secrets (name text primary key, value text not null);
insert into private.secrets (name, value)
values ('server', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

create or replace function private.check_secret(p_secret text)
returns void language plpgsql security definer set search_path = private as $$
begin
  if p_secret is null or p_secret <> (select value from private.secrets where name = 'server') then
    raise exception 'not allowed';
  end if;
end $$;

create table if not exists private.school_codes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  sent_at timestamptz not null default now()
);

create or replace function public.issue_school_code(p_secret text, p_user uuid, p_email text)
returns text language plpgsql security definer set search_path = public, private as $$
declare
  e text := lower(trim(p_email));
  code text := lpad((floor(random() * 1000000))::int::text, 6, '0');
  last timestamptz;
begin
  perform private.check_secret(p_secret);
  if e !~ '^[^@\s]+@([a-z0-9-]+\.)+edu$' then
    raise exception 'Use your school email address ending in .edu';
  end if;
  if exists (select 1 from profiles where school_email = e and id <> p_user) then
    raise exception 'That school email is already verified on another account';
  end if;
  select sent_at into last from private.school_codes where user_id = p_user;
  if last is not null and last > now() - interval '45 seconds' then
    raise exception 'Please wait a moment before requesting another code';
  end if;
  insert into private.school_codes (user_id, email, code_hash, expires_at, attempts, sent_at)
  values (p_user, e, encode(extensions.digest(code || p_user::text, 'sha256'), 'hex'), now() + interval '15 minutes', 0, now())
  on conflict (user_id) do update
    set email = excluded.email, code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = now();
  return code;
end $$;

create or replace function public.verify_school_code(p_code text)
returns boolean language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := auth.uid();
  r private.school_codes;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select * into r from private.school_codes where user_id = me;
  if r is null then raise exception 'Request a code first'; end if;
  if r.expires_at < now() then raise exception 'That code expired. Request a new one.'; end if;
  if r.attempts >= 5 then raise exception 'Too many tries. Request a new code.'; end if;
  if encode(extensions.digest(trim(p_code) || me::text, 'sha256'), 'hex') <> r.code_hash then
    update private.school_codes set attempts = attempts + 1 where user_id = me;
    return false;
  end if;
  update profiles set school_email = r.email, student_verified_at = now() where id = me;
  delete from private.school_codes where user_id = me;
  return true;
end $$;

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 8 and 90),
  category text not null check (category in ('food','housing','utilities','transportation','tuition','books','technology','health','personal_care','clothing','childcare','emergency')),
  description text not null check (char_length(description) between 50 and 5000),
  goal_cents integer not null check (goal_cents between 1000 and 5000000),
  cover_url text,
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  college text not null default '' check (char_length(college) <= 120),
  status text not null default 'pending' check (status in ('draft','pending','active','rejected','closed')),
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists campaigns_student_idx on public.campaigns (student_id);
create index if not exists campaigns_status_idx on public.campaigns (status, created_at desc);
alter table public.campaigns enable row level security;

create policy "campaigns visible" on public.campaigns for select
  using (status = 'active' or student_id = (select auth.uid()) or public.is_admin((select auth.uid())));
create policy "students create campaigns" on public.campaigns for insert
  with check (student_id = (select auth.uid()) and public.is_student((select auth.uid())) and status in ('draft','pending'));
create policy "owners edit campaigns" on public.campaigns for update
  using (student_id = (select auth.uid()) or public.is_admin((select auth.uid())))
  with check (student_id = (select auth.uid()) or public.is_admin((select auth.uid())));

create or replace function public.campaign_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_admin(auth.uid()) then return new; end if;
  if new.student_id <> old.student_id or coalesce(new.review_note, '') <> coalesce(old.review_note, '') then
    raise exception 'not allowed';
  end if;
  if new.status <> old.status then
    if new.status in ('active','rejected') then raise exception 'Campaigns are approved by the Frensheap team'; end if;
    if old.status = 'closed' then raise exception 'This campaign is closed'; end if;
  end if;
  if old.status = 'rejected' and new.status = 'rejected' then new.status := 'pending'; end if;
  if new.status = 'closed' and old.status <> 'closed' then new.closed_at := now(); end if;
  return new;
end $$;
drop trigger if exists campaign_guard on public.campaigns;
create trigger campaign_guard before update on public.campaigns for each row execute function public.campaign_guard();

create table if not exists public.campaign_documents (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  path text not null,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.campaign_documents enable row level security;
create policy "docs owner or admin read" on public.campaign_documents for select
  using (owner_id = (select auth.uid()) or public.is_admin((select auth.uid())));
create policy "docs owner add" on public.campaign_documents for insert
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.campaigns c where c.id = campaign_id and c.student_id = (select auth.uid())));
create policy "docs owner remove" on public.campaign_documents for delete using (owner_id = (select auth.uid()));

create table if not exists public.campaign_updates (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  photo_url text,
  created_at timestamptz not null default now()
);
create index if not exists campaign_updates_campaign_idx on public.campaign_updates (campaign_id, created_at desc);
alter table public.campaign_updates enable row level security;
create policy "updates visible with campaign" on public.campaign_updates for select
  using (exists (select 1 from public.campaigns c where c.id = campaign_id));
create policy "owners post updates" on public.campaign_updates for insert
  with check (exists (select 1 from public.campaigns c where c.id = campaign_id and c.student_id = (select auth.uid()) and c.status in ('active','closed')));
create policy "owners delete updates" on public.campaign_updates for delete
  using (exists (select 1 from public.campaigns c where c.id = campaign_id and c.student_id = (select auth.uid())));

create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  donor_id uuid references public.profiles (id) on delete set null,
  amount_cents integer not null check (amount_cents >= 100),
  tip_cents integer not null default 0 check (tip_cents >= 0),
  anonymous boolean not null default false,
  message text check (char_length(message) <= 500),
  stripe_session_id text unique,
  test boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists donations_campaign_idx on public.donations (campaign_id, created_at desc);
alter table public.donations enable row level security;
create policy "donations donor or owner read" on public.donations for select
  using (donor_id = (select auth.uid())
         or exists (select 1 from public.campaigns c where c.id = campaign_id and c.student_id = (select auth.uid()))
         or public.is_admin((select auth.uid())));

create or replace function public.test_donate(p_campaign uuid, p_amount_cents integer, p_tip_cents integer, p_anonymous boolean, p_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if not coalesce((select test_billing from app_settings), false) then raise exception 'Test donations are turned off'; end if;
  if not exists (select 1 from campaigns where campaigns.id = p_campaign and status = 'active') then raise exception 'This campaign is not accepting donations'; end if;
  if p_amount_cents < 100 then raise exception 'Minimum donation is $1'; end if;
  insert into donations (campaign_id, donor_id, amount_cents, tip_cents, anonymous, message, test)
  values (p_campaign, auth.uid(), p_amount_cents, greatest(coalesce(p_tip_cents, 0), 0), coalesce(p_anonymous, false) or auth.uid() is null, nullif(trim(p_message), ''), true)
  returning donations.id into id;
  return id;
end $$;

create or replace function public.record_donation(p_secret text, p_session text, p_campaign uuid, p_donor uuid, p_amount_cents integer, p_tip_cents integer, p_anonymous boolean, p_message text)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform private.check_secret(p_secret);
  insert into donations (campaign_id, donor_id, amount_cents, tip_cents, anonymous, message, stripe_session_id)
  values (p_campaign, p_donor, p_amount_cents, coalesce(p_tip_cents, 0), coalesce(p_anonymous, false) or p_donor is null, nullif(trim(p_message), ''), p_session)
  on conflict (stripe_session_id) do nothing;
end $$;

create table if not exists private.payout_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  stripe_account_id text not null,
  charges_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create or replace function public.server_payout_account(p_secret text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('account', stripe_account_id, 'enabled', charges_enabled) from private.payout_accounts where user_id = p_user);
end $$;

create or replace function public.server_set_payout_account(p_secret text, p_user uuid, p_account text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform private.check_secret(p_secret);
  insert into private.payout_accounts (user_id, stripe_account_id, charges_enabled, updated_at)
  values (p_user, p_account, p_enabled, now())
  on conflict (user_id) do update set stripe_account_id = excluded.stripe_account_id, charges_enabled = excluded.charges_enabled, updated_at = now();
end $$;

create or replace function public.server_campaign_payout(p_secret text, p_campaign uuid)
returns jsonb language plpgsql security definer set search_path = public, private as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('account', pa.stripe_account_id, 'enabled', pa.charges_enabled, 'status', c.status, 'title', c.title, 'student', c.student_id)
          from campaigns c left join private.payout_accounts pa on pa.user_id = c.student_id where c.id = p_campaign);
end $$;

create table if not exists public.saved_campaigns (
  user_id uuid not null references public.profiles (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, campaign_id)
);
alter table public.saved_campaigns enable row level security;
create policy "own saves read" on public.saved_campaigns for select using (user_id = (select auth.uid()));
create policy "own saves add" on public.saved_campaigns for insert with check (user_id = (select auth.uid()));
create policy "own saves remove" on public.saved_campaigns for delete using (user_id = (select auth.uid()));

alter table public.reports add column if not exists campaign_id uuid references public.campaigns (id) on delete set null;

create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'request' check (status in ('request','accepted','declined')),
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);
alter table public.threads enable row level security;
create policy "thread parties" on public.threads for select
  using ((select auth.uid()) in (user_a, user_b));

create table if not exists public.thread_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  flagged boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists thread_messages_thread_idx on public.thread_messages (thread_id, created_at);
alter table public.thread_messages enable row level security;
create policy "thread message parties" on public.thread_messages for select
  using (exists (select 1 from public.threads t where t.id = thread_id and (select auth.uid()) in (t.user_a, t.user_b)));

create or replace function public.message_flagged(p_body text)
returns boolean language sql immutable as $$
  select p_body ~* '(venmo|cash ?app|zelle|paypal|apple ?pay|\$[a-z][a-z0-9_]{2,}|\m\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\M|meet up|hook ?up|sugar|date me|send (me )?(pics|photos))';
$$;

create or replace function public.blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

create or replace function public.send_dm(p_peer uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  a uuid := least(me, p_peer);
  b uuid := greatest(me, p_peer);
  t threads;
  sent_pending integer;
begin
  if me is null then raise exception 'Sign in to send messages'; end if;
  if me = p_peer then raise exception 'You can''t message yourself'; end if;
  if not exists (select 1 from profiles where id = p_peer) then raise exception 'That person isn''t on Frensheap'; end if;
  if public.blocked_between(me, p_peer) then raise exception 'You can''t message this person'; end if;
  select * into t from threads where user_a = a and user_b = b;
  if t is null then
    if not coalesce((select allow_requests from profiles where id = p_peer), true) then
      raise exception 'This person isn''t accepting new message requests';
    end if;
    insert into threads (user_a, user_b, requested_by) values (a, b, me) returning * into t;
  elsif t.status = 'declined' then
    raise exception 'This person isn''t accepting messages from you';
  elsif t.status = 'request' then
    if t.requested_by = me then
      select count(*) into sent_pending from thread_messages where thread_id = t.id and sender_id = me;
      if sent_pending >= 3 then raise exception 'Wait for a reply before sending more'; end if;
    else
      update threads set status = 'accepted' where id = t.id;
    end if;
  end if;
  insert into thread_messages (thread_id, sender_id, body, flagged) values (t.id, me, trim(p_body), public.message_flagged(p_body));
  update threads set last_at = now() where id = t.id;
  return t.id;
end $$;

create or replace function public.respond_thread(p_thread uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update threads set status = case when p_accept then 'accepted' else 'declined' end
  where id = p_thread and auth.uid() in (user_a, user_b) and requested_by <> auth.uid();
  if not found then raise exception 'not allowed'; end if;
end $$;

create or replace function public.mark_thread_read(p_thread uuid)
returns void language sql security definer set search_path = public as $$
  update thread_messages m set read_at = now()
  from threads t
  where m.thread_id = p_thread and t.id = p_thread and auth.uid() in (t.user_a, t.user_b)
    and m.sender_id <> auth.uid() and m.read_at is null;
$$;

create or replace function public.my_threads()
returns table (id uuid, peer_id uuid, peer_name text, peer_username text, peer_avatar text, peer_student boolean,
               status text, requested_by_me boolean, unread integer, last_at timestamptz, last_body text, last_from_me boolean)
language sql stable security definer set search_path = public as $$
  select t.id, p.id, coalesce(nullif(p.display_name, ''), p.first_name), p.username, p.avatar_url, p.student_verified_at is not null,
         t.status, t.requested_by = auth.uid(),
         (select count(*)::int from thread_messages m where m.thread_id = t.id and m.sender_id <> auth.uid() and m.read_at is null),
         t.last_at,
         (select m.body from thread_messages m where m.thread_id = t.id order by m.created_at desc limit 1),
         (select m.sender_id = auth.uid() from thread_messages m where m.thread_id = t.id order by m.created_at desc limit 1)
  from threads t
  join profiles p on p.id = case when t.user_a = auth.uid() then t.user_b else t.user_a end
  where auth.uid() in (t.user_a, t.user_b)
    and not (t.status = 'declined' and t.requested_by <> auth.uid())
  order by t.last_at desc;
$$;

create or replace function public.campaign_card(c public.campaigns)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'category', c.category, 'description', c.description, 'goal_cents', c.goal_cents,
    'cover_url', c.cover_url, 'photos', c.photos, 'college', c.college, 'status', c.status, 'review_note', c.review_note,
    'created_at', c.created_at, 'closed_at', c.closed_at,
    'raised_cents', coalesce((select sum(d.amount_cents) from donations d where d.campaign_id = c.id), 0),
    'supporters', (select count(distinct coalesce(d.donor_id::text, d.id::text)) from donations d where d.campaign_id = c.id),
    'student', jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
                                  'avatar_url', p.avatar_url, 'verified', p.student_verified_at is not null))
  from profiles p where p.id = c.student_id;
$$;

create or replace function public.explore_campaigns()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select public.campaign_card(c) from campaigns c
  where c.status = 'active'
    and (auth.uid() is null or not public.blocked_between(auth.uid(), c.student_id))
  order by c.created_at desc
  limit 500;
$$;

create or replace function public.campaign_detail(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.campaign_card(c) || jsonb_build_object(
    'updates', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'body', u.body, 'photo_url', u.photo_url, 'created_at', u.created_at) order by u.created_at desc)
                         from campaign_updates u where u.campaign_id = c.id), '[]'),
    'recent', coalesce((select jsonb_agg(x) from (
                select jsonb_build_object('id', d.id, 'name', case when d.anonymous or dp.id is null then null else coalesce(nullif(dp.display_name, ''), dp.first_name) end,
                                          'username', case when d.anonymous then null else dp.username end,
                                          'amount_cents', d.amount_cents, 'message', d.message, 'created_at', d.created_at) x
                from donations d left join profiles dp on dp.id = d.donor_id
                where d.campaign_id = c.id order by d.created_at desc limit 20) s), '[]'),
    'student_college', p.college, 'student_bio', p.bio)
  from campaigns c join profiles p on p.id = c.student_id
  where c.id = p_id
    and (c.status in ('active','closed') or c.student_id = auth.uid() or public.is_admin(auth.uid()));
$$;

create or replace function public.public_profile(p_username text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username, 'bio', p.bio,
    'avatar_url', p.avatar_url, 'college', p.college, 'verified', p.student_verified_at is not null, 'joined', p.created_at,
    'allow_requests', p.allow_requests,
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
    'saved', coalesce((select jsonb_agg(s.campaign_id) from saved_campaigns s where s.user_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'campaigns', coalesce((select jsonb_agg(public.campaign_card(c) order by c.created_at desc) from campaigns c where c.student_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'pending_code_email', (select sc.email from private.school_codes sc where sc.user_id = p.id and sc.expires_at > now()),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$$;

create or replace function public.admin_campaigns()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  return query
    select public.campaign_card(c) || jsonb_build_object(
      'school_email', p.school_email,
      'documents', coalesce((select jsonb_agg(jsonb_build_object('path', d.path, 'name', d.name)) from campaign_documents d where d.campaign_id = c.id), '[]'),
      'reports', (select count(*) from reports r where r.campaign_id = c.id and r.status = 'open'))
    from campaigns c join profiles p on p.id = c.student_id
    where c.status in ('pending', 'active')
    order by (c.status = 'pending') desc, c.created_at desc;
end $$;

create or replace function public.admin_set_campaign(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  update campaigns set status = p_status, review_note = nullif(trim(p_note), '') where id = p_id;
end $$;

create or replace function public.admin_reports()
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  return query
    select jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
      'campaign_id', r.campaign_id, 'campaign_title', c.title,
      'subject', jsonb_build_object('id', s.id, 'name', coalesce(nullif(s.display_name, ''), s.first_name), 'username', s.username),
      'reporter', coalesce(nullif(rp.display_name, ''), rp.first_name))
    from reports r
    join profiles s on s.id = r.subject_id
    join profiles rp on rp.id = r.reporter_id
    left join campaigns c on c.id = r.campaign_id
    where r.status in ('open', 'reviewing')
    order by r.created_at desc;
end $$;

insert into storage.buckets (id, name, public) values ('campaign-docs', 'campaign-docs', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('campaign-photos', 'campaign-photos', true) on conflict (id) do nothing;

create policy "docs upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'campaign-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "docs read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'campaign-docs' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin((select auth.uid()))));
create policy "docs delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'campaign-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'campaign-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'campaign-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

revoke execute on function public.issue_school_code(text, uuid, text), public.record_donation(text, text, uuid, uuid, integer, integer, boolean, text),
  public.server_payout_account(text, uuid), public.server_set_payout_account(text, uuid, text, boolean), public.server_campaign_payout(text, uuid)
  from public;
grant execute on function public.issue_school_code(text, uuid, text), public.record_donation(text, text, uuid, uuid, integer, integer, boolean, text),
  public.server_payout_account(text, uuid), public.server_set_payout_account(text, uuid, text, boolean), public.server_campaign_payout(text, uuid)
  to anon, authenticated;
revoke execute on function public.verify_school_code(text), public.send_dm(uuid, text), public.respond_thread(uuid, boolean),
  public.mark_thread_read(uuid), public.my_threads(), public.admin_campaigns(), public.admin_set_campaign(uuid, text, text), public.admin_reports()
  from public, anon;
grant execute on function public.verify_school_code(text), public.send_dm(uuid, text), public.respond_thread(uuid, boolean),
  public.mark_thread_read(uuid), public.my_threads(), public.admin_campaigns(), public.admin_set_campaign(uuid, text, text), public.admin_reports()
  to authenticated;
revoke execute on function public.campaign_guard(), public.handle_new_user() from public, anon, authenticated;

alter publication supabase_realtime add table public.thread_messages;

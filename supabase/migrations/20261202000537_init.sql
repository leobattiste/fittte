-- Applied to production as migration 20261202000537 "init" (exported from supabase_migrations.schema_migrations).
create extension if not exists "pgcrypto";

create type meeting_type        as enum ('in_person', 'video', 'voice');
create type booking_status      as enum ('requested', 'confirmed', 'completed', 'declined', 'cancelled');
create type membership_plan     as enum ('monthly', 'annual');
create type verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type report_status       as enum ('open', 'reviewing', 'actioned', 'dismissed');

create table public.app_settings (
  id boolean primary key default true check (id),
  test_billing boolean not null default true
);
insert into public.app_settings default values;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  first_name text not null default '',
  last_initial text not null default '',
  city text, state text, country text default 'US',
  birthdate date,
  verification verification_status not null default 'unverified',
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.memberships (
  user_id uuid primary key references public.profiles on delete cascade,
  plan membership_plan not null,
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_member(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.user_id = uid and m.current_period_end > now());
$$;

create or replace function public.is_admin(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = uid), false);
$$;

create or replace function public.display_name(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select trim(first_name || ' ' || case when last_initial <> '' then last_initial || '.' else '' end)
  from profiles where id = uid;
$$;

create table public.activities (
  id text primary key,
  name text not null,
  blurb text,
  sort int not null default 0
);

insert into public.activities (id, name, blurb, sort) values
  ('conversation','Conversation','Casual talks and meaningful discussions',1),
  ('food','Food & Drinks','Coffee shops and dining out',2),
  ('exploration','Local Exploration','Sightseeing and discovering new places',3),
  ('events','Events','Concerts, festivals and social gatherings',4),
  ('fitness','Sports & Fitness','Gym sessions, running and sports',5),
  ('outdoors','Outdoors','Walking, hiking and outdoor activities',6),
  ('arts','Arts & Culture','Museums, galleries and creative activities',7),
  ('gaming','Gaming','Video games and board games',8),
  ('language','Language & Culture','Language practice and cultural exchange',9),
  ('learning','Learning','Reading, studying and exploring interests',10),
  ('shopping','Shopping','Shopping and visiting local markets',11),
  ('everyday','Everyday Companionship','Spending time together casually',12);

create table public.fellows (
  id uuid primary key references public.profiles on delete cascade,
  about text not null default '' check (char_length(about) <= 2000),
  photo_url text,
  gallery text[] not null default '{}' check (cardinality(gallery) <= 6),
  languages text[] not null default '{}',
  interests text[] not null default '{}',
  activities text[] not null default '{}',
  meeting_types meeting_type[] not null default '{in_person}',
  rate_in_person numeric(8,2) check (rate_in_person is null or rate_in_person >= 0),
  rate_online numeric(8,2) check (rate_online is null or rate_online >= 0),
  min_hours int not null default 1 check (min_hours between 1 and 8),
  notice_hours int not null default 12 check (notice_hours >= 0),
  travel_miles int not null default 10,
  boundaries text,
  available_days int[] not null default '{}',
  start_hour int not null default 9 check (start_hour between 0 and 23),
  end_hour int not null default 21 check (end_hour between 1 and 24),
  hidden boolean not null default false,
  approved boolean not null default false,
  sample boolean not null default false,
  stripe_account_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles on delete cascade,
  fellow_id uuid not null references public.fellows on delete cascade,
  meeting_type meeting_type not null,
  starts_at timestamptz not null,
  hours int not null check (hours between 1 and 8),
  activity text references public.activities,
  note text not null default '',
  location text,
  hourly_rate numeric(8,2) not null default 0,
  total numeric(10,2) generated always as (hourly_rate * hours) stored,
  status booking_status not null default 'requested',
  stripe_payment_intent text,
  created_at timestamptz not null default now(),
  check (member_id <> fellow_id),
  check (meeting_type <> 'in_person' or location is not null)
);
create index on public.bookings (fellow_id, starts_at);
create index on public.bookings (member_id, starts_at);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  subject_id uuid references public.profiles on delete cascade,
  rating int not null check (rating between 1 and 5),
  body text not null default '',
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (booking_id, author_id)
);
create index on public.reviews (subject_id);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles on delete cascade,
  fellow_id uuid not null references public.fellows on delete cascade,
  created_at timestamptz not null default now(),
  unique (member_id, fellow_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  sender_id uuid references public.profiles on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  booking_id uuid references public.bookings on delete set null,
  flagged boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.messages (conversation_id, created_at);

create table public.saved_fellows (
  member_id uuid references public.profiles on delete cascade,
  fellow_id uuid references public.fellows on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, fellow_id)
);

create table public.blocks (
  blocker_id uuid references public.profiles on delete cascade,
  blocked_id uuid references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles on delete cascade,
  subject_id uuid not null references public.profiles on delete cascade,
  message_id uuid references public.messages on delete set null,
  booking_id uuid references public.bookings on delete set null,
  reason text not null,
  details text,
  status report_status not null default 'open',
  created_at timestamptz not null default now()
);

create table public.safety_checkins (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  contact_name text, contact_phone text,
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.app_settings    enable row level security;
alter table public.profiles        enable row level security;
alter table public.memberships     enable row level security;
alter table public.activities      enable row level security;
alter table public.fellows         enable row level security;
alter table public.bookings        enable row level security;
alter table public.reviews         enable row level security;
alter table public.conversations   enable row level security;
alter table public.messages        enable row level security;
alter table public.saved_fellows   enable row level security;
alter table public.blocks          enable row level security;
alter table public.reports         enable row level security;
alter table public.safety_checkins enable row level security;

create policy "settings readable" on public.app_settings for select using (true);

create policy "own profile" on public.profiles for select
  using (id = (select auth.uid()) or public.is_admin((select auth.uid())));
create policy "update own profile" on public.profiles for update
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from anon, authenticated;
grant update (first_name, last_initial, city, state, country, birthdate) on public.profiles to authenticated;

create policy "own membership" on public.memberships for select using (user_id = (select auth.uid()));

create policy "activities readable" on public.activities for select using (true);

create policy "own listing" on public.fellows for select
  using (id = (select auth.uid()) or public.is_admin((select auth.uid())));

create policy "booking parties read" on public.bookings for select
  using ((select auth.uid()) in (member_id, fellow_id) or public.is_admin((select auth.uid())));
create policy "members request bookings" on public.bookings for insert
  with check (member_id = (select auth.uid()) and public.is_member((select auth.uid())) and status = 'requested'
    and not exists (select 1 from blocks b where (b.blocker_id = fellow_id and b.blocked_id = member_id)
                                             or (b.blocker_id = member_id and b.blocked_id = fellow_id)));

create policy "reviews visible" on public.reviews for select
  using (not hidden and (public.is_member((select auth.uid())) or subject_id = (select auth.uid()) or author_id = (select auth.uid())));
create policy "review completed bookings" on public.reviews for insert with check (
  author_id = (select auth.uid()) and exists (
    select 1 from bookings b where b.id = booking_id and b.status = 'completed'
      and (select auth.uid()) in (b.member_id, b.fellow_id)));

create policy "conversation parties" on public.conversations for select
  using ((select auth.uid()) in (member_id, fellow_id));
create policy "message parties read" on public.messages for select using (
  exists (select 1 from conversations c where c.id = conversation_id and (select auth.uid()) in (c.member_id, c.fellow_id)));

create policy "own saved read" on public.saved_fellows for select using (member_id = (select auth.uid()));
create policy "own saved add" on public.saved_fellows for insert
  with check (member_id = (select auth.uid()) and public.is_member((select auth.uid())));
create policy "own saved remove" on public.saved_fellows for delete using (member_id = (select auth.uid()));

create policy "own blocks read" on public.blocks for select using (blocker_id = (select auth.uid()));
create policy "own blocks add" on public.blocks for insert with check (blocker_id = (select auth.uid()));
create policy "own blocks remove" on public.blocks for delete using (blocker_id = (select auth.uid()));

create policy "file reports" on public.reports for insert with check (reporter_id = (select auth.uid()));
create policy "read reports" on public.reports for select
  using (public.is_admin((select auth.uid())) or reporter_id = (select auth.uid()));
create policy "admins update reports" on public.reports for update using (public.is_admin((select auth.uid())));

create policy "own checkins" on public.safety_checkins for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare full_name text := coalesce(new.raw_user_meta_data->>'full_name', '');
begin
  insert into profiles (id, first_name, last_initial, birthdate, city)
  values (new.id, split_part(full_name, ' ', 1), upper(left(split_part(full_name, ' ', 2), 1)),
          nullif(new.raw_user_meta_data->>'birthdate', '')::date,
          nullif(new.raw_user_meta_data->>'city', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.before_booking_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare f fellows;
begin
  select * into f from fellows where id = new.fellow_id and approved and not hidden;
  if not found then raise exception 'This Fellow is not taking bookings'; end if;
  if not (new.meeting_type = any (f.meeting_types)) then raise exception 'Meeting type not offered'; end if;
  if new.hours < f.min_hours then raise exception 'Minimum session is % hours', f.min_hours; end if;
  if new.starts_at < now() + make_interval(hours => f.notice_hours) then
    raise exception 'This Fellow needs % hours notice', f.notice_hours;
  end if;
  if exists (select 1 from bookings b where b.fellow_id = new.fellow_id and b.status = 'confirmed'
             and tstzrange(b.starts_at, b.starts_at + make_interval(hours => b.hours))
              && tstzrange(new.starts_at, new.starts_at + make_interval(hours => new.hours))) then
    raise exception 'That time is already booked';
  end if;
  new.hourly_rate := case when new.meeting_type = 'in_person' then f.rate_in_person else f.rate_online end;
  if new.hourly_rate is null then raise exception 'No rate set for this meeting type'; end if;
  return new;
end $$;
create trigger bookings_before_insert before insert on public.bookings
  for each row execute function public.before_booking_insert();

create or replace function public.post_booking_event(b bookings, label text) returns void
language plpgsql security definer set search_path = public as $$
declare conv uuid;
begin
  insert into conversations (member_id, fellow_id) values (b.member_id, b.fellow_id)
    on conflict (member_id, fellow_id) do update set member_id = excluded.member_id
    returning id into conv;
  insert into messages (conversation_id, sender_id, body, booking_id) values (conv, null, label, b.id);
end $$;

create or replace function public.after_booking_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform post_booking_event(new, 'Booking requested');
  elsif new.status is distinct from old.status then
    perform post_booking_event(new, case new.status
      when 'confirmed' then 'Booking confirmed' when 'declined' then 'Booking declined'
      when 'cancelled' then 'Booking cancelled' when 'completed' then 'Session completed' else 'Booking updated' end);
  end if;
  return new;
end $$;
create trigger bookings_after_change after insert or update on public.bookings
  for each row execute function public.after_booking_change();

create or replace function public.before_review_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = new.booking_id;
  new.subject_id := case when new.author_id = b.member_id then b.fellow_id else b.member_id end;
  return new;
end $$;
create trigger reviews_before_insert before insert on public.reviews
  for each row execute function public.before_review_insert();

create or replace function public.fellow_directory()
returns table (
  id uuid, display_name text, age int, city text, state text, photo_url text, gallery text[], about text,
  languages text[], interests text[], activities text[], meeting_types text[],
  rate_in_person numeric, rate_online numeric, min_hours int, notice_hours int, travel_miles int, boundaries text,
  verified boolean, rating numeric, review_count int, created_at timestamptz,
  available_days int[], start_hour int, end_hour int, sample boolean)
language sql stable security definer set search_path = public as $$
  select f.id, display_name(f.id), date_part('year', age(p.birthdate))::int, p.city, p.state,
    f.photo_url, f.gallery, f.about, f.languages, f.interests, f.activities, f.meeting_types::text[],
    f.rate_in_person, f.rate_online, f.min_hours, f.notice_hours, f.travel_miles, f.boundaries,
    p.verification = 'verified',
    (select round(avg(r.rating)::numeric, 1) from reviews r where r.subject_id = f.id and not r.hidden),
    (select count(*) from reviews r where r.subject_id = f.id and not r.hidden)::int,
    f.created_at, f.available_days, f.start_hour, f.end_hour, f.sample
  from fellows f join profiles p on p.id = f.id
  where f.approved and not f.hidden
    and p.birthdate is not null and age(p.birthdate) >= interval '18 years'
    and not exists (select 1 from blocks b where (b.blocker_id = auth.uid() and b.blocked_id = f.id)
                                            or (b.blocker_id = f.id and b.blocked_id = auth.uid()));
$$;

create or replace function public.fellow_reviews(p_fellow uuid)
returns table (id uuid, author text, rating int, body text, activity text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, display_name(r.author_id), r.rating, r.body, b.activity, r.created_at
  from reviews r join bookings b on b.id = r.booking_id
  where r.subject_id = p_fellow and not r.hidden and is_member(auth.uid())
  order by r.created_at desc limit 50;
$$;

create or replace function public.my_account() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'first_name', p.first_name, 'last_initial', p.last_initial, 'city', p.city, 'state', p.state,
    'birthdate', p.birthdate, 'verified', p.verification = 'verified', 'is_admin', p.is_admin,
    'membership', (select jsonb_build_object('plan', m.plan, 'since', m.created_at, 'renews', m.current_period_end,
                     'cancel_at_period_end', m.cancel_at_period_end)
                   from memberships m where m.user_id = p.id and m.current_period_end > now()),
    'listing', (select to_jsonb(f) - 'stripe_account_id' from fellows f where f.id = p.id),
    'saved', coalesce((select jsonb_agg(s.fellow_id) from saved_fellows s where s.member_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$$;

create or replace function public.my_bookings()
returns table (id uuid, role text, peer_id uuid, peer_name text, peer_photo text, meeting_type text,
  starts_at timestamptz, hours int, activity text, note text, location text, hourly_rate numeric, total numeric,
  status text, reviewed boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.id,
    case when b.member_id = auth.uid() then 'member' else 'fellow' end,
    case when b.member_id = auth.uid() then b.fellow_id else b.member_id end,
    display_name(case when b.member_id = auth.uid() then b.fellow_id else b.member_id end),
    case when b.member_id = auth.uid() then (select photo_url from fellows where id = b.fellow_id) end,
    b.meeting_type::text, b.starts_at, b.hours, b.activity, b.note, b.location, b.hourly_rate, b.total, b.status::text,
    exists (select 1 from reviews r where r.booking_id = b.id and r.author_id = auth.uid()), b.created_at
  from bookings b where auth.uid() in (b.member_id, b.fellow_id)
  order by b.starts_at desc;
$$;

create or replace function public.my_conversations()
returns table (id uuid, role text, peer_id uuid, peer_name text, peer_photo text, unread int, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id,
    case when c.member_id = auth.uid() then 'member' else 'fellow' end,
    case when c.member_id = auth.uid() then c.fellow_id else c.member_id end,
    display_name(case when c.member_id = auth.uid() then c.fellow_id else c.member_id end),
    case when c.member_id = auth.uid() then (select photo_url from fellows where id = c.fellow_id) end,
    (select count(*) from messages m where m.conversation_id = c.id and m.read_at is null
       and m.sender_id is distinct from auth.uid() and m.sender_id is not null)::int,
    (select max(m.created_at) from messages m where m.conversation_id = c.id)
  from conversations c where auth.uid() in (c.member_id, c.fellow_id)
  order by 7 desc nulls last;
$$;

create or replace function public.send_message(p_peer uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare conv uuid; me uuid := auth.uid(); msg uuid;
begin
  if me is null then raise exception 'Sign in to send messages'; end if;
  if exists (select 1 from blocks where (blocker_id = p_peer and blocked_id = me) or (blocker_id = me and blocked_id = p_peer)) then
    raise exception 'You can''t message this person';
  end if;
  select id into conv from conversations
    where (member_id = me and fellow_id = p_peer) or (member_id = p_peer and fellow_id = me)
    order by (member_id = me) desc limit 1;
  if conv is null then
    if not is_member(me) then raise exception 'Membership is required to start a conversation'; end if;
    if not exists (select 1 from fellows where id = p_peer and approved and not hidden) then raise exception 'Fellow not found'; end if;
    insert into conversations (member_id, fellow_id) values (me, p_peer) returning id into conv;
  end if;
  insert into messages (conversation_id, sender_id, body, flagged)
  values (conv, me, p_body,
    p_body ~* '(venmo|cash ?app|zelle|paypal|whatsapp|telegram|\d{3}[\s.-]?\d{3}[\s.-]?\d{4})')
  returning id into msg;
  return msg;
end $$;

create or replace function public.mark_read(p_conversation uuid) returns void
language sql security definer set search_path = public as $$
  update messages m set read_at = now()
  where m.conversation_id = p_conversation and m.read_at is null and m.sender_id is distinct from auth.uid()
    and exists (select 1 from conversations c where c.id = p_conversation and auth.uid() in (c.member_id, c.fellow_id));
$$;

create or replace function public.respond_booking(p_booking uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update bookings set status = case when p_accept then 'confirmed'::booking_status else 'declined'::booking_status end
  where id = p_booking and fellow_id = auth.uid() and status = 'requested';
  if not found then raise exception 'This request can no longer be answered'; end if;
end $$;

create or replace function public.cancel_booking(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update bookings set status = 'cancelled'
  where id = p_booking and auth.uid() in (member_id, fellow_id) and status in ('requested', 'confirmed') and starts_at > now();
  if not found then raise exception 'This booking can''t be cancelled'; end if;
end $$;

create or replace function public.complete_booking(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update bookings set status = 'completed'
  where id = p_booking and auth.uid() in (member_id, fellow_id) and status = 'confirmed'
    and starts_at + make_interval(hours => hours) <= now();
  if not found then raise exception 'Sessions can be completed once they''ve ended'; end if;
end $$;

create or replace function public.upsert_my_listing(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in to create a listing'; end if;
  insert into fellows (id, about, photo_url, gallery, languages, interests, activities, meeting_types, rate_in_person, rate_online,
    min_hours, notice_hours, travel_miles, boundaries, available_days, start_hour, end_hour, hidden)
  values (auth.uid(), coalesce(p->>'about', ''), p->>'photo_url',
    coalesce(array(select jsonb_array_elements_text(p->'gallery')), '{}'),
    array(select jsonb_array_elements_text(p->'languages')),
    array(select jsonb_array_elements_text(p->'interests')),
    array(select jsonb_array_elements_text(p->'activities')),
    array(select jsonb_array_elements_text(p->'meeting_types'))::meeting_type[],
    (p->>'rate_in_person')::numeric, (p->>'rate_online')::numeric,
    (p->>'min_hours')::int, (p->>'notice_hours')::int, (p->>'travel_miles')::int, p->>'boundaries',
    array(select jsonb_array_elements_text(p->'available_days'))::int[], (p->>'start_hour')::int, (p->>'end_hour')::int,
    coalesce((p->>'hidden')::boolean, false))
  on conflict (id) do update set
    about = excluded.about, photo_url = excluded.photo_url, gallery = excluded.gallery, languages = excluded.languages,
    interests = excluded.interests, activities = excluded.activities, meeting_types = excluded.meeting_types,
    rate_in_person = excluded.rate_in_person, rate_online = excluded.rate_online, min_hours = excluded.min_hours,
    notice_hours = excluded.notice_hours, travel_miles = excluded.travel_miles, boundaries = excluded.boundaries,
    available_days = excluded.available_days, start_hour = excluded.start_hour, end_hour = excluded.end_hour,
    hidden = excluded.hidden, updated_at = now();
end $$;

create or replace function public.set_listing_hidden(p_hidden boolean) returns void
language sql security definer set search_path = public as $$
  update fellows set hidden = p_hidden, updated_at = now() where id = auth.uid();
$$;

create or replace function public.start_test_membership(p_plan membership_plan) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (select test_billing from app_settings) then raise exception 'Use checkout to start a membership'; end if;
  insert into memberships (user_id, plan, current_period_end)
  values (auth.uid(), p_plan, now() + case when p_plan = 'annual' then interval '1 year' else interval '1 month' end)
  on conflict (user_id) do update set plan = excluded.plan, current_period_end = excluded.current_period_end, cancel_at_period_end = false;
end $$;

create or replace function public.cancel_test_membership() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (select test_billing from app_settings) then raise exception 'Manage your membership in the billing portal'; end if;
  delete from memberships where user_id = auth.uid();
end $$;

create or replace function public.complete_test_verification() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (select test_billing from app_settings) then raise exception 'Verification runs through our ID partner'; end if;
  update profiles set verification = 'verified' where id = auth.uid();
end $$;

create or replace function public.admin_set_approval(p_fellow uuid, p_approved boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  update fellows set approved = p_approved, updated_at = now() where id = p_fellow;
end $$;

create or replace function public.admin_listings()
returns table (id uuid, display_name text, city text, approved boolean, hidden boolean, sample boolean, verified boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select f.id, display_name(f.id), p.city, f.approved, f.hidden, f.sample, p.verification = 'verified', f.created_at
  from fellows f join profiles p on p.id = f.id
  where is_admin(auth.uid()) order by f.approved, f.created_at desc;
$$;

revoke execute on function public.post_booking_event(bookings, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.before_booking_insert() from public, anon, authenticated;
revoke execute on function public.after_booking_change() from public, anon, authenticated;
revoke execute on function public.before_review_insert() from public, anon, authenticated;
revoke execute on function public.send_message(uuid, text), public.mark_read(uuid), public.respond_booking(uuid, boolean),
  public.cancel_booking(uuid), public.complete_booking(uuid), public.upsert_my_listing(jsonb), public.set_listing_hidden(boolean),
  public.start_test_membership(membership_plan), public.cancel_test_membership(), public.complete_test_verification(),
  public.admin_set_approval(uuid, boolean), public.admin_listings(), public.my_account(), public.my_bookings(), public.my_conversations()
  from public, anon;
grant execute on function public.send_message(uuid, text), public.mark_read(uuid), public.respond_booking(uuid, boolean),
  public.cancel_booking(uuid), public.complete_booking(uuid), public.upsert_my_listing(jsonb), public.set_listing_hidden(boolean),
  public.start_test_membership(membership_plan), public.cancel_test_membership(), public.complete_test_verification(),
  public.admin_set_approval(uuid, boolean), public.admin_listings(), public.my_account(), public.my_bookings(), public.my_conversations()
  to authenticated;

alter publication supabase_realtime add table public.messages;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fellow-photos', 'fellow-photos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;
create policy "fellows upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fellow-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fellows replace own photos" on storage.objects for update to authenticated
  using (bucket_id = 'fellow-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fellows delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'fellow-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

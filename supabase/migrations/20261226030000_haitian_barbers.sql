-- Haitian Barbers: barbers, their services, photos, hours and time off, and the appointments people book.
-- Everything is new and sits beside fittte's tables, so running this changes nothing for fittte. The few shared functions at the end
-- (suspend, delete account, who can see private details, reports) only gain what appointments need.
-- All reads and writes go through the functions below; the tables themselves are closed.

create extension if not exists btree_gist with schema extensions;

alter table public.profiles add column if not exists lang text not null default 'en' check (lang in ('en', 'ht', 'fr'));
alter table public.app_settings add column if not exists site_url text not null default 'https://www.fittte.com';

/* ───────── Tables ───────── */

create table public.barbers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- draft: still filling it in. submitted: waiting for the license check. changes: sent back with a note.
  -- approved: the $50 is due. live: in Barbers. paused: hidden by the barber. removed: taken down by an admin.
  status text not null default 'draft' check (status in ('draft', 'submitted', 'changes', 'approved', 'live', 'paused', 'removed')),
  shop_name text check (char_length(shop_name) <= 80),
  address text check (char_length(address) <= 160),
  city text check (char_length(city) <= 60),
  state text check (char_length(state) <= 40),
  lat double precision, lng double precision,
  timezone text not null default 'America/New_York',
  years int check (years between 0 and 70),
  cover_url text check (char_length(cover_url) <= 500),
  hours jsonb not null default '{}',
  instant boolean not null default true,
  notice_min int not null default 60 check (notice_min between 0 and 10080),
  advance_days int not null default 30 check (advance_days between 1 and 180),
  buffer_min int not null default 0 check (buffer_min between 0 and 120),
  cancel_hours int not null default 24 check (cancel_hours in (2, 6, 12, 24, 48)),
  live_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- What only the barber and the review team see, and the application fee.
create table private.barber_private (
  user_id uuid primary key references public.barbers (user_id) on delete cascade,
  full_name text, birthdate date, phone text, works text check (works in ('own', 'chair', 'employee')),
  license_number text, license_state text,
  submitted_at timestamptz, reviewed_at timestamptz, reviewed_by uuid, review_note text,
  fee_paid_at timestamptz, fee_session text, fee_live boolean, fee_amount int, fee_waived boolean not null default false,
  checkout_attempt uuid not null default gen_random_uuid(), checkout_session text
);
create table private.barber_reversed_fees (session_id text primary key, at timestamptz not null default now());

create table public.barber_services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.barbers (user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  category text not null check (category in ('haircuts', 'beard', 'lineups', 'designs', 'kids', 'locs', 'color', 'other')),
  price_cents int not null check (price_cents between 500 and 100000),
  minutes int not null check (minutes between 10 and 480 and minutes % 5 = 0),
  deposit_cents int not null default 0 check (deposit_cents = 0 or deposit_cents between 100 and price_cents),
  active boolean not null default true, sort int not null default 0, created_at timestamptz not null default now()
);
create index barber_services_user on public.barber_services (user_id, sort, created_at);

create table public.barber_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.barbers (user_id) on delete cascade,
  url text not null check (char_length(url) <= 500), caption text not null default '' check (char_length(caption) <= 120),
  created_at timestamptz not null default now()
);
create index barber_photos_user on public.barber_photos (user_id, created_at desc);

create table public.barber_time_off (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.barbers (user_id) on delete cascade,
  starts_at timestamptz not null, ends_at timestamptz not null, note text not null default '' check (char_length(note) <= 80),
  check (ends_at > starts_at)
);
create index barber_time_off_user on public.barber_time_off (user_id, ends_at);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid references public.profiles (id) on delete set null,
  client_id uuid references public.profiles (id) on delete set null,
  -- Kept so receipts and history still read right after an account is deleted. A walk-in only has a name.
  barber_name text not null, client_name text not null, walk_in boolean not null default false,
  starts_at timestamptz not null, ends_at timestamptz not null, timezone text not null,
  -- requested: waiting for the barber. held: the time is kept while the deposit is paid. confirmed: it's happening.
  status text not null check (status in ('requested', 'held', 'confirmed', 'completed', 'no_show', 'cancelled', 'declined')),
  services jsonb not null, price_cents int not null check (price_cents >= 0),
  deposit_cents int not null default 0 check (deposit_cents >= 0 and deposit_cents <= price_cents),
  -- none, due, paid, refund_due (the money still has to go back), refunded, kept.
  deposit text not null default 'none' check (deposit in ('none', 'due', 'paid', 'refund_due', 'refunded', 'kept')),
  hold_until timestamptz, payment_intent text, payment_live boolean, paid_at timestamptz,
  shop text not null default '', note text not null default '' check (char_length(note) <= 500), photo_url text check (char_length(photo_url) <= 500),
  cancel_hours int not null default 24, cancelled_by uuid, cancel_reason text check (char_length(cancel_reason) <= 200),
  reminded_at timestamptz, completed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_at > starts_at), check (client_id is null or client_id <> barber_id),
  -- Two people can never have the same chair at the same time, whatever else goes wrong.
  constraint appointments_no_overlap exclude using gist (barber_id with =, tstzrange(starts_at, ends_at) with &&) where (status in ('requested', 'held', 'confirmed'))
);
create index appointments_barber on public.appointments (barber_id, starts_at);
create index appointments_client on public.appointments (client_id, starts_at);

create table public.barber_reviews (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments (id) on delete cascade,
  barber_id uuid not null references public.barbers (user_id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null, author_name text not null,
  rating int not null check (rating between 1 and 5), body text not null default '' check (char_length(body) <= 1000),
  photo_url text check (char_length(photo_url) <= 500), created_at timestamptz not null default now()
);
create index barber_reviews_barber on public.barber_reviews (barber_id, created_at desc);

create table public.saved_barbers (
  user_id uuid not null references public.profiles (id) on delete cascade, barber_id uuid not null references public.barbers (user_id) on delete cascade,
  created_at timestamptz not null default now(), primary key (user_id, barber_id)
);

alter table public.reports add column if not exists appointment_id uuid references public.appointments (id) on delete set null;

do $$ declare t text; begin
  foreach t in array array['barbers', 'barber_services', 'barber_photos', 'barber_time_off', 'appointments', 'barber_reviews', 'saved_barbers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

/* ───────── Helpers ───────── */

/** The signed-in member, or an error they can act on. */
create function private.hb_me() returns uuid language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if public.is_suspended(auth.uid()) then raise exception 'This account is suspended'; end if;
  return auth.uid();
end $$;
create function private.hb_name(p uuid) returns text language sql stable security definer set search_path to '' as
$$ select coalesce(nullif(x.display_name, ''), nullif(x.first_name, ''), 'Member') from public.profiles x where x.id = p $$;

/** A photo must be one this member uploaded here. */
create function private.hb_photo(p_user uuid, p_url text) returns text language plpgsql immutable set search_path to '' as $$
begin
  if coalesce(p_url, '') = '' then return null; end if;
  if p_url !~ '^https://' or p_url !~ ('/storage/v1/object/public/photos/' || p_user::text || '/') then raise exception 'Upload the photo here first'; end if;
  return left(p_url, 500);
end $$;

/** Opening hours by day, checked: {"mon":{"from":"09:00","to":"18:00","breaks":[{"from":"13:00","to":"14:00"}]}}. */
create function private.hb_hours(p jsonb) returns jsonb language plpgsql immutable set search_path to '' as $$
declare out jsonb := '{}'; d text; h jsonb; b jsonb; br jsonb; re constant text := '^([01]\d|2[0-3]):[0-5]\d$|^24:00$';
begin
  foreach d in array array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] loop
    h := p -> d; continue when h is null or jsonb_typeof(h) <> 'object';
    if coalesce(h ->> 'from', '') !~ re or coalesce(h ->> 'to', '') !~ re or h ->> 'from' >= h ->> 'to' then raise exception 'Closing time has to be after opening time'; end if;
    br := '[]';
    if jsonb_typeof(h -> 'breaks') = 'array' then
      for b in select * from jsonb_array_elements(h -> 'breaks') limit 4 loop
        if coalesce(b ->> 'from', '') !~ re or coalesce(b ->> 'to', '') !~ re or b ->> 'from' >= b ->> 'to' or b ->> 'from' < h ->> 'from' or b ->> 'to' > h ->> 'to' then
          raise exception 'A break has to be inside your opening hours'; end if;
        br := br || jsonb_build_array(jsonb_build_object('from', b ->> 'from', 'to', b ->> 'to'));
      end loop;
    end if;
    out := out || jsonb_build_object(d, jsonb_build_object('from', h ->> 'from', 'to', h ->> 'to', 'breaks', br));
  end loop;
  return out;
end $$;

/** Whether something already sits in this time, counting the barber's gap between clients. An unpaid hold that ran out doesn't count. */
create function private.hb_busy(p_barber uuid, p_from timestamptz, p_to timestamptz, p_except uuid default null, p_gap int default 0) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.appointments a where a.barber_id = p_barber and a.id is distinct from p_except
      and (a.status in ('requested', 'confirmed') or (a.status = 'held' and a.hold_until > now()))
      and a.starts_at < p_to + make_interval(mins => p_gap) and a.ends_at > p_from - make_interval(mins => p_gap))
    or exists (select 1 from public.barber_time_off o where o.user_id = p_barber and o.starts_at < p_to and o.ends_at > p_from);
$$;

/** Every start that's really open, in quarter hours, soonest first. */
create function private.hb_slots(p_barber uuid, p_minutes int, p_from date, p_days int, p_except uuid default null, p_max int default 2000) returns setof timestamptz
language plpgsql stable security definer set search_path to '' as $$
declare b public.barbers; d date; h jsonb; t timestamptz; close_at timestamptz; e timestamptz; today date; n int := 0;
begin
  select * into b from public.barbers where user_id = p_barber;
  if not found or coalesce(p_minutes, 0) < 5 then return; end if;
  today := (now() at time zone b.timezone)::date;
  for i in 0 .. least(greatest(p_days, 1), 62) - 1 loop
    d := greatest(p_from, today) + i;
    exit when d > today + b.advance_days;
    h := b.hours -> to_char(d, 'dy'); continue when h is null;
    t := (d + (h ->> 'from')::time) at time zone b.timezone;
    close_at := case when h ->> 'to' = '24:00' then (d + 1)::timestamp at time zone b.timezone else (d + (h ->> 'to')::time) at time zone b.timezone end;
    loop
      e := t + make_interval(mins => p_minutes);
      exit when e > close_at;
      if t >= now() + make_interval(mins => b.notice_min)
        and not exists (select 1 from jsonb_array_elements(h -> 'breaks') x where (d + (x ->> 'from')::time) at time zone b.timezone < e and (d + (x ->> 'to')::time) at time zone b.timezone > t)
        and not private.hb_busy(p_barber, t, e, p_except, b.buffer_min) then
        return next t; n := n + 1;
        if n >= p_max then return; end if;
      end if;
      t := t + interval '15 minutes';
    end loop;
  end loop;
end $$;

/** What's still missing before an application can be sent. The app shows these by name. */
create function private.hb_missing(p_user uuid) returns text[] language sql stable security definer set search_path to '' as $$
  select array_remove(array[
    case when coalesce(trim(x.full_name), '') !~ '\S+\s+\S+' then 'full_name' end,
    case when x.birthdate is null or x.birthdate > (now() - interval '18 years')::date then 'birthdate' end,
    case when regexp_replace(coalesce(x.phone, ''), '\D', '', 'g') !~ '^1?\d{10}$' then 'phone' end,
    case when p.avatar_url is null then 'avatar' end,
    case when p.username is null then 'username' end,
    case when char_length(trim(p.bio)) < 20 then 'bio' end,
    case when cardinality(p.languages) = 0 then 'languages' end,
    case when x.works is null then 'works' end,
    case when coalesce(trim(b.shop_name), '') = '' then 'shop_name' end,
    case when coalesce(trim(b.address), '') = '' or b.lat is null or coalesce(b.city, '') = '' then 'address' end,
    case when char_length(coalesce(trim(x.license_number), '')) < 4 or coalesce(x.license_state, '') = '' then 'license' end,
    case when not exists (select 1 from public.barber_services s where s.user_id = p_user and s.active) then 'services' end,
    case when b.hours = '{}'::jsonb then 'hours' end,
    case when (select count(*) from public.barber_photos f where f.user_id = p_user) < 3 then 'photos' end], null)
  from public.barbers b join public.profiles p on p.id = b.user_id left join private.barber_private x on x.user_id = b.user_id where b.user_id = p_user;
$$;

/** A notification about an appointment: what happened | services | id | when. Emails and phone alerts read the same words. */
create function private.hb_tell(p_to uuid, p_actor uuid, p_what text, a public.appointments, p_cents int default null) returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_to is null then return; end if;
  insert into public.notifications (user_id, kind, actor_id, amount_cents, body)
  values (p_to, 'booking', p_actor, p_cents, p_what || '|' || (select string_agg(replace(x ->> 'name', '|', ' '), ', ') from jsonb_array_elements(a.services) x) || '|' || a.id || '|' || to_char(a.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || a.timezone);
end $$;

/** Goes live once it's approved and the fee is settled. */
create function private.hb_go_live(p_user uuid) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.barbers b set status = 'live', live_at = coalesce(live_at, now()), updated_at = now()
  from private.barber_private x where b.user_id = p_user and x.user_id = p_user and b.status = 'approved' and (x.fee_waived or x.fee_paid_at is not null);
  if not found then return false; end if;
  insert into public.notifications (user_id, kind, body) values (p_user, 'booking', 'live|||');
  return true;
end $$;

/* ───────── What everyone reads ───────── */

create function private.hb_card(b public.barbers, p_lat double precision, p_lng double precision) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', b.user_id, 'name', private.hb_name(b.user_id), 'username', p.username, 'avatar_url', p.avatar_url, 'status', b.status,
    'cover_url', coalesce(b.cover_url, (select f.url from public.barber_photos f where f.user_id = b.user_id order by f.created_at desc limit 1)),
    'shop_name', b.shop_name, 'address', b.address, 'city', b.city, 'state', b.state, 'lat', b.lat, 'lng', b.lng, 'timezone', b.timezone, 'years', b.years, 'languages', to_jsonb(p.languages),
    'instant', b.instant, 'cancel_hours', b.cancel_hours,
    'from_cents', (select min(s.price_cents) from public.barber_services s where s.user_id = b.user_id and s.active),
    'categories', coalesce((select jsonb_agg(distinct s.category) from public.barber_services s where s.user_id = b.user_id and s.active), '[]'),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.barber_reviews r where r.barber_id = b.user_id),
    'reviews', (select count(*) from public.barber_reviews r where r.barber_id = b.user_id),
    'miles', case when p_lat is null or b.lat is null then null else round((extensions.st_distance(extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
        extensions.st_setsrid(extensions.st_makepoint(b.lng, b.lat), 4326)::extensions.geography) / 1609.344)::numeric, 1) end,
    'next', case when b.status = 'live' then (select s from private.hb_slots(b.user_id, (select min(v.minutes) from public.barber_services v where v.user_id = b.user_id and v.active), current_date, 14, null, 1) s) end,
    'saved', exists (select 1 from public.saved_barbers v where v.user_id = auth.uid() and v.barber_id = b.user_id))
  from public.profiles p where p.id = b.user_id;
$$;

create function public.browse_barbers(p_lat double precision default null, p_lng double precision default null) returns setof jsonb language sql stable security definer set search_path to '' as $$
  select private.hb_card(b, p_lat, p_lng) from public.barbers b
  where b.status = 'live' and not public.is_suspended(b.user_id) and (auth.uid() is null or not public.blocked_between(auth.uid(), b.user_id)) limit 500;
$$;

create function public.barber_detail(p_who text) returns jsonb language sql stable security definer set search_path to '' as $$
  select private.hb_card(b, null, null) || jsonb_build_object('bio', p.bio, 'links', p.links, 'hours', b.hours, 'joined', b.created_at,
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'description', s.description, 'category', s.category, 'price_cents', s.price_cents, 'minutes', s.minutes,
        'deposit_cents', case when public.partner_can_be_paid(b.user_id) then s.deposit_cents else 0 end) order by s.sort, s.created_at) from public.barber_services s where s.user_id = b.user_id and s.active), '[]'),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'caption', f.caption) order by f.created_at desc) from (select * from public.barber_photos x where x.user_id = b.user_id order by x.created_at desc limit 60) f), '[]'),
    'review_list', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'rating', r.rating, 'body', r.body, 'photo_url', r.photo_url, 'author', r.author_name, 'created_at', r.created_at) order by r.created_at desc)
        from (select * from public.barber_reviews y where y.barber_id = b.user_id order by y.created_at desc limit 50) r), '[]'))
  from public.barbers b join public.profiles p on p.id = b.user_id
  where (p.username = lower(p_who) or p.id::text = p_who) and (b.status = 'live' or b.user_id = auth.uid() or public.is_admin(auth.uid()))
    and (not public.is_suspended(b.user_id) or public.is_admin(auth.uid())) and (auth.uid() is null or not public.blocked_between(auth.uid(), b.user_id));
$$;

/** Open starts for this much time. `p_except` frees the appointment being moved. */
create function public.open_times(p_barber uuid, p_minutes int, p_from date, p_days int default 7, p_except uuid default null) returns setof timestamptz language sql stable security definer set search_path to '' as $$
  select s from public.barbers b, private.hb_slots(b.user_id, p_minutes, p_from, least(p_days, 31),
      (select a.id from public.appointments a where a.id = p_except and auth.uid() in (a.client_id, a.barber_id))) s
  where b.user_id = p_barber and (b.status = 'live' or b.user_id = auth.uid()) and not public.is_suspended(b.user_id);
$$;

/* ───────── Booking ───────── */

create function private.hb_appointment(a public.appointments, p_me uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', a.id, 'side', case when a.barber_id = p_me then 'barber' else 'client' end, 'barber_id', a.barber_id, 'client_id', a.client_id, 'walk_in', a.walk_in,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'timezone', a.timezone, 'services', a.services, 'price_cents', a.price_cents, 'deposit_cents', a.deposit_cents, 'deposit', a.deposit, 'paid_at', a.paid_at,
    'status', case when a.status = 'held' and a.hold_until <= now() then 'cancelled' else a.status end, 'hold_until', a.hold_until,
    'shop', a.shop, 'note', a.note, 'photo_url', a.photo_url, 'cancel_hours', a.cancel_hours, 'cancel_reason', a.cancel_reason, 'cancelled_by_me', a.cancelled_by = p_me, 'created_at', a.created_at,
    'reviewed', exists (select 1 from public.barber_reviews r where r.appointment_id = a.id),
    'peer', case when a.walk_in then jsonb_build_object('id', '', 'name', a.client_name, 'username', null, 'avatar_url', null)
      else (select jsonb_build_object('id', coalesce(o.id::text, ''), 'name', case when a.barber_id = p_me then a.client_name else a.barber_name end, 'username', p.username, 'avatar_url', p.avatar_url)
        from (select case when a.barber_id = p_me then a.client_id else a.barber_id end id) o left join public.profiles p on p.id = o.id) end,
    'visits', case when a.barber_id = p_me and a.client_id is not null then (select count(*) from public.appointments v where v.barber_id = a.barber_id and v.client_id = a.client_id and v.status = 'completed') end);
$$;

create function public.my_appointments() returns setof jsonb language sql stable security definer set search_path to '' as $$
  select private.hb_appointment(a, auth.uid()) from public.appointments a where auth.uid() in (a.client_id, a.barber_id) and auth.uid() is not null order by a.starts_at desc limit 500;
$$;

/** One lock per barber, and unpaid holds that ran out are let go, before anything is written into their calendar. */
create function private.hb_lock(p_barber uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('chair:' || p_barber::text, 0));
  update public.appointments set status = 'cancelled', cancel_reason = 'The deposit wasn''t paid in time', deposit = 'none', updated_at = now() where barber_id = p_barber and status = 'held' and hold_until <= now();
end $$;

create function private.hb_pick(p_barber uuid, p_services uuid[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  if coalesce(cardinality(p_services), 0) not between 1 and 6 then raise exception 'Pick a service'; end if;
  select jsonb_build_object('n', count(*), 'minutes', sum(s.minutes), 'price', sum(s.price_cents), 'deposit', sum(s.deposit_cents),
    'list', jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'price_cents', s.price_cents, 'minutes', s.minutes) order by s.sort, s.created_at))
  into r from public.barber_services s where s.user_id = p_barber and s.active and s.id = any (p_services);
  if (r ->> 'n')::int <> (select count(distinct x) from unnest(p_services) x) then raise exception 'One of those services isn''t offered anymore. Pick again.'; end if;
  return r;
end $$;

create function public.book_barber(p_barber uuid, p_services uuid[], p_starts timestamptz, p_note text default '', p_photo text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); b public.barbers; k jsonb; a public.appointments; mins int; dep int; st text;
begin
  if me = p_barber then raise exception 'You can''t book yourself'; end if;
  select * into b from public.barbers where user_id = p_barber and status = 'live';
  if not found or public.is_suspended(p_barber) or public.blocked_between(me, p_barber) then raise exception 'This barber isn''t taking bookings right now'; end if;
  k := private.hb_pick(p_barber, p_services); mins := (k ->> 'minutes')::int;
  dep := case when public.partner_can_be_paid(p_barber) then (k ->> 'deposit')::int else 0 end;
  perform private.hb_lock(p_barber);
  if (select count(*) from public.appointments where client_id = me and barber_id = p_barber and starts_at > now() and status in ('requested', 'held', 'confirmed')) >= 3 then
    raise exception 'You already have 3 appointments coming up with this barber'; end if;
  if not exists (select 1 from private.hb_slots(p_barber, mins, (p_starts at time zone b.timezone)::date, 1) s where s = p_starts) then raise exception 'That time was just taken. Pick another one.'; end if;
  st := case when not b.instant then 'requested' when dep > 0 then 'held' else 'confirmed' end;
  insert into public.appointments (barber_id, client_id, barber_name, client_name, starts_at, ends_at, timezone, status, services, price_cents, deposit_cents, deposit, hold_until, shop, note, photo_url, cancel_hours)
  values (p_barber, me, private.hb_name(p_barber), private.hb_name(me), p_starts, p_starts + make_interval(mins => mins), b.timezone, st, k -> 'list', (k ->> 'price')::int, dep,
    case when dep > 0 then 'due' else 'none' end, case when st = 'held' then now() + interval '15 minutes' end,
    concat_ws(', ', nullif(b.shop_name, ''), nullif(b.address, ''), nullif(b.city, ''), nullif(b.state, '')), left(trim(coalesce(p_note, '')), 500), private.hb_photo(me, p_photo), b.cancel_hours)
  returning * into a;
  if st = 'requested' then perform private.hb_tell(p_barber, me, 'requested', a); elsif st = 'confirmed' then perform private.hb_tell(p_barber, me, 'booked', a); end if;
  return private.hb_appointment(a, me);
end $$;

/** Barber: accept, decline, complete, no_show, cancel. Client: cancel. Says whether money has to go back. */
create function public.respond_appointment(p_id uuid, p_action text, p_reason text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); a public.appointments; mine boolean; back boolean := false; other uuid;
begin
  select * into a from public.appointments where id = p_id and me in (client_id, barber_id);
  if not found then raise exception 'Appointment not found'; end if;
  if a.barber_id is not null then perform private.hb_lock(a.barber_id); end if;
  select * into a from public.appointments where id = p_id for update;
  mine := a.barber_id = me; other := case when mine then a.client_id else a.barber_id end;
  if p_action = 'accept' then
    if not mine or a.status <> 'requested' then raise exception 'This request can''t be accepted anymore'; end if;
    if a.starts_at <= now() then raise exception 'That time has already passed'; end if;
    if a.deposit = 'due' and public.partner_can_be_paid(me) then
      update public.appointments set status = 'held', hold_until = least(now() + interval '24 hours', starts_at), updated_at = now() where id = a.id returning * into a;
      perform private.hb_tell(other, me, 'accepted_deposit', a, a.deposit_cents);
    else
      update public.appointments set status = 'confirmed', deposit = 'none', deposit_cents = 0, updated_at = now() where id = a.id returning * into a;
      perform private.hb_tell(other, me, 'accepted', a);
    end if;
  elsif p_action = 'decline' then
    if not mine or a.status <> 'requested' then raise exception 'This request can''t be declined anymore'; end if;
    update public.appointments set status = 'declined', deposit = 'none', cancelled_by = me, cancel_reason = nullif(left(trim(coalesce(p_reason, '')), 200), ''), updated_at = now() where id = a.id returning * into a;
    perform private.hb_tell(other, me, 'declined', a);
  elsif p_action = 'cancel' then
    if a.status not in ('requested', 'held', 'confirmed') then raise exception 'This appointment can''t be cancelled anymore'; end if;
    if a.starts_at <= now() and not mine then raise exception 'This appointment has already started'; end if;
    -- The barber cancelling always gives the deposit back. A client gets it back up to the barber's limit.
    back := a.deposit = 'paid' and (mine or a.starts_at - make_interval(hours => a.cancel_hours) >= now());
    update public.appointments set status = 'cancelled', cancelled_by = me, cancel_reason = nullif(left(trim(coalesce(p_reason, '')), 200), ''), updated_at = now(),
      deposit = case when back then 'refund_due' when deposit = 'paid' then 'kept' else 'none' end where id = a.id returning * into a;
    perform private.hb_tell(other, me, 'cancelled', a, case when back or a.deposit = 'kept' then a.deposit_cents end);
  elsif p_action in ('complete', 'no_show') then
    if not mine then raise exception 'Only the barber can do that'; end if;
    if a.starts_at > now() then raise exception 'Wait until the appointment starts'; end if;
    if a.status not in ('confirmed', 'completed', 'no_show') or a.ends_at < now() - interval '3 days' then raise exception 'This appointment can''t be changed anymore'; end if;
    if p_action = 'complete' and a.status <> 'completed' then
      update public.appointments set status = 'completed', completed_at = now(), updated_at = now(), deposit = case when deposit = 'kept' then 'paid' else deposit end where id = a.id returning * into a;
      perform private.hb_tell(other, me, 'completed', a);
    elsif p_action = 'no_show' and a.status <> 'no_show' then
      if exists (select 1 from public.barber_reviews where appointment_id = a.id) then raise exception 'This client already left a review'; end if;
      update public.appointments set status = 'no_show', completed_at = null, updated_at = now(), deposit = case when deposit = 'paid' then 'kept' else deposit end where id = a.id returning * into a;
      perform private.hb_tell(other, me, 'no_show', a);
    end if;
  else raise exception 'Unknown action'; end if;
  return private.hb_appointment(a, me) || jsonb_build_object('refund', back);
end $$;

/** Same services, new time. Clients can move until the barber's cancelling limit; barbers any time, to any free moment. */
create function public.move_appointment(p_id uuid, p_starts timestamptz) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); a public.appointments; mine boolean; mins int; e timestamptz;
begin
  select * into a from public.appointments where id = p_id and me in (client_id, barber_id);
  if not found or a.barber_id is null then raise exception 'Appointment not found'; end if;
  perform private.hb_lock(a.barber_id);
  select * into a from public.appointments where id = p_id for update;
  mine := a.barber_id = me; mins := round(extract(epoch from a.ends_at - a.starts_at) / 60); e := p_starts + make_interval(mins => mins);
  if a.status not in ('requested', 'confirmed') then raise exception 'This appointment can''t be moved'; end if;
  if p_starts = a.starts_at then return private.hb_appointment(a, me); end if;
  if mine then
    if p_starts <= now() then raise exception 'Pick a time that hasn''t passed'; end if;
    if private.hb_busy(me, p_starts, e, a.id) then raise exception 'You already have something at that time'; end if;
  else
    if a.starts_at - make_interval(hours => a.cancel_hours) < now() then raise exception 'It''s too late to move this one here. Message your barber.'; end if;
    if not exists (select 1 from public.barbers where user_id = a.barber_id and status = 'live') then raise exception 'This barber isn''t taking bookings right now'; end if;
    if not exists (select 1 from private.hb_slots(a.barber_id, mins, (p_starts at time zone a.timezone)::date, 1, a.id) s where s = p_starts) then raise exception 'That time was just taken. Pick another one.'; end if;
  end if;
  update public.appointments set starts_at = p_starts, ends_at = e, reminded_at = null, updated_at = now() where id = a.id returning * into a;
  perform private.hb_tell(case when mine then a.client_id else a.barber_id end, me, 'moved', a);
  return private.hb_appointment(a, me);
end $$;

/** Someone who walked in or called. Only a name, and any free time. */
create function public.add_walk_in(p_name text, p_services uuid[], p_starts timestamptz) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); b public.barbers; k jsonb; a public.appointments; e timestamptz;
begin
  select * into b from public.barbers where user_id = me and status in ('live', 'paused');
  if not found then raise exception 'Your barber page isn''t live yet'; end if;
  k := private.hb_pick(me, p_services); e := p_starts + make_interval(mins => (k ->> 'minutes')::int);
  if p_starts < now() - interval '12 hours' or p_starts > now() + interval '180 days' then raise exception 'Pick a time in the next 6 months'; end if;
  perform private.hb_lock(me);
  if private.hb_busy(me, p_starts, e) then raise exception 'You already have something at that time'; end if;
  insert into public.appointments (barber_id, barber_name, client_name, walk_in, starts_at, ends_at, timezone, status, services, price_cents, shop)
  values (me, private.hb_name(me), coalesce(nullif(left(trim(coalesce(p_name, '')), 60), ''), 'Walk-in'), true, p_starts, e, b.timezone, 'confirmed', k -> 'list', (k ->> 'price')::int, coalesce(b.shop_name, '')) returning * into a;
  return private.hb_appointment(a, me);
end $$;

create function public.review_barber(p_id uuid, p_rating int, p_body text default '', p_photo text default null) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); a public.appointments;
begin
  select * into a from public.appointments where id = p_id and client_id = me;
  if not found or a.status <> 'completed' then raise exception 'You can leave a review after your appointment'; end if;
  if a.barber_id is null or not exists (select 1 from public.barbers where user_id = a.barber_id) then raise exception 'This barber deleted their account'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pick 1 to 5 stars'; end if;
  insert into public.barber_reviews (appointment_id, barber_id, author_id, author_name, rating, body, photo_url)
  values (a.id, a.barber_id, me, private.hb_name(me), p_rating, left(trim(coalesce(p_body, '')), 1000), private.hb_photo(me, p_photo));
  insert into public.notifications (user_id, kind, actor_id, body) values (a.barber_id, 'review', me, p_rating::text);
exception when unique_violation then raise exception 'You already reviewed this appointment';
end $$;

create function public.save_barber_mark(p_barber uuid, p_on boolean) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin
  if p_on then insert into public.saved_barbers (user_id, barber_id) values (me, p_barber) on conflict do nothing; else delete from public.saved_barbers where user_id = me and barber_id = p_barber; end if;
end $$;
create function public.saved_barber_list() returns setof jsonb language sql stable security definer set search_path to '' as $$
  select private.hb_card(b, null, null) from public.saved_barbers s join public.barbers b on b.user_id = s.barber_id where s.user_id = auth.uid() and b.status = 'live' and not public.is_suspended(b.user_id) order by s.created_at desc;
$$;

/* ───────── The barber's own page ───────── */

create function public.my_barber() returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(b) || jsonb_build_object('full_name', x.full_name, 'birthdate', x.birthdate, 'phone', x.phone, 'works', x.works, 'license_number', x.license_number, 'license_state', x.license_state,
    'submitted_at', x.submitted_at, 'review_note', x.review_note, 'fee_paid', x.fee_paid_at is not null, 'fee_waived', x.fee_waived, 'missing', to_jsonb(private.hb_missing(b.user_id)),
    'payouts', public.partner_can_be_paid(b.user_id),
    'services', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id' order by s.sort, s.created_at) from public.barber_services s where s.user_id = b.user_id), '[]'),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'caption', f.caption) order by f.created_at desc) from public.barber_photos f where f.user_id = b.user_id), '[]'),
    'time_off', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'note', o.note) order by o.starts_at) from public.barber_time_off o where o.user_id = b.user_id and o.ends_at > now() - interval '1 day'), '[]'))
  from public.barbers b left join private.barber_private x on x.user_id = b.user_id where b.user_id = auth.uid();
$$;

/** Saves only what's sent, so each part of the form saves on its own. Name, age and license are locked once they've been checked. */
create function public.save_barber(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); b public.barbers; tz text := p ->> 'timezone'; locked boolean;
begin
  insert into public.barbers (user_id) values (me) on conflict do nothing;
  insert into private.barber_private (user_id) values (me) on conflict do nothing;
  select * into b from public.barbers where user_id = me for update;
  if b.status = 'removed' then raise exception 'Your barber page was taken down. Contact us to get it back.'; end if;
  locked := b.status in ('approved', 'live', 'paused');
  if locked and p ?| array['full_name', 'birthdate', 'license_number', 'license_state'] then raise exception 'To change your name, birth date or license, contact us so we can check it again.'; end if;
  if tz is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then tz := null; end if;
  if p ? 'birthdate' and p ->> 'birthdate' <> '' and (p ->> 'birthdate')::date > (now() - interval '18 years')::date then raise exception 'You need to be 18 or older'; end if;
  update private.barber_private set
    full_name = case when p ? 'full_name' then left(trim(p ->> 'full_name'), 80) else full_name end,
    birthdate = case when p ? 'birthdate' then nullif(p ->> 'birthdate', '')::date else birthdate end,
    phone = case when p ? 'phone' then left(trim(p ->> 'phone'), 24) else phone end,
    works = case when p ? 'works' then nullif(p ->> 'works', '') else works end,
    license_number = case when p ? 'license_number' then upper(left(trim(p ->> 'license_number'), 30)) else license_number end,
    license_state = case when p ? 'license_state' then left(trim(p ->> 'license_state'), 40) else license_state end where user_id = me;
  update public.barbers set
    shop_name = case when p ? 'shop_name' then left(trim(p ->> 'shop_name'), 80) else shop_name end,
    address = case when p ? 'address' then left(trim(p ->> 'address'), 160) else address end,
    city = case when p ? 'city' then left(p ->> 'city', 60) else city end, state = case when p ? 'state' then left(p ->> 'state', 40) else state end,
    lat = case when p ? 'lat' then (p ->> 'lat')::float8 else lat end, lng = case when p ? 'lng' then (p ->> 'lng')::float8 else lng end,
    timezone = coalesce(tz, timezone), years = case when p ? 'years' then nullif(p ->> 'years', '')::int else years end,
    cover_url = case when p ? 'cover_url' then private.hb_photo(me, p ->> 'cover_url') else cover_url end,
    hours = case when p ? 'hours' then private.hb_hours(p -> 'hours') else hours end,
    instant = coalesce((p ->> 'instant')::boolean, instant), notice_min = coalesce((p ->> 'notice_min')::int, notice_min), advance_days = coalesce((p ->> 'advance_days')::int, advance_days),
    buffer_min = coalesce((p ->> 'buffer_min')::int, buffer_min), cancel_hours = coalesce((p ->> 'cancel_hours')::int, cancel_hours),
    -- Live pages can't be saved into a state people couldn't book.
    updated_at = now() where user_id = me returning * into b;
  if b.status in ('live', 'paused') and exists (select 1 from unnest(private.hb_missing(me)) m where m in ('shop_name', 'address', 'hours')) then raise exception 'Your page needs a shop, an address and opening hours'; end if;
  return public.my_barber();
end $$;

create function public.save_barber_service(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); sid uuid := nullif(p ->> 'id', '')::uuid; dep int := coalesce((p ->> 'deposit_cents')::int, 0); price int := (p ->> 'price_cents')::int;
begin
  if not exists (select 1 from public.barbers where user_id = me and status <> 'removed') then raise exception 'Start your application first'; end if;
  if coalesce(trim(p ->> 'name'), '') = '' then raise exception 'Give the service a name'; end if;
  if price is null or price not between 500 and 100000 then raise exception 'Prices are $5 to $1,000'; end if;
  if coalesce((p ->> 'minutes')::int, 0) not between 10 and 480 then raise exception 'Services take 10 minutes to 8 hours'; end if;
  if dep > 0 and not public.partner_can_be_paid(me) then raise exception 'Set up payouts first to take deposits'; end if;
  if dep > price then dep := price; end if;
  if sid is null then
    if (select count(*) from public.barber_services where user_id = me) >= 40 then raise exception 'You can have up to 40 services'; end if;
    insert into public.barber_services (user_id, name, description, category, price_cents, minutes, deposit_cents, active, sort)
    values (me, left(trim(p ->> 'name'), 60), left(trim(coalesce(p ->> 'description', '')), 300), coalesce(p ->> 'category', 'haircuts'), price, (p ->> 'minutes')::int, dep, coalesce((p ->> 'active')::boolean, true),
      (select coalesce(max(sort), 0) + 1 from public.barber_services where user_id = me)) returning id into sid;
  else
    update public.barber_services set name = left(trim(p ->> 'name'), 60), description = left(trim(coalesce(p ->> 'description', '')), 300), category = coalesce(p ->> 'category', category),
      price_cents = price, minutes = (p ->> 'minutes')::int, deposit_cents = dep, active = coalesce((p ->> 'active')::boolean, active) where id = sid and user_id = me;
    if not found then raise exception 'Service not found'; end if;
    perform private.hb_keep_one(me);
  end if;
  return sid;
end $$;
/** A live page always has something to book. */
create function private.hb_keep_one(p_user uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from public.barbers where user_id = p_user and status in ('live', 'paused')) and not exists (select 1 from public.barber_services where user_id = p_user and active) then raise exception 'Keep at least one service on your page'; end if;
end $$;
create function public.remove_barber_service(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin delete from public.barber_services where id = p_id and user_id = me; perform private.hb_keep_one(me); end $$;

create function public.add_barber_photo(p_url text, p_caption text default '') returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); r uuid;
begin
  if not exists (select 1 from public.barbers where user_id = me and status <> 'removed') then raise exception 'Start your application first'; end if;
  if (select count(*) from public.barber_photos where user_id = me) >= 60 then raise exception 'You can have up to 60 photos'; end if;
  insert into public.barber_photos (user_id, url, caption) values (me, private.hb_photo(me, p_url), left(trim(coalesce(p_caption, '')), 120)) returning id into r; return r;
end $$;
create function public.remove_barber_photo(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin delete from public.barber_photos where id = p_id and user_id = private.hb_me(); end $$;

create function public.add_time_off(p_from timestamptz, p_to timestamptz, p_note text default '') returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); r uuid;
begin
  if not exists (select 1 from public.barbers where user_id = me) then raise exception 'Start your application first'; end if;
  if p_to <= p_from or p_to < now() then raise exception 'The end has to be after the start'; end if;
  if p_to > p_from + interval '92 days' then raise exception 'Time off can be up to 3 months at once'; end if;
  perform private.hb_lock(me);
  if exists (select 1 from public.appointments a where a.barber_id = me and a.status in ('requested', 'held', 'confirmed') and a.starts_at < p_to and a.ends_at > p_from) then raise exception 'You have appointments then. Move or cancel them first.'; end if;
  insert into public.barber_time_off (user_id, starts_at, ends_at, note) values (me, p_from, p_to, left(trim(coalesce(p_note, '')), 80)) returning id into r; return r;
end $$;
create function public.remove_time_off(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin delete from public.barber_time_off where id = p_id and user_id = private.hb_me(); end $$;

create function public.submit_barber() returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); miss text[];
begin
  if not exists (select 1 from public.barbers where user_id = me and status in ('draft', 'changes')) then raise exception 'Your application was already sent'; end if;
  miss := private.hb_missing(me);
  if cardinality(miss) > 0 then return jsonb_build_object('sent', false, 'missing', to_jsonb(miss)); end if;
  update public.barbers set status = 'submitted', updated_at = now() where user_id = me;
  update private.barber_private set submitted_at = now(), review_note = null where user_id = me;
  insert into public.notifications (user_id, kind, actor_id, body) select p.id, 'booking', me, 'application|||' from public.profiles p where p.is_admin and p.id <> me;
  return jsonb_build_object('sent', true, 'missing', '[]'::jsonb);
end $$;

create function public.pause_barber(p_paused boolean) returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.barbers set status = case when p_paused then 'paused' else 'live' end, updated_at = now() where user_id = private.hb_me() and status = case when p_paused then 'live' else 'paused' end;
  if not found then raise exception 'Your barber page isn''t live yet'; end if;
end $$;

/** What the app needs to know about the signed-in person, on top of my_account(). */
create function public.hb_account() returns jsonb language sql stable security definer set search_path to '' as $$
  select public.my_account() || jsonb_build_object('lang', p.lang, 'barber', (select b.status from public.barbers b where b.user_id = p.id), 'saved', (select count(*) from public.saved_barbers s where s.user_id = p.id))
  from public.profiles p where p.id = auth.uid();
$$;
create function public.set_language(p_lang text) returns void language sql security definer set search_path to '' as $$ update public.profiles set lang = p_lang where id = auth.uid() and p_lang in ('en', 'ht', 'fr') $$;

/* ───────── Review team ───────── */

create function public.admin_barbers() returns setof jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return query select jsonb_build_object('id', b.user_id, 'name', private.hb_name(b.user_id), 'username', p.username, 'avatar_url', p.avatar_url, 'email', u.email, 'status', b.status, 'full_name', x.full_name, 'birthdate', x.birthdate, 'phone', x.phone, 'works', x.works,
      'shop', concat_ws(', ', nullif(b.shop_name, ''), nullif(b.address, ''), nullif(b.city, ''), nullif(b.state, '')), 'license_number', x.license_number, 'license_state', x.license_state, 'submitted_at', x.submitted_at, 'review_note', x.review_note,
      'fee_paid', x.fee_paid_at is not null, 'fee_live', x.fee_live, 'fee_waived', x.fee_waived, 'missing', cardinality(private.hb_missing(b.user_id)), 'payouts', public.partner_can_be_paid(b.user_id), 'updated_at', b.updated_at,
      'photos', coalesce((select jsonb_agg(f.url) from (select url from public.barber_photos y where y.user_id = b.user_id order by created_at desc limit 6) f), '[]'))
    from public.barbers b join public.profiles p on p.id = b.user_id join auth.users u on u.id = b.user_id left join private.barber_private x on x.user_id = b.user_id
    order by (b.status = 'submitted') desc, coalesce(x.submitted_at, b.updated_at) desc limit 300;
end $$;

/** approve, changes (with a note), waive, unlist, relist. */
create function public.admin_review_barber(p_user uuid, p_action text, p_note text default null) returns text language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); b public.barbers;
begin
  if not public.is_admin(me) then raise exception 'Admins only'; end if;
  select * into b from public.barbers where user_id = p_user for update;
  if not found then raise exception 'Application not found'; end if;
  if p_action = 'approve' then
    if b.status <> 'submitted' then raise exception 'This application isn''t waiting for a review'; end if;
    update public.barbers set status = 'approved', updated_at = now() where user_id = p_user;
    update private.barber_private set reviewed_at = now(), reviewed_by = me, review_note = null where user_id = p_user;
    if not private.hb_go_live(p_user) then insert into public.notifications (user_id, kind, body) values (p_user, 'booking', 'approved|||'); end if;
  elsif p_action = 'changes' then
    if b.status not in ('submitted', 'approved') then raise exception 'This application isn''t waiting for a review'; end if;
    if coalesce(trim(p_note), '') = '' then raise exception 'Say what they need to change'; end if;
    update public.barbers set status = 'changes', updated_at = now() where user_id = p_user;
    update private.barber_private set reviewed_at = now(), reviewed_by = me, review_note = left(trim(p_note), 500) where user_id = p_user;
    insert into public.notifications (user_id, kind, body) values (p_user, 'booking', 'changes|||');
  elsif p_action = 'waive' then
    update private.barber_private set fee_waived = true where user_id = p_user; perform private.hb_go_live(p_user);
  elsif p_action = 'unlist' then
    if b.status not in ('live', 'paused', 'approved') then raise exception 'This barber isn''t listed'; end if;
    update public.barbers set status = 'removed', updated_at = now() where user_id = p_user;
  elsif p_action = 'relist' then
    if b.status <> 'removed' then raise exception 'This barber is already listed'; end if;
    update public.barbers set status = 'approved', updated_at = now() where user_id = p_user; perform private.hb_go_live(p_user);
  else raise exception 'Unknown action'; end if;
  return (select status from public.barbers where user_id = p_user);
end $$;

create function public.admin_appointments() returns setof jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return query select jsonb_build_object('id', a.id, 'barber', a.barber_name, 'client', a.client_name, 'starts_at', a.starts_at, 'status', a.status, 'price_cents', a.price_cents, 'deposit_cents', a.deposit_cents, 'deposit', a.deposit,
    'paid_at', a.paid_at, 'payment_intent', a.payment_intent, 'live', a.payment_live, 'services', (select string_agg(x ->> 'name', ', ') from jsonb_array_elements(a.services) x))
    from public.appointments a where not a.walk_in order by a.starts_at desc limit 200;
end $$;

/* ───────── The website's server: money and the daily job ───────── */

create function public.server_appointment(p_secret text, p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select to_jsonb(a) || jsonb_build_object('title', (select string_agg(x ->> 'name', ', ') from jsonb_array_elements(a.services) x),
      'account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = a.barber_id), 'enabled', (select pa.charges_enabled from private.payout_accounts pa where pa.user_id = a.barber_id))
    from public.appointments a where a.id = p_id);
end $$;

/** confirmed: the deposit counts. again: this payment was already recorded. return: it can't be kept, so send it back. */
create function public.server_deposit_paid(p_secret text, p_id uuid, p_intent text, p_live boolean) returns text language plpgsql security definer set search_path to '' as $$
declare a public.appointments;
begin
  perform private.check_secret(p_secret);
  select * into a from public.appointments where id = p_id;
  if not found or a.barber_id is null then return 'return'; end if;
  perform pg_advisory_xact_lock(hashtextextended('chair:' || a.barber_id::text, 0));
  select * into a from public.appointments where id = p_id for update;
  if a.payment_intent = p_intent then return 'again'; end if;
  if a.payment_intent is not null or a.starts_at <= now() then return 'return'; end if;
  -- Paid a moment after the hold ran out: still theirs if nobody took the time.
  if not (a.status = 'held' or (a.status = 'cancelled' and a.cancelled_by is null)) or private.hb_busy(a.barber_id, a.starts_at, a.ends_at, a.id) then return 'return'; end if;
  update public.appointments set status = 'confirmed', deposit = 'paid', payment_intent = p_intent, payment_live = p_live, paid_at = now(), hold_until = null, cancel_reason = null, updated_at = now() where id = a.id returning * into a;
  perform private.hb_tell(a.barber_id, a.client_id, 'booked', a, a.deposit_cents); perform private.hb_tell(a.client_id, a.barber_id, 'confirmed', a, a.deposit_cents);
  return 'confirmed';
end $$;

/** The deposit went back to the client: from a cancellation, or refunded by hand in Stripe. */
create function public.server_deposit_refunded(p_secret text, p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare a public.appointments;
begin
  perform private.check_secret(p_secret);
  update public.appointments set deposit = 'refunded', updated_at = now() where id = p_id and deposit in ('paid', 'refund_due', 'kept') returning * into a;
  if found then perform private.hb_tell(a.client_id, null, 'refunded', a, a.deposit_cents); end if;
end $$;
create function public.server_refunds_due(p_secret text) returns setof uuid language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); return query select id from public.appointments where deposit = 'refund_due' and payment_intent is not null order by updated_at limit 50; end $$;

/** Once a day: lets go of what ran out, finishes what happened, and reminds everyone about the next day and a half. */
create function public.server_daily(p_secret text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a public.appointments; done int := 0; told int := 0; gone int;
begin
  perform private.check_secret(p_secret);
  update public.appointments set status = 'cancelled', deposit = 'none', updated_at = now(), cancel_reason = case when status = 'held' then 'The deposit wasn''t paid in time' else 'The barber didn''t answer in time' end
    where (status = 'held' and hold_until <= now()) or (status = 'requested' and starts_at <= now());
  get diagnostics gone = row_count;
  for a in update public.appointments set status = 'completed', completed_at = ends_at, updated_at = now() where status = 'confirmed' and ends_at < now() - interval '2 hours' returning * loop
    done := done + 1; perform private.hb_tell(a.client_id, a.barber_id, 'completed', a); end loop;
  for a in update public.appointments set reminded_at = now() where status = 'confirmed' and reminded_at is null and client_id is not null and starts_at between now() and now() + interval '36 hours' returning * loop
    told := told + 1; perform private.hb_tell(a.client_id, a.barber_id, 'reminder', a); end loop;
  return jsonb_build_object('let_go', gone, 'completed', done, 'reminded', told);
end $$;

/** The $50. Only an approved barber can pay it, and one unfinished checkout is reused instead of making another. */
create function public.server_barber_fee(p_secret text, p_user uuid, p_attempt uuid default null, p_session text default null, p_expired boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x private.barber_private; st text;
begin
  perform private.check_secret(p_secret);
  select status into st from public.barbers where user_id = p_user;
  select * into x from private.barber_private where user_id = p_user for update;
  if st is null or not found then return null; end if;
  if p_attempt = x.checkout_attempt then
    if p_expired then update private.barber_private set checkout_attempt = gen_random_uuid(), checkout_session = null where user_id = p_user returning * into x;
    elsif p_session is not null then update private.barber_private set checkout_session = p_session where user_id = p_user returning * into x; end if;
  end if;
  return jsonb_build_object('status', st, 'paid', x.fee_paid_at is not null or x.fee_waived, 'attempt', x.checkout_attempt, 'session', x.checkout_session, 'missing', to_jsonb(private.hb_missing(p_user)));
end $$;
create function public.server_barber_fee_paid(p_secret text, p_user uuid, p_session text, p_live boolean, p_amount int) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  if exists (select 1 from private.barber_reversed_fees where session_id = p_session) then return jsonb_build_object('live', false, 'again', true); end if;
  update private.barber_private set fee_paid_at = now(), fee_session = p_session, fee_live = p_live, fee_amount = p_amount where user_id = p_user and fee_paid_at is null;
  if not found then return jsonb_build_object('live', false, 'again', exists (select 1 from private.barber_private where user_id = p_user and fee_session = p_session)); end if;
  return jsonb_build_object('live', private.hb_go_live(p_user), 'again', false);
end $$;
/** Refunding the fee takes the page down. */
create function public.server_barber_fee_reversed(p_secret text, p_user uuid, p_session text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.barber_reversed_fees (session_id) values (p_session) on conflict do nothing;
  update private.barber_private set fee_paid_at = null, fee_session = null, fee_live = null, fee_amount = null, checkout_attempt = gen_random_uuid(), checkout_session = null where user_id = p_user and fee_session = p_session;
  if found then update public.barbers set status = 'approved', updated_at = now() where user_id = p_user and status in ('live', 'paused') and not (select fee_waived from private.barber_private where user_id = p_user); end if;
end $$;

/* ───────── Shared with fittte: only what appointments add ───────── */

do $$ declare d text; begin
  -- Someone you have an appointment with can see your private details, like someone you've booked before.
  d := pg_get_functiondef('public.can_see_private(uuid, uuid)'::regprocedure);
  d := replace(d, 'b.status in (''accepted'', ''paid'', ''completed'', ''disputed'', ''refunded'')))));', 'b.status in (''accepted'', ''paid'', ''completed'', ''disputed'', ''refunded'')))
      or exists (select 1 from public.appointments a where a.status in (''requested'', ''confirmed'', ''completed'') and p_viewer in (a.client_id, a.barber_id) and p_owner in (a.client_id, a.barber_id))));');
  if d not like '%public.appointments%' then raise exception 'can_see_private changed'; end if; execute d;

  d := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  d := replace(d, '  perform private.snapshot_member_bookings(me);', '  if exists (select 1 from public.appointments a where me in (a.client_id, a.barber_id) and (a.deposit = ''refund_due'' or (a.status in (''requested'', ''held'', ''confirmed'') and a.ends_at > now() and not a.walk_in))) then
    raise exception ''You have appointments coming up. Cancel them first, then delete your account.'';
  end if;
  perform private.snapshot_member_bookings(me);');
  if d not like '%public.appointments%' then raise exception 'delete_my_account changed'; end if; execute d;

  -- Suspending cancels what's ahead, tells the other person and sends deposits back.
  d := pg_get_functiondef('public.admin_suspend_member(uuid, text)'::regprocedure);
  d := replace(d, '  -- Signed out everywhere, and no way back in until restored.', '  perform private.hb_suspend(p_user, me);
  -- Signed out everywhere, and no way back in until restored.');
  if d not like '%hb_suspend%' then raise exception 'admin_suspend_member changed'; end if; execute d;

  d := pg_get_functiondef('public.admin_reports()'::regprocedure);
  d := replace(d, '''amount_cents'', b.amount_cents, ''status'', b.status) end)', '''amount_cents'', b.amount_cents, ''status'', b.status) end,
      ''appointment'', (select jsonb_build_object(''id'', a.id, ''services'', a.services, ''starts_at'', a.starts_at, ''price_cents'', a.price_cents, ''status'', a.status, ''deposit'', a.deposit) from public.appointments a where a.id = r.appointment_id))');
  if d not like '%public.appointments%' then raise exception 'admin_reports changed'; end if; execute d;

  d := pg_get_functiondef('public.send_dm(uuid, text)'::regprocedure);
  execute replace(d, 'That person isn''''t on fittte', 'That person isn''''t here anymore');

  -- The email and phone alert job calls whichever site is live.
  d := pg_get_functiondef('private.email_notification()'::regprocedure);
  if d like '%''https://www.fittte.com%' then d := regexp_replace(d, '''https://www\.fittte\.com', '(select site_url from public.app_settings limit 1) || ''', 'g'); execute d; end if;
end $$;

create function private.hb_suspend(p_user uuid, p_admin uuid) returns void language plpgsql security definer set search_path to '' as $$
declare a public.appointments;
begin
  for a in update public.appointments set status = 'cancelled', cancelled_by = p_admin, updated_at = now(), deposit = case when deposit = 'paid' then 'refund_due' else 'none' end
    where p_user in (client_id, barber_id) and status in ('requested', 'held', 'confirmed') and starts_at > now() returning * loop
    perform private.hb_tell(case when a.client_id = p_user then a.barber_id else a.client_id end, null, 'unavailable', a, case when a.deposit = 'refund_due' then a.deposit_cents end);
  end loop;
end $$;

alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username <> all (array['admin','api','bookings','categories','dashboard','explore','feed','help','legal','messages','notifications','p','partners','posts','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search','barbers','appointments','apply','book','pay','for-barbers','pricing','support','haitianbarbers','barber'])) not valid;

/* ───────── Who can call what ───────── */
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname like 'hb\_%') or (n.nspname = 'public' and p.proname in ('browse_barbers','barber_detail','open_times','my_appointments','book_barber','respond_appointment','move_appointment','add_walk_in','review_barber','save_barber_mark','saved_barber_list',
      'my_barber','save_barber','save_barber_service','remove_barber_service','add_barber_photo','remove_barber_photo','add_time_off','remove_time_off','submit_barber','pause_barber','hb_account','set_language','admin_barbers','admin_review_barber','admin_appointments',
      'server_appointment','server_deposit_paid','server_deposit_refunded','server_refunds_due','server_daily','server_barber_fee','server_barber_fee_paid','server_barber_fee_reversed')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'private' then continue; end if;
    if f.proname like 'server\_%' then execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname in ('browse_barbers', 'barber_detail', 'open_times') then execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    else execute format('grant execute on function %s to authenticated, service_role', f.sig); end if;
  end loop;
end $$;

/* ───────── Details the server needs: the member's language, and what payout setup can fill in ───────── */
do $$ declare d text; begin
  d := pg_get_functiondef('public.server_claim_notification_email(text, uuid)'::regprocedure);
  d := replace(d, 'return jsonb_build_object(', 'return jsonb_build_object(''lang'', (select p.lang from public.profiles p where p.id = n.user_id), ');
  if d not like '%p.lang%' then raise exception 'server_claim_notification_email changed'; end if; execute d;
  d := pg_get_functiondef('public.server_claim_notification_push(text, uuid)'::regprocedure);
  d := replace(d, 'return jsonb_build_object(', 'return jsonb_build_object(''lang'', (select p.lang from public.profiles p where p.id = n.user_id), ');
  if d not like '%p.lang%' then raise exception 'server_claim_notification_push changed'; end if; execute d;
end $$;
create function public.server_barber_personal(p_secret text, p_user uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('status', b.status, 'fullName', x.full_name, 'birthdate', x.birthdate, 'phone', x.phone, 'city', b.city, 'state', b.state)
    from public.barbers b left join private.barber_private x on x.user_id = b.user_id where b.user_id = p_user);
end $$;
revoke all on function public.server_barber_personal(text, uuid) from public, anon, authenticated;
grant execute on function public.server_barber_personal(text, uuid) to service_role;

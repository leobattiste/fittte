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


-- Barbers publish themselves: nine steps, the $50, two confirmations, live. Nobody reviews an application and we don't check identity or licenses.
-- New: where they work (shop, private studio, mobile), specialties, featured and ordered photos, service photos, same-day bookings, ways to pay, and rules for moving, lateness and missed visits.

/* ───────── Columns ───────── */
update public.barbers set status = 'draft' where status in ('submitted', 'changes', 'approved');
alter table public.barbers drop constraint barbers_status_check, add constraint barbers_status_check check (status in ('draft', 'live', 'paused', 'removed'));
alter table public.barbers
  drop column cover_url, -- the first featured photo is the cover now
  -- shop: anyone can see the address. studio: only people with a confirmed appointment. mobile: the barber goes to the client.
  add column place text check (place in ('shop', 'studio', 'mobile')),
  add column travel_miles int check (travel_miles between 1 and 100),
  add column directions text not null default '' check (char_length(directions) <= 300),
  add column specialties text[] not null default '{}' check (cardinality(specialties) <= 6),
  add column same_day boolean not null default true,
  add column pay_methods text[] not null default '{}' check (pay_methods <@ array['cash', 'card', 'applepay', 'cashapp', 'zelle', 'venmo']),
  add column deposit text not null default 'none' check (deposit in ('none', 'ten', 'full')),
  add column move_hours int not null default 24 check (move_hours in (2, 6, 12, 24, 48)),
  add column late_min int not null default 15 check (late_min in (5, 10, 15, 20, 30)),
  add column no_show text not null default 'keep' check (no_show in ('keep', 'refund'));
alter table private.barber_private
  add column home_city text, add column home_state text,
  -- When they pressed Publish, and what they agreed to. The page goes live once the fee is settled too.
  add column ready_at timestamptz, add column terms_at timestamptz, add column license_at timestamptz,
  drop column license_number, drop column license_state, drop column works, drop column submitted_at, drop column reviewed_at, drop column reviewed_by, drop column review_note;
alter table public.barber_photos add column sort int not null default 0, add column featured boolean not null default false;
alter table public.barber_services add column photo_url text check (char_length(photo_url) <= 500);
alter table public.appointments
  -- `shop` is the exact place, `area` what's shown until the appointment is confirmed.
  add column place text not null default 'shop' check (place in ('shop', 'studio', 'mobile')), add column area text not null default '', add column miles numeric, add column directions text not null default '',
  add column move_hours int not null default 24, add column late_min int not null default 15, add column no_show text not null default 'keep' check (no_show in ('keep', 'refund'));

/* ───────── What's missing, and going live ───────── */
create or replace function private.hb_missing(p_user uuid) returns text[] language sql stable security definer set search_path to '' as $$
  select array_remove(array[
    case when coalesce(trim(x.full_name), '') !~ '\S+\s+\S+' then 'full_name' end,
    case when x.birthdate is null or x.birthdate > (now() - interval '18 years')::date then 'birthdate' end,
    case when regexp_replace(coalesce(x.phone, ''), '\D', '', 'g') !~ '^1?\d{10}$' then 'phone' end,
    case when coalesce(x.home_city, '') = '' then 'home' end,
    case when cardinality(p.languages) = 0 then 'languages' end,
    case when p.avatar_url is null then 'avatar' end,
    case when p.username is null then 'username' end,
    case when char_length(trim(p.bio)) < 20 then 'bio' end,
    case when b.years is null then 'years' end,
    case when cardinality(b.specialties) = 0 then 'specialties' end,
    case when b.place is null then 'place' end,
    case when b.place = 'shop' and coalesce(trim(b.shop_name), '') = '' then 'shop_name' end,
    case when b.place in ('shop', 'studio') and (coalesce(trim(b.address), '') = '' or b.lat is null or coalesce(b.city, '') = '') then 'address' end,
    case when b.place = 'mobile' and (b.lat is null or coalesce(b.city, '') = '') then 'city' end,
    case when b.place = 'mobile' and b.travel_miles is null then 'travel' end,
    case when (select count(*) from public.barber_photos f where f.user_id = p_user) < 3 then 'photos' end,
    case when not exists (select 1 from public.barber_services s where s.user_id = p_user and s.active) then 'services' end,
    case when b.hours = '{}'::jsonb then 'hours' end,
    case when cardinality(b.pay_methods) = 0 then 'pay_methods' end], null)
  from public.barbers b join public.profiles p on p.id = b.user_id left join private.barber_private x on x.user_id = b.user_id where b.user_id = p_user;
$$;

/** Live as soon as they've pressed Publish, the fee is settled and nothing is missing. Admins hear about it, because nobody looked at it before. */
create or replace function private.hb_go_live(p_user uuid) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.barbers b set status = 'live', live_at = coalesce(live_at, now()), updated_at = now()
  from private.barber_private x where b.user_id = p_user and x.user_id = p_user and b.status = 'draft' and x.ready_at is not null and (x.fee_waived or x.fee_paid_at is not null) and cardinality(private.hb_missing(p_user)) = 0;
  if not found then return false; end if;
  insert into public.notifications (user_id, kind, body) values (p_user, 'booking', 'live|||');
  insert into public.notifications (user_id, kind, actor_id, body) select p.id, 'booking', p_user, 'new_barber|||' from public.profiles p where p.is_admin and p.id <> p_user;
  return true;
end $$;

drop function public.submit_barber();
/** The last step. Records what they agreed to, and goes live now if the fee is already settled. */
create function public.publish_barber(p_terms boolean, p_license boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); st text; miss text[];
begin
  select status into st from public.barbers where user_id = me for update;
  if st is null then raise exception 'Start your application first'; end if;
  if st = 'removed' then raise exception 'Your barber page was taken down. Contact us to get it back.'; end if;
  if st <> 'draft' then return jsonb_build_object('live', true, 'missing', '[]'::jsonb); end if;
  if p_terms is not true or p_license is not true then raise exception 'Accept the terms and confirm your license first'; end if;
  miss := private.hb_missing(me);
  if cardinality(miss) > 0 then return jsonb_build_object('live', false, 'missing', to_jsonb(miss)); end if;
  update private.barber_private set ready_at = now(), terms_at = now(), license_at = now() where user_id = me;
  return jsonb_build_object('live', private.hb_go_live(me), 'missing', '[]'::jsonb);
end $$;

/* ───────── Open times: same-day bookings can be off ───────── */
create or replace function private.hb_slots(p_barber uuid, p_minutes int, p_from date, p_days int, p_except uuid default null, p_max int default 2000) returns setof timestamptz
language plpgsql stable security definer set search_path to '' as $$
declare b public.barbers; d date; h jsonb; t timestamptz; close_at timestamptz; e timestamptz; today date; n int := 0;
begin
  select * into b from public.barbers where user_id = p_barber;
  if not found or coalesce(p_minutes, 0) < 5 then return; end if;
  today := (now() at time zone b.timezone)::date;
  for i in 0 .. least(greatest(p_days, 1), 62) - 1 loop
    d := greatest(p_from, today) + i;
    exit when d > today + b.advance_days;
    continue when d = today and not b.same_day;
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

/* ───────── What everyone reads ───────── */
create function private.hb_miles(a_lat double precision, a_lng double precision, b_lat double precision, b_lng double precision) returns numeric language sql immutable set search_path to '' as $$
  select round((extensions.st_distance(extensions.st_setsrid(extensions.st_makepoint(a_lng, a_lat), 4326)::extensions.geography, extensions.st_setsrid(extensions.st_makepoint(b_lng, b_lat), 4326)::extensions.geography) / 1609.344)::numeric, 1);
$$;
/** Only a shop's address and exact spot are public. A studio or a mobile barber's base may be their home, so those are rounded (about half a mile), distances included. */
create or replace function private.hb_card(b public.barbers, p_lat double precision, p_lng double precision) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', b.user_id, 'name', private.hb_name(b.user_id), 'username', p.username, 'avatar_url', p.avatar_url, 'status', b.status,
    'cover_url', (select f.url from public.barber_photos f where f.user_id = b.user_id order by f.featured desc, f.sort, f.created_at limit 1),
    'place', b.place, 'travel_miles', case when b.place = 'mobile' then b.travel_miles end, 'specialties', to_jsonb(b.specialties),
    'shop_name', nullif(b.shop_name, ''), 'address', case when b.place = 'shop' then b.address end, 'city', b.city, 'state', b.state, 'lat', g.lat, 'lng', g.lng, 'timezone', b.timezone, 'years', b.years, 'languages', to_jsonb(p.languages),
    'instant', b.instant, 'cancel_hours', b.cancel_hours,
    'from_cents', (select min(s.price_cents) from public.barber_services s where s.user_id = b.user_id and s.active),
    'categories', coalesce((select jsonb_agg(distinct s.category) from public.barber_services s where s.user_id = b.user_id and s.active), '[]'),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.barber_reviews r where r.barber_id = b.user_id),
    'reviews', (select count(*) from public.barber_reviews r where r.barber_id = b.user_id),
    'miles', case when p_lat is null or g.lat is null then null else private.hb_miles(p_lat, p_lng, g.lat, g.lng) end,
    'next', case when b.status = 'live' then (select s from private.hb_slots(b.user_id, (select min(v.minutes) from public.barber_services v where v.user_id = b.user_id and v.active), current_date, 14, null, 1) s) end,
    'saved', exists (select 1 from public.saved_barbers v where v.user_id = auth.uid() and v.barber_id = b.user_id))
  from public.profiles p, lateral (select case when b.place = 'shop' then b.lat else round(b.lat::numeric, 2)::double precision end lat, case when b.place = 'shop' then b.lng else round(b.lng::numeric, 2)::double precision end lng) g where p.id = b.user_id;
$$;

create or replace function public.barber_detail(p_who text) returns jsonb language sql stable security definer set search_path to '' as $$
  select private.hb_card(b, null, null) || jsonb_build_object('bio', p.bio, 'links', p.links, 'hours', b.hours, 'joined', b.created_at,
    'directions', case when b.place = 'shop' then b.directions else '' end, 'pay_methods', to_jsonb(b.pay_methods), 'move_hours', b.move_hours, 'late_min', b.late_min, 'no_show', b.no_show,
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'description', s.description, 'category', s.category, 'price_cents', s.price_cents, 'minutes', s.minutes, 'photo_url', s.photo_url,
        'deposit_cents', case when public.partner_can_be_paid(b.user_id) then s.deposit_cents else 0 end) order by s.sort, s.created_at) from public.barber_services s where s.user_id = b.user_id and s.active), '[]'),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'caption', f.caption, 'featured', f.featured) order by f.featured desc, f.sort, f.created_at) from (select * from public.barber_photos x where x.user_id = b.user_id order by x.featured desc, x.sort, x.created_at limit 60) f), '[]'),
    'review_list', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'rating', r.rating, 'body', r.body, 'photo_url', r.photo_url, 'author', r.author_name, 'created_at', r.created_at) order by r.created_at desc)
        from (select * from public.barber_reviews y where y.barber_id = b.user_id order by y.created_at desc limit 50) r), '[]'))
  from public.barbers b join public.profiles p on p.id = b.user_id
  where (p.username = lower(p_who) or p.id::text = p_who) and (b.status = 'live' or b.user_id = auth.uid() or public.is_admin(auth.uid()))
    and (not public.is_suspended(b.user_id) or public.is_admin(auth.uid())) and (auth.uid() is null or not public.blocked_between(auth.uid(), b.user_id));
$$;

/* ───────── Appointments ───────── */
/** The exact place shows to both once it's confirmed. Before that, a client sees a studio's area and a mobile barber sees the client's city and how far it is. */
create or replace function private.hb_appointment(a public.appointments, p_me uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', a.id, 'side', case when a.barber_id = p_me then 'barber' else 'client' end, 'barber_id', a.barber_id, 'client_id', a.client_id, 'walk_in', a.walk_in,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'timezone', a.timezone, 'services', a.services, 'price_cents', a.price_cents, 'deposit_cents', a.deposit_cents, 'deposit', a.deposit, 'paid_at', a.paid_at,
    'status', case when a.status = 'held' and a.hold_until <= now() then 'cancelled' else a.status end, 'hold_until', a.hold_until,
    'place', a.place, 'exact', g.exact, 'shop', case when g.exact then a.shop else a.area end, 'directions', case when g.exact then a.directions else '' end, 'miles', case when a.barber_id = p_me then a.miles end,
    'note', a.note, 'photo_url', a.photo_url, 'cancel_hours', a.cancel_hours, 'move_hours', a.move_hours, 'late_min', a.late_min, 'no_show', a.no_show, 'cancel_reason', a.cancel_reason, 'cancelled_by_me', a.cancelled_by = p_me, 'created_at', a.created_at,
    'reviewed', exists (select 1 from public.barber_reviews r where r.appointment_id = a.id),
    'peer', case when a.walk_in then jsonb_build_object('id', '', 'name', a.client_name, 'username', null, 'avatar_url', null)
      else (select jsonb_build_object('id', coalesce(o.id::text, ''), 'name', case when a.barber_id = p_me then a.client_name else a.barber_name end, 'username', p.username, 'avatar_url', p.avatar_url)
        from (select case when a.barber_id = p_me then a.client_id else a.barber_id end id) o left join public.profiles p on p.id = o.id) end,
    'visits', case when a.barber_id = p_me and a.client_id is not null then (select count(*) from public.appointments v where v.barber_id = a.barber_id and v.client_id = a.client_id and v.status = 'completed') end)
  from (select a.place = 'shop' or a.status in ('confirmed', 'completed', 'no_show') or (a.place = 'studio') = (a.barber_id is not distinct from p_me) exact) g;
$$;

drop function public.book_barber(uuid, uuid[], timestamptz, text, text);
/** A mobile barber also needs where to go: the client's address, and its spot to check it's inside the barber's area. */
create function public.book_barber(p_barber uuid, p_services uuid[], p_starts timestamptz, p_note text default '', p_photo text default null, p_address text default null, p_city text default null, p_lat double precision default null, p_lng double precision default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); b public.barbers; k jsonb; a public.appointments; mins int; dep int; st text; far numeric; spot text; near text;
begin
  if me = p_barber then raise exception 'You can''t book yourself'; end if;
  select * into b from public.barbers where user_id = p_barber and status = 'live';
  if not found or public.is_suspended(p_barber) or public.blocked_between(me, p_barber) then raise exception 'This barber isn''t taking bookings right now'; end if;
  if b.place = 'mobile' then
    if coalesce(trim(p_address), '') !~ '\d' or p_lat is null or p_lng is null then raise exception 'Add the address where you want your cut'; end if;
    -- From the rounded spot everyone sees, so trying addresses can't reveal where they live.
    far := private.hb_miles(round(b.lat::numeric, 2)::double precision, round(b.lng::numeric, 2)::double precision, p_lat, p_lng);
    if far > b.travel_miles then raise exception 'That address is outside the area this barber travels to'; end if;
    spot := left(trim(p_address), 200); near := coalesce(nullif(left(trim(p_city), 60), ''), b.city);
  else
    spot := concat_ws(', ', nullif(b.shop_name, ''), nullif(b.address, ''), nullif(b.city, ''), nullif(b.state, ''));
    near := case when b.place = 'shop' then spot else concat_ws(', ', nullif(b.shop_name, ''), nullif(b.city, ''), nullif(b.state, '')) end;
  end if;
  k := private.hb_pick(p_barber, p_services); mins := (k ->> 'minutes')::int;
  dep := case when public.partner_can_be_paid(p_barber) then (k ->> 'deposit')::int else 0 end;
  perform private.hb_lock(p_barber);
  if (select count(*) from public.appointments where client_id = me and barber_id = p_barber and starts_at > now() and status in ('requested', 'held', 'confirmed')) >= 3 then
    raise exception 'You already have 3 appointments coming up with this barber'; end if;
  if not exists (select 1 from private.hb_slots(p_barber, mins, (p_starts at time zone b.timezone)::date, 1) s where s = p_starts) then raise exception 'That time was just taken. Pick another one.'; end if;
  st := case when not b.instant then 'requested' when dep > 0 then 'held' else 'confirmed' end;
  insert into public.appointments (barber_id, client_id, barber_name, client_name, starts_at, ends_at, timezone, status, services, price_cents, deposit_cents, deposit, hold_until, place, shop, area, miles, directions, note, photo_url, cancel_hours, move_hours, late_min, no_show)
  values (p_barber, me, private.hb_name(p_barber), private.hb_name(me), p_starts, p_starts + make_interval(mins => mins), b.timezone, st, k -> 'list', (k ->> 'price')::int, dep,
    case when dep > 0 then 'due' else 'none' end, case when st = 'held' then now() + interval '15 minutes' end, b.place, spot, near, far, case when b.place = 'mobile' then '' else b.directions end,
    left(trim(coalesce(p_note, '')), 500), private.hb_photo(me, p_photo), b.cancel_hours, b.move_hours, b.late_min, b.no_show)
  returning * into a;
  if st = 'requested' then perform private.hb_tell(p_barber, me, 'requested', a); elsif st = 'confirmed' then perform private.hb_tell(p_barber, me, 'booked', a); end if;
  return private.hb_appointment(a, me);
end $$;

do $$ declare d text; begin
  -- Missed visits: only after the barber's waiting time, and the deposit follows their rule.
  d := pg_get_functiondef('public.respond_appointment(uuid, text, text)'::regprocedure);
  d := replace(d, 'then raise exception ''This client already left a review''; end if;', 'then raise exception ''This client already left a review''; end if;
      if now() < a.starts_at + make_interval(mins => a.late_min) then raise exception ''Give them the time you promised for being late first''; end if;
      back := a.deposit = ''paid'' and a.no_show = ''refund'';');
  d := replace(d, 'completed_at = null, updated_at = now(), deposit = case when deposit = ''paid'' then ''kept'' else deposit end', 'completed_at = null, updated_at = now(), deposit = case when back then ''refund_due'' when deposit = ''paid'' then ''kept'' else deposit end');
  if d not like '%a.late_min%' or d not like '%case when back then ''refund_due'' when deposit = ''paid'' then ''kept'' else deposit end%' then raise exception 'respond_appointment changed'; end if; execute d;
  -- Moving has its own limit now.
  d := pg_get_functiondef('public.move_appointment(uuid, timestamptz)'::regprocedure);
  d := replace(d, 'make_interval(hours => a.cancel_hours)', 'make_interval(hours => a.move_hours)');
  if d not like '%a.move_hours%' then raise exception 'move_appointment changed'; end if; execute d;
end $$;

/* ───────── The barber's own page ───────── */
create or replace function public.my_barber() returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(b) || jsonb_build_object('full_name', x.full_name, 'birthdate', x.birthdate, 'phone', x.phone, 'home_city', x.home_city, 'home_state', x.home_state,
    'ready', x.ready_at is not null, 'fee_paid', x.fee_paid_at is not null, 'fee_waived', x.fee_waived, 'missing', to_jsonb(private.hb_missing(b.user_id)),
    'payouts', public.partner_can_be_paid(b.user_id),
    'services', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id' order by s.sort, s.created_at) from public.barber_services s where s.user_id = b.user_id), '[]'),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'caption', f.caption, 'featured', f.featured) order by f.featured desc, f.sort, f.created_at) from public.barber_photos f where f.user_id = b.user_id), '[]'),
    'time_off', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'note', o.note) order by o.starts_at) from public.barber_time_off o where o.user_id = b.user_id and o.ends_at > now() - interval '1 day'), '[]'))
  from public.barbers b left join private.barber_private x on x.user_id = b.user_id where b.user_id = auth.uid();
$$;

/** Saves only what's sent, so each part saves on its own, any time, before and after the page is live. */
create or replace function public.save_barber(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); b public.barbers; tz text := p ->> 'timezone';
begin
  insert into public.barbers (user_id) values (me) on conflict do nothing;
  insert into private.barber_private (user_id) values (me) on conflict do nothing;
  select * into b from public.barbers where user_id = me for update;
  if b.status = 'removed' then raise exception 'Your barber page was taken down. Contact us to get it back.'; end if;
  if tz is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then tz := null; end if;
  if p ? 'birthdate' and p ->> 'birthdate' <> '' and (p ->> 'birthdate')::date > (now() - interval '18 years')::date then raise exception 'You need to be 18 or older'; end if;
  update private.barber_private set
    full_name = case when p ? 'full_name' then left(trim(p ->> 'full_name'), 80) else full_name end,
    birthdate = case when p ? 'birthdate' then nullif(p ->> 'birthdate', '')::date else birthdate end,
    phone = case when p ? 'phone' then left(trim(p ->> 'phone'), 24) else phone end,
    home_city = case when p ? 'home_city' then left(trim(p ->> 'home_city'), 60) else home_city end, home_state = case when p ? 'home_state' then left(p ->> 'home_state', 40) else home_state end where user_id = me;
  update public.barbers set
    place = case when p ? 'place' then p ->> 'place' else place end, travel_miles = case when p ? 'travel_miles' then nullif(p ->> 'travel_miles', '')::int else travel_miles end,
    shop_name = case when p ? 'shop_name' then left(trim(p ->> 'shop_name'), 80) else shop_name end,
    address = case when p ? 'address' then left(trim(p ->> 'address'), 160) else address end, directions = case when p ? 'directions' then left(trim(coalesce(p ->> 'directions', '')), 300) else directions end,
    city = case when p ? 'city' then left(p ->> 'city', 60) else city end, state = case when p ? 'state' then left(p ->> 'state', 40) else state end,
    lat = case when p ? 'lat' then (p ->> 'lat')::float8 else lat end, lng = case when p ? 'lng' then (p ->> 'lng')::float8 else lng end,
    timezone = coalesce(tz, timezone), years = case when p ? 'years' then nullif(p ->> 'years', '')::int else years end,
    specialties = case when p ? 'specialties' then array(select left(v, 20) from jsonb_array_elements_text(p -> 'specialties') v) else specialties end,
    pay_methods = case when p ? 'pay_methods' then array(select v from jsonb_array_elements_text(p -> 'pay_methods') v) else pay_methods end,
    hours = case when p ? 'hours' then private.hb_hours(p -> 'hours') else hours end, same_day = coalesce((p ->> 'same_day')::boolean, same_day),
    instant = coalesce((p ->> 'instant')::boolean, instant), notice_min = coalesce((p ->> 'notice_min')::int, notice_min), advance_days = coalesce((p ->> 'advance_days')::int, advance_days),
    buffer_min = coalesce((p ->> 'buffer_min')::int, buffer_min), cancel_hours = coalesce((p ->> 'cancel_hours')::int, cancel_hours), move_hours = coalesce((p ->> 'move_hours')::int, move_hours),
    late_min = coalesce((p ->> 'late_min')::int, late_min), no_show = coalesce(p ->> 'no_show', no_show), deposit = coalesce(p ->> 'deposit', deposit),
    updated_at = now() where user_id = me returning * into b;
  -- One choice for every service. A single service can still be set differently after.
  if p ? 'deposit' then update public.barber_services set deposit_cents = case b.deposit when 'full' then price_cents when 'ten' then least(1000, price_cents) else 0 end where user_id = me; end if;
  -- Live pages can't be saved into a state people couldn't book.
  if b.status in ('live', 'paused') and exists (select 1 from unnest(private.hb_missing(me)) m where m in ('place', 'shop_name', 'address', 'city', 'travel', 'hours')) then raise exception 'Your page needs a place, an address and opening hours'; end if;
  return public.my_barber();
end $$;

create or replace function public.save_barber_service(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); sid uuid := nullif(p ->> 'id', '')::uuid; dep int; price int := (p ->> 'price_cents')::int; rule text;
begin
  select deposit into rule from public.barbers where user_id = me and status <> 'removed';
  if not found then raise exception 'Start your application first'; end if;
  if coalesce(trim(p ->> 'name'), '') = '' then raise exception 'Give the service a name'; end if;
  if price is null or price not between 500 and 100000 then raise exception 'Prices are $5 to $1,000'; end if;
  if coalesce((p ->> 'minutes')::int, 0) not between 10 and 480 then raise exception 'Services take 10 minutes to 8 hours'; end if;
  -- A deposit can be chosen before payouts are ready; clients are only asked for it once they are.
  dep := least(price, coalesce((p ->> 'deposit_cents')::int, case rule when 'full' then price when 'ten' then 1000 else 0 end));
  if sid is null then
    if (select count(*) from public.barber_services where user_id = me) >= 40 then raise exception 'You can have up to 40 services'; end if;
    insert into public.barber_services (user_id, name, description, category, price_cents, minutes, deposit_cents, photo_url, active, sort)
    values (me, left(trim(p ->> 'name'), 60), left(trim(coalesce(p ->> 'description', '')), 300), coalesce(p ->> 'category', 'haircuts'), price, (p ->> 'minutes')::int, dep, private.hb_photo(me, p ->> 'photo_url'), coalesce((p ->> 'active')::boolean, true),
      (select coalesce(max(sort), 0) + 1 from public.barber_services where user_id = me)) returning id into sid;
  else
    update public.barber_services set name = left(trim(p ->> 'name'), 60), description = left(trim(coalesce(p ->> 'description', '')), 300), category = coalesce(p ->> 'category', category),
      price_cents = price, minutes = (p ->> 'minutes')::int, deposit_cents = dep, photo_url = case when p ? 'photo_url' then private.hb_photo(me, p ->> 'photo_url') else photo_url end, active = coalesce((p ->> 'active')::boolean, active) where id = sid and user_id = me;
    if not found then raise exception 'Service not found'; end if;
    perform private.hb_keep_one(me);
  end if;
  return sid;
end $$;

create or replace function public.add_barber_photo(p_url text, p_caption text default '') returns uuid language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); r uuid;
begin
  if not exists (select 1 from public.barbers where user_id = me and status <> 'removed') then raise exception 'Start your application first'; end if;
  if (select count(*) from public.barber_photos where user_id = me) >= 60 then raise exception 'You can have up to 60 photos'; end if;
  insert into public.barber_photos (user_id, url, caption, sort) values (me, private.hb_photo(me, p_url), left(trim(coalesce(p_caption, '')), 120), (select coalesce(max(sort), 0) + 1 from public.barber_photos where user_id = me)) returning id into r; return r;
end $$;
create function public.save_barber_photo(p_id uuid, p_caption text default null, p_featured boolean default null) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin
  if p_featured and (select count(*) from public.barber_photos where user_id = me and featured and id <> p_id) >= 6 then raise exception 'You can feature up to 6 photos'; end if;
  update public.barber_photos set caption = coalesce(left(trim(p_caption), 120), caption), featured = coalesce(p_featured, featured) where id = p_id and user_id = me;
end $$;
/** The whole list in its new order. */
create function public.order_barber_photos(p_ids uuid[]) returns void language plpgsql security definer set search_path to '' as $$
begin update public.barber_photos f set sort = o.n from unnest(p_ids) with ordinality o(id, n) where f.id = o.id and f.user_id = private.hb_me(); end $$;

/* ───────── Admin: nothing to approve, only to waive, take down or put back ───────── */
create or replace function public.admin_barbers() returns setof jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return query select jsonb_build_object('id', b.user_id, 'name', private.hb_name(b.user_id), 'username', p.username, 'avatar_url', p.avatar_url, 'email', u.email, 'status', b.status, 'full_name', x.full_name, 'birthdate', x.birthdate, 'phone', x.phone,
      'place', b.place, 'travel_miles', b.travel_miles, 'shop', concat_ws(', ', nullif(b.shop_name, ''), nullif(b.address, ''), nullif(b.city, ''), nullif(b.state, '')), 'license_at', x.license_at, 'live_at', b.live_at,
      'fee_paid', x.fee_paid_at is not null, 'fee_live', x.fee_live, 'fee_waived', x.fee_waived, 'missing', cardinality(private.hb_missing(b.user_id)), 'payouts', public.partner_can_be_paid(b.user_id), 'updated_at', b.updated_at,
      'photos', coalesce((select jsonb_agg(f.url) from (select url from public.barber_photos y where y.user_id = b.user_id order by featured desc, sort, created_at limit 6) f), '[]'))
    from public.barbers b join public.profiles p on p.id = b.user_id join auth.users u on u.id = b.user_id left join private.barber_private x on x.user_id = b.user_id
    order by coalesce(b.live_at, b.updated_at) desc limit 300;
end $$;
drop function public.admin_review_barber(uuid, text, text);
create function public.admin_manage_barber(p_user uuid, p_action text) returns text language plpgsql security definer set search_path to '' as $$
declare st text;
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  select status into st from public.barbers where user_id = p_user for update;
  if not found then raise exception 'Barber not found'; end if;
  if p_action = 'waive' then
    update private.barber_private set fee_waived = true where user_id = p_user; perform private.hb_go_live(p_user);
  elsif p_action = 'unlist' then
    if st not in ('live', 'paused') then raise exception 'This barber isn''t listed'; end if;
    update public.barbers set status = 'removed', updated_at = now() where user_id = p_user;
  elsif p_action = 'relist' then
    if st <> 'removed' then raise exception 'This barber is already listed'; end if;
    update public.barbers set status = 'draft', updated_at = now() where user_id = p_user; perform private.hb_go_live(p_user);
  else raise exception 'Unknown action'; end if;
  return (select status from public.barbers where user_id = p_user);
end $$;

/* ───────── The fee: due once everything is filled in and they've pressed Publish ───────── */
create or replace function public.server_barber_fee(p_secret text, p_user uuid, p_attempt uuid default null, p_session text default null, p_expired boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x private.barber_private; st text; miss text[];
begin
  perform private.check_secret(p_secret);
  select status into st from public.barbers where user_id = p_user;
  select * into x from private.barber_private where user_id = p_user for update;
  if st is null or not found then return null; end if;
  if p_attempt = x.checkout_attempt then
    if p_expired then update private.barber_private set checkout_attempt = gen_random_uuid(), checkout_session = null where user_id = p_user returning * into x;
    elsif p_session is not null then update private.barber_private set checkout_session = p_session where user_id = p_user returning * into x; end if;
  end if;
  miss := private.hb_missing(p_user);
  return jsonb_build_object('status', st, 'ready', st = 'draft' and x.ready_at is not null and cardinality(miss) = 0, 'paid', x.fee_paid_at is not null or x.fee_waived, 'attempt', x.checkout_attempt, 'session', x.checkout_session, 'missing', to_jsonb(miss));
end $$;
create or replace function public.server_barber_fee_reversed(p_secret text, p_user uuid, p_session text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.barber_reversed_fees (session_id) values (p_session) on conflict do nothing;
  update private.barber_private set fee_paid_at = null, fee_session = null, fee_live = null, fee_amount = null, ready_at = null, checkout_attempt = gen_random_uuid(), checkout_session = null where user_id = p_user and fee_session = p_session;
  if found then update public.barbers set status = 'draft', updated_at = now() where user_id = p_user and status in ('live', 'paused') and not (select fee_waived from private.barber_private where user_id = p_user); end if;
end $$;

/* ───────── Who can call what ───────── */
revoke all on function private.hb_miles(double precision, double precision, double precision, double precision) from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('publish_barber', 'book_barber', 'save_barber_photo', 'order_barber_photos', 'admin_manage_barber') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

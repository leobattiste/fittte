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


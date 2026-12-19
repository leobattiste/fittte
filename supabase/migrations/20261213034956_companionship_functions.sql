-- Applied to production as migration 20261213034956 "companionship_functions" (exported from supabase_migrations.schema_migrations).
create or replace function public.companion_card(c public.companions, p_lat double precision default null, p_lng double precision default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'user_id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url, 'bio', p.bio,
    'college', case when v.ok then p.college end, 'major', case when v.ok then p.major end,
    'languages', case when v.ok then to_jsonb(p.languages) else '[]'::jsonb end,
    'status', c.status, 'rates', jsonb_build_object('in_person', c.rate_in_person, 'video', c.rate_video, 'audio', c.rate_audio),
    'recurring', c.recurring, 'availability', c.availability, 'city', c.city, 'state', c.state, 'lat', c.lat, 'lng', c.lng, 'radius_miles', c.radius_miles,
    'activities', coalesce((select jsonb_agg(a.activity order by a.activity) from public.companion_activities a where a.user_id = c.user_id), '[]'::jsonb),
    'distance_miles', case when p_lat is null or c.lat is null then null
      else round((extensions.st_distance(extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
        extensions.st_setsrid(extensions.st_makepoint(c.lng, c.lat), 4326)::extensions.geography) / 1609.344)::numeric, 1) end,
    'rating', (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.student_id = c.user_id),
    'reviews', (select count(*) from public.reviews r where r.student_id = c.user_id),
    'jobs', (select count(*) from public.bookings b where b.student_id = c.user_id and b.status = 'completed'),
    'joined', c.created_at)
  from public.profiles p, lateral (select public.can_see_private(auth.uid(), p.id) ok) v
  where p.id = c.user_id;
$$;

create or replace function public.browse_companions(p_lat double precision default null, p_lng double precision default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(public.companion_card(c, p_lat, p_lng) order by c.updated_at desc), '[]'::jsonb)
  from public.companions c
  where c.status = 'active' and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$$;

create or replace function public.companion_detail(p_user uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select public.companion_card(c) || jsonb_build_object('review_list', coalesce((select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'created_at', r.created_at,
      'author', (select coalesce(nullif(p.display_name,''), p.first_name) from public.profiles p where p.id = r.author_id)) order by r.created_at desc)
      from (select * from public.reviews r2 where r2.student_id = c.user_id order by r2.created_at desc limit 20) r), '[]'::jsonb))
  from public.companions c
  where c.user_id = p_user and (c.status = 'active' or c.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$$;

create or replace function public.save_companion(p jsonb, p_activities text[]) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); st text := coalesce(p->>'status', 'draft');
begin
  if me is null or not public.is_student(me) then raise exception 'Verify your school email first'; end if;
  if st not in ('draft','active','paused') then raise exception 'Unknown status'; end if;
  if exists (select 1 from unnest(coalesce(p_activities, '{}')) a where a not in (select name from public.activities)) then raise exception 'Pick activities from the list'; end if;
  if st = 'active' and cardinality(coalesce(p_activities, '{}')) = 0 then raise exception 'Pick at least one activity'; end if;
  insert into public.companions as c (user_id, status, rate_in_person, rate_video, rate_audio, recurring, availability, city, state, lat, lng, radius_miles, updated_at)
  values (me, st, (p->>'rate_in_person')::int, (p->>'rate_video')::int, (p->>'rate_audio')::int, coalesce((p->>'recurring')::boolean, true),
    coalesce(p->'availability', '{"days":[],"hours":{},"note":""}'), left(p->>'city', 60), left(p->>'state', 40), (p->>'lat')::float8, (p->>'lng')::float8,
    coalesce((p->>'radius_miles')::int, 10), now())
  on conflict (user_id) do update set status = excluded.status, rate_in_person = excluded.rate_in_person, rate_video = excluded.rate_video,
    rate_audio = excluded.rate_audio, recurring = excluded.recurring, availability = excluded.availability, city = excluded.city, state = excluded.state,
    lat = excluded.lat, lng = excluded.lng, radius_miles = excluded.radius_miles, updated_at = now();
  delete from public.companion_activities where user_id = me;
  insert into public.companion_activities (user_id, activity) select me, a from unnest(coalesce(p_activities, '{}')) a on conflict do nothing;
end $$;

create or replace function public.set_companion_status(p_status text) returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_status not in ('active','paused') then raise exception 'Unknown status'; end if;
  if p_status = 'active' and not exists (select 1 from public.companion_activities where user_id = auth.uid()) then raise exception 'Pick at least one activity first'; end if;
  update public.companions set status = p_status, updated_at = now() where user_id = auth.uid();
  if not found then raise exception 'Set up your companion profile first'; end if;
end $$;

create or replace function public.request_companion_booking(p_student uuid, p_activity text, p_method text, p_starts timestamptz, p_hours numeric,
  p_location text, p_note text, p_weekly boolean default false) returns uuid language plpgsql security definer set search_path to '' as $$
declare c public.companions; rate int; sid uuid; bid uuid; hrs numeric := greatest(least(coalesce(p_hours, 1), 12), 0.5);
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  select * into c from public.companions where user_id = p_student and status = 'active';
  if not found then raise exception 'This student isn''t taking bookings right now'; end if;
  if p_student = auth.uid() then raise exception 'You can''t book yourself'; end if;
  if public.blocked_between(auth.uid(), p_student) then raise exception 'You can''t book this student'; end if;
  if not exists (select 1 from public.companion_activities where user_id = p_student and activity = p_activity) then raise exception 'Pick one of their activities'; end if;
  rate := case p_method when 'in_person' then c.rate_in_person when 'video' then c.rate_video when 'audio' then c.rate_audio end;
  if rate is null then raise exception 'They don''t offer that meeting method'; end if;
  if p_starts < now() + interval '1 hour' then raise exception 'Pick a time at least an hour from now'; end if;
  if p_weekly and not c.recurring then raise exception 'This student only takes one-time bookings'; end if;
  if p_weekly then
    insert into public.booking_series (client_id, student_id, activity, method, first_starts_at, hours, rate_cents, location, note)
    values (auth.uid(), p_student, p_activity, p_method, p_starts, hrs, rate, left(nullif(trim(p_location), ''), 200), left(coalesce(p_note, ''), 1000))
    returning id into sid;
  end if;
  insert into public.bookings (client_id, student_id, series_id, activity, method, starts_at, hours, rate_cents, amount_cents, location, note)
  values (auth.uid(), p_student, sid, p_activity, p_method, p_starts, hrs, rate, greatest(round(rate * hrs), 500),
    left(nullif(trim(p_location), ''), 200), left(coalesce(p_note, ''), 1000))
  returning id into bid;
  return bid;
end $$;

create or replace function public.respond_companion_booking(p_booking uuid, p_action text) returns void language plpgsql security definer set search_path to '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_action in ('accept','decline') then
    if b.student_id <> auth.uid() or b.status <> 'requested' then raise exception 'You can''t do that'; end if;
    update public.bookings set status = case when p_action = 'accept' then 'accepted' else 'declined' end, updated_at = now() where id = b.id;
    if b.series_id is not null then
      update public.booking_series set status = case when p_action = 'accept' then 'active' else 'ended' end,
        ended_at = case when p_action = 'decline' then now() end, ended_by = case when p_action = 'decline' then auth.uid() end
      where id = b.series_id and status = 'requested';
    end if;
  elsif p_action = 'cancel' then
    if auth.uid() not in (b.client_id, b.student_id) or b.status not in ('requested','accepted') then raise exception 'You can''t cancel this booking'; end if;
    update public.bookings set status = 'cancelled', updated_at = now() where id = b.id;
  else raise exception 'Unknown action'; end if;
end $$;

create or replace function public.stop_series(p_series uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.booking_series set status = 'ended', ended_at = now(), ended_by = auth.uid()
  where id = p_series and auth.uid() in (client_id, student_id) and status <> 'ended';
  if not found then raise exception 'This series has already ended'; end if;
  update public.bookings set status = 'cancelled', updated_at = now() where series_id = p_series and status in ('requested','accepted') and starts_at > now();
end $$;

create or replace function public.my_bookings() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'series_id', b.series_id, 'series_status', s.status, 'activity', b.activity, 'method', b.method,
    'client_id', b.client_id, 'student_id', b.student_id, 'starts_at', b.starts_at, 'hours', b.hours, 'rate_cents', b.rate_cents, 'location', b.location,
    'note', b.note, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents, 'status', b.status, 'created_at', b.created_at, 'charge_error', b.charge_error,
    'card_saved', exists(select 1 from private.series_payment sp where sp.series_id = b.series_id),
    'reviewed', exists(select 1 from public.reviews r where r.booking_id = b.id),
    'peer', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url)
             from public.profiles p where p.id = case when b.client_id = auth.uid() then b.student_id else b.client_id end))
    order by b.starts_at desc), '[]'::jsonb)
  from public.bookings b left join public.booking_series s on s.id = b.series_id
  where auth.uid() in (b.client_id, b.student_id);
$$;

create or replace function public.leave_review(p_booking uuid, p_rating integer, p_body text) returns void language plpgsql security definer set search_path to '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking;
  if not found or b.client_id <> auth.uid() or b.status <> 'completed' then raise exception 'You can review a booking after it''s completed'; end if;
  insert into public.reviews (booking_id, author_id, student_id, rating, body) values (b.id, auth.uid(), b.student_id, p_rating, left(coalesce(p_body, ''), 1000));
end $$;

create or replace function public.server_booking(p_secret text, p_booking uuid) returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('id', b.id, 'client_id', b.client_id, 'student_id', b.student_id, 'status', b.status, 'amount_cents', b.amount_cents,
    'fee_cents', b.fee_cents, 'title', b.activity, 'series_id', b.series_id, 'payment_intent', b.stripe_payment_intent, 'transfer_id', b.transfer_id,
    'student_account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = b.student_id),
    'student_enabled', (select pa.charges_enabled from private.payout_accounts pa where pa.user_id = b.student_id))
    from public.bookings b where b.id = p_booking);
end $$;

create or replace function public.server_set_booking(p_secret text, p_booking uuid, p_status text, p_payment_intent text default null, p_session text default null,
  p_transfer text default null, p_charge_error text default null) returns void language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  perform private.check_secret(p_secret);
  if p_status not in ('accepted','paid','completed','refunded','disputed','cancelled') then raise exception 'bad status'; end if;
  update public.bookings set status = p_status, updated_at = now(),
    stripe_payment_intent = coalesce(p_payment_intent, stripe_payment_intent), stripe_checkout_session = coalesce(p_session, stripe_checkout_session),
    transfer_id = coalesce(p_transfer, transfer_id), charge_error = p_charge_error,
    paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else paid_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_booking;
end $$;

create or replace function public.server_save_series_card(p_secret text, p_series uuid, p_customer text, p_payment_method text) returns void
language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.series_payment (series_id, customer, payment_method) values (p_series, p_customer, p_payment_method)
  on conflict (series_id) do update set customer = excluded.customer, payment_method = excluded.payment_method;
end $$;

create or replace function public.server_series_due(p_secret text) returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
declare s record; nxt timestamptz;
begin
  perform private.check_secret(p_secret);
  for s in select * from public.booking_series where status = 'active' loop
    select max(starts_at) + interval '7 days' into nxt from public.bookings where series_id = s.id;
    while nxt is not null and nxt < now() + interval '7 days' loop
      if nxt > now() then
        insert into public.bookings (client_id, student_id, series_id, activity, method, starts_at, hours, rate_cents, amount_cents, location, note, status)
        values (s.client_id, s.student_id, s.id, s.activity, s.method, nxt, s.hours, s.rate_cents, greatest(round(s.rate_cents * s.hours), 500), s.location, s.note, 'accepted')
        on conflict (series_id, starts_at) do nothing;
      end if;
      nxt := nxt + interval '7 days';
    end loop;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'amount_cents', b.amount_cents, 'title', b.activity, 'customer', sp.customer, 'payment_method', sp.payment_method))
    from public.bookings b join public.booking_series s on s.id = b.series_id and s.status = 'active' join private.series_payment sp on sp.series_id = b.series_id
    where b.status = 'accepted' and b.charge_attempted_at is null and b.starts_at between now() and now() + interval '2 days'), '[]'::jsonb);
end $$;

create or replace function public.server_mark_charge_attempt(p_secret text, p_booking uuid) returns boolean language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  perform private.check_secret(p_secret);
  update public.bookings set charge_attempted_at = now() where id = p_booking and charge_attempted_at is null and status = 'accepted';
  return found;
end $$;

create or replace function private.notify_booking() returns trigger language plpgsql security definer set search_path to '' as $$
declare target uuid; actor uuid;
begin
  if tg_op = 'UPDATE' and new.charge_error is not null and old.charge_error is distinct from new.charge_error then
    insert into public.notifications (user_id, kind, actor_id, amount_cents, body)
    values (new.client_id, 'booking', new.student_id, new.amount_cents, 'charge_failed|' || new.activity || '|' || new.id);
    return new;
  end if;
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  if tg_op = 'INSERT' and new.status <> 'requested' then return new; end if;
  if new.status in ('requested', 'paid', 'completed') then target := new.student_id; actor := new.client_id;
  elsif new.status in ('accepted','declined','refunded') then target := new.client_id; actor := new.student_id;
  elsif new.status = 'cancelled' then
    target := case when auth.uid() = new.client_id then new.student_id else new.client_id end;
    actor := case when auth.uid() = new.client_id then new.client_id else new.student_id end;
  else return new; end if;
  insert into public.notifications (user_id, kind, actor_id, amount_cents, body)
  values (target, 'booking', actor, new.amount_cents, new.status || '|' || new.activity || '|' || new.id);
  return new;
end $$;
create trigger bookings_notify after insert or update of status, charge_error on public.bookings for each row execute function private.notify_booking();

create or replace function private.notify_review() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into public.notifications (user_id, kind, actor_id, body) values (new.student_id, 'review', new.author_id, new.rating::text || '|');
  return new;
end $$;
create trigger reviews_notify after insert on public.reviews for each row execute function private.notify_review();

insert into public.companions (user_id, status, rate_in_person, rate_video, recurring, availability, city, state, lat, lng, radius_miles)
select s.student_id, 'draft', max(s.price_cents) filter (where 'in_person' = any(s.delivery)), max(s.price_cents) filter (where 'remote' = any(s.delivery)), true,
  '{"days":[],"hours":{},"note":""}', max(s.city), max(s.state), max(s.lat), max(s.lng), coalesce(max(s.radius_miles), 10)
from archive.services s where s.subcategory in ('Language instruction', 'Dog walking') group by s.student_id
on conflict do nothing;
insert into public.companion_activities (user_id, activity)
select distinct s.student_id, case s.subcategory when 'Language instruction' then 'Language practice' else 'Pet care & companionship' end
from archive.services s join public.companions c on c.user_id = s.student_id where s.subcategory in ('Language instruction', 'Dog walking')
on conflict do nothing;

create or replace function public.public_profile(p_username text) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'bio',p.bio,
    'avatar_url',p.avatar_url,'verified',p.student_verified_at is not null,'joined',p.created_at,'allow_requests',p.allow_requests,
    'private', p.is_private, 'limited', not v.ok,
    'college', case when v.ok then p.college end, 'major', case when v.ok then p.major end, 'degree', case when v.ok then p.degree end,
    'academic_year', case when v.ok then p.academic_year end, 'grad_year', case when v.ok then p.grad_year end,
    'city', case when v.ok then p.city end, 'state', case when v.ok then p.state end, 'career', case when v.ok then p.career end,
    'interests', case when v.ok then to_jsonb(p.interests) else '[]'::jsonb end,
    'languages', case when v.ok then to_jsonb(p.languages) else '[]'::jsonb end, 'links', case when v.ok then p.links else '{}'::jsonb end,
    'followers',(select count(*) from public.follows f where f.followee_id=p.id),
    'following',(select count(*) from public.follows f where f.follower_id=p.id),
    'i_follow',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=p.id))
  from public.profiles p, lateral (select public.can_see_private(auth.uid(), p.id) ok) v
  where (p.username=lower(p_username) or p.id::text=p_username) and (auth.uid() is null or not public.blocked_between(auth.uid(),p.id));
$$;

alter table public.profiles drop constraint if exists profiles_interests_check;
alter table public.profiles add constraint profiles_interests_check check (cardinality(interests) <= 25);

-- Full audit, 2026-12-23: permissions, privacy, booking rules, notifications and weekly series.

/* ---------- 1. Privacy ---------- */
-- Only the person asking can learn about their own relationships. A message request no longer unlocks a private profile:
-- it opens once you've talked (accepted chat), they contacted you, or you have a booking with them.
create or replace function public.can_see_private(p_viewer uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_viewer = p_owner
    or not coalesce((select is_private from public.profiles where id = p_owner), false)
    or (p_viewer is not null and p_viewer = auth.uid() and (
      exists (select 1 from public.threads t where ((t.user_a = p_viewer and t.user_b = p_owner) or (t.user_a = p_owner and t.user_b = p_viewer))
              and (t.status = 'accepted' or t.requested_by = p_owner))
      or exists (select 1 from public.bookings b where (b.client_id = p_owner and b.student_id = p_viewer)
              or (b.client_id = p_viewer and b.student_id = p_owner and b.status in ('accepted', 'paid', 'completed', 'disputed', 'refunded')))));
$$;
create or replace function public.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select uid = auth.uid() and coalesce((select is_admin from profiles where id = uid), false);
$$;
-- The app promises "never your exact location", but "Use my location" saved exact coordinates and the public card returned them.
-- Coordinates are now rounded to about 0.7 miles wherever they're saved.
create or replace function private.round_partner_location()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.lat := round(new.lat::numeric, 2); new.lng := round(new.lng::numeric, 2);
  return new;
end $$;
revoke all on function private.round_partner_location() from public, anon, authenticated;
create trigger companions_round_location before insert or update of lat, lng on public.companions
  for each row execute function private.round_partner_location();
update public.companions set lat = lat where lat is not null;

/* ---------- 2. Least privilege: the browser roles get only what the app uses (row-level policies still apply on top) ---------- */
do $$ declare t record; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v')
           and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e') loop
    execute format('revoke all on public.%I from anon, authenticated', t.relname);
  end loop;
end $$;
grant select on public.activities, public.partner_services, public.posts, public.post_comments, public.profile_photos to anon, authenticated;
grant select on public.profiles, public.threads, public.thread_messages, public.thread_message_reactions, public.notifications,
  public.blocks, public.reports, public.post_likes, public.post_bookmarks to authenticated;
grant update (username, first_name, last_initial, display_name, bio, avatar_url, city, state, career, interests, languages, links,
  allow_requests, is_private, notification_prefs) on public.profiles to authenticated;
grant insert (author_id, photos, caption), update (caption), delete on public.posts to authenticated;
grant insert (post_id, user_id, body), delete on public.post_comments to authenticated;
grant insert (post_id, user_id), delete on public.post_likes, public.post_bookmarks to authenticated;
grant insert (blocker_id, blocked_id), delete on public.blocks to authenticated;
grant insert (reporter_id, subject_id, reason, details, booking_id, message_id), update (status) on public.reports to authenticated;
grant insert (user_id, url, caption), delete on public.profile_photos to authenticated;

-- Reports can only name a booking you're part of (a booking report holds off automatic completion).
create or replace function public.is_my_booking(p_booking uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b where b.id = p_booking and auth.uid() in (b.client_id, b.student_id));
$$;
revoke all on function public.is_my_booking(uuid) from public, anon;
grant execute on function public.is_my_booking(uuid) to authenticated;
drop policy "file reports" on public.reports;
create policy "file reports" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and (booking_id is null or public.is_my_booking(booking_id)));
-- Admins can take down posts and comments that break the rules.
create policy "admins remove posts" on public.posts for delete to authenticated using (public.is_admin((select auth.uid())));
create policy "admins remove comments" on public.post_comments for delete to authenticated using (public.is_admin((select auth.uid())));

/* ---------- 3. Admin reports keep reports from deleted accounts and show the booking ---------- */
create or replace function public.admin_reports()
returns setof jsonb language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  return query
    select jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
      'subject', jsonb_build_object('id', s.id, 'name', coalesce(nullif(s.display_name, ''), s.first_name), 'username', s.username),
      'reporter', coalesce(nullif(rp.display_name, ''), nullif(rp.first_name, ''), 'a former member'),
      'booking', case when b.id is null then null else jsonb_build_object('id', b.id, 'activity', b.activity, 'starts_at', b.starts_at,
        'amount_cents', b.amount_cents, 'status', b.status) end)
    from reports r join profiles s on s.id = r.subject_id
    left join profiles rp on rp.id = r.reporter_id left join bookings b on b.id = r.booking_id
    where r.status in ('open', 'reviewing') order by r.created_at desc;
end $$;

/* ---------- 4. Booking notifications: tell the other side, whoever acted ---------- */
-- Server routes pass the person who acted as fittte.actor. With no actor (webhook or daily job) both sides may need to know.
create or replace function private.notify_booking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := coalesce(auth.uid(), nullif(current_setting('fittte.actor', true), '')::uuid);
  expired boolean := coalesce(current_setting('fittte.expired', true), '') = '1';
  procedure_tail text := '|' || new.activity || '|' || new.id;
  to_client text; to_partner text;
begin
  if tg_op = 'UPDATE' and new.charge_error is not null and old.charge_error is distinct from new.charge_error then
    insert into public.notifications (user_id, kind, actor_id, amount_cents, body)
    select new.client_id, 'booking', new.student_id, new.amount_cents, 'charge_failed' || procedure_tail where new.client_id is not null;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  if tg_op = 'INSERT' and new.status <> 'requested' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'disputed' then
    to_partner := case when new.status = 'refunded' then 'dispute_lost' else 'dispute_won' end;
  elsif new.status in ('requested', 'paid', 'disputed') then to_partner := new.status;
  elsif new.status in ('accepted', 'declined') then to_client := new.status;
  elsif new.status = 'completed' then
    if actor is distinct from new.client_id then to_client := 'completed'; end if;
    if actor is distinct from new.student_id then to_partner := 'completed'; end if;
  elsif new.status = 'cancelled' then
    if expired then to_client := 'expired'; to_partner := 'expired';
    else
      if actor is distinct from new.client_id then to_client := 'cancelled'; end if;
      if actor is distinct from new.student_id then to_partner := 'cancelled'; end if;
    end if;
  elsif new.status = 'refunded' then
    if actor is distinct from new.client_id then to_client := 'refunded'; end if;
    -- The client cancelled a paid session: the partner must know it's off.
    if actor is distinct from new.student_id then to_partner := case when actor = new.client_id then 'cancelled_refunded' else 'refund_sent' end; end if;
  end if;
  if to_client is not null and new.client_id is not null then
    insert into public.notifications (user_id, kind, actor_id, amount_cents, body) values (new.client_id, 'booking', new.student_id, new.amount_cents, to_client || procedure_tail);
  end if;
  if to_partner is not null and new.student_id is not null then
    insert into public.notifications (user_id, kind, actor_id, amount_cents, body) values (new.student_id, 'booking', new.client_id, new.amount_cents, to_partner || procedure_tail);
  end if;
  return new;
end $$;
revoke all on function private.notify_booking() from public, anon, authenticated;
revoke all on function private.notify_review() from public, anon, authenticated;
revoke all on function private.check_secret(text) from public, anon, authenticated;

drop function public.server_set_booking(text, uuid, text, text, text, text, text);
create function public.server_set_booking(p_secret text, p_booking uuid, p_status text, p_payment_intent text default null, p_session text default null,
  p_transfer text default null, p_charge_error text default null, p_actor uuid default null)
returns void language plpgsql security definer set search_path = 'public', 'private' as $$
declare cur text; nxt text := p_status; ends timestamptz;
begin
  perform private.check_secret(p_secret);
  if p_status not in ('accepted','paid','completed','refunded','disputed','cancelled') then raise exception 'bad status'; end if;
  select status, starts_at + make_interval(mins => round(hours * 60)::int) into cur, ends from public.bookings where id = p_booking for update;
  if cur is null then return; end if;
  -- A dispute the partner won goes back to where the booking was.
  if cur = 'disputed' and p_status = 'completed' and ends > now() then nxt := 'paid'; end if;
  if cur <> nxt and not (
       (cur = 'accepted' and nxt in ('paid','cancelled'))
    or (cur = 'paid' and nxt in ('completed','refunded','disputed'))
    or (cur = 'completed' and nxt in ('refunded','disputed'))
    or (cur = 'disputed' and nxt in ('refunded','completed','paid'))
  ) then return; end if;
  perform set_config('fittte.actor', coalesce(p_actor::text, ''), true);
  update public.bookings set status = nxt, updated_at = now(),
    -- The first payment recorded is the booking's payment; a second one is returned to the client by the webhook.
    stripe_payment_intent = coalesce(stripe_payment_intent, p_payment_intent), stripe_checkout_session = coalesce(stripe_checkout_session, p_session),
    transfer_id = coalesce(p_transfer, transfer_id),
    charge_error = case when nxt = 'paid' then null else coalesce(p_charge_error, charge_error) end,
    paid_at = case when nxt = 'paid' then coalesce(paid_at, now()) else paid_at end,
    completed_at = case when nxt = 'completed' then coalesce(completed_at, now()) else completed_at end
  where id = p_booking;
  perform set_config('fittte.actor', '', true);
end $$;
revoke all on function public.server_set_booking(text, uuid, text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.server_set_booking(text, uuid, text, text, text, text, text, uuid) to service_role;

-- Tells the client that a payment for a booking that was no longer open went back to their card.
create function public.server_note_payment_returned(p_secret text, p_booking uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  insert into public.notifications (user_id, kind, actor_id, amount_cents, body)
  select b.client_id, 'booking', b.student_id, b.amount_cents, 'payment_returned|' || b.activity || '|' || b.id
  from public.bookings b where b.id = p_booking and b.client_id is not null
    and not exists (select 1 from public.notifications n where n.user_id = b.client_id and n.body = 'payment_returned|' || b.activity || '|' || b.id and n.created_at > now() - interval '1 day');
end $$;
revoke all on function public.server_note_payment_returned(text, uuid) from public, anon, authenticated;
grant execute on function public.server_note_payment_returned(text, uuid) to service_role;

/* ---------- 5. Booking rules ---------- */
alter table public.booking_series add column timezone text;
-- Whether a partner already has an accepted or paid session overlapping this time.
create or replace function private.partner_busy(p_partner uuid, p_starts timestamptz, p_hours numeric, p_except uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bookings b where b.student_id = p_partner and b.status in ('accepted', 'paid') and b.id is distinct from p_except
    and b.starts_at < p_starts + make_interval(mins => round(p_hours * 60)::int)
    and p_starts < b.starts_at + make_interval(mins => round(b.hours * 60)::int));
$$;
revoke all on function private.partner_busy(uuid, timestamptz, numeric, uuid) from public, anon, authenticated;

drop function public.request_companion_booking(uuid, text, text, timestamptz, numeric, text, text, boolean);
create function public.request_companion_booking(p_student uuid, p_activity text, p_method text, p_starts timestamptz, p_hours numeric,
  p_location text, p_note text, p_weekly boolean default false, p_timezone text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.companions; rate int; sid uuid; bid uuid; hrs numeric := greatest(least(coalesce(p_hours, 1), 12), 0.5); tz text;
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  if p_starts is null then raise exception 'Pick a date and time'; end if;
  select * into c from public.companions where user_id = p_student and status = 'active';
  if not found or not public.is_student(p_student) or not public.partner_can_be_paid(p_student) then raise exception 'This partner isn''t taking bookings right now'; end if;
  if p_student = auth.uid() then raise exception 'You can''t book yourself'; end if;
  if public.blocked_between(auth.uid(), p_student) then raise exception 'You can''t book this partner'; end if;
  if not exists (select 1 from public.companion_activities where user_id = p_student and activity = p_activity) then raise exception 'Pick one of their activities'; end if;
  if p_method is distinct from 'in_person' then raise exception 'Sessions are in person'; end if;
  if nullif(trim(p_location), '') is null then raise exception 'Add a public place to meet'; end if;
  rate := c.rate_in_person;
  if rate is null then raise exception 'This partner hasn''t set a rate yet'; end if;
  if hrs * 2 <> trunc(hrs * 2) then raise exception 'Sessions are booked in half hours'; end if;
  if hrs < c.min_hours then raise exception 'This partner''s minimum booking is % hours', trim_scale(c.min_hours); end if;
  if p_starts < now() + make_interval(hours => greatest(c.notice_hours, 1)) then
    raise exception 'This partner needs at least % hours'' notice', greatest(c.notice_hours, 1); end if;
  if p_starts > now() + interval '180 days' then raise exception 'Pick a date within the next 6 months'; end if;
  if private.partner_busy(p_student, p_starts, hrs) then raise exception 'This partner already has a session then. Pick another time'; end if;
  if (select count(*) from public.bookings where client_id = auth.uid() and student_id = p_student and status = 'requested') >= 5 then
    raise exception 'You already have 5 requests waiting with this partner'; end if;
  if p_weekly and not c.recurring then raise exception 'This partner only takes one-time bookings'; end if;
  if p_weekly then
    select name into tz from pg_catalog.pg_timezone_names where name = p_timezone;
    insert into public.booking_series (client_id, student_id, activity, method, first_starts_at, hours, rate_cents, location, note, timezone)
    values (auth.uid(), p_student, p_activity, p_method, p_starts, hrs, rate, left(trim(p_location), 200), left(coalesce(p_note, ''), 1000), tz)
    returning id into sid;
  end if;
  insert into public.bookings (client_id, student_id, series_id, activity, method, starts_at, hours, rate_cents, amount_cents, location, note)
  values (auth.uid(), p_student, sid, p_activity, p_method, p_starts, hrs, rate, greatest(round(rate * hrs), 500),
    left(trim(p_location), 200), left(coalesce(p_note, ''), 1000))
  returning id into bid;
  return bid;
end $$;
revoke all on function public.request_companion_booking(uuid, text, text, timestamptz, numeric, text, text, boolean, text) from public, anon;
grant execute on function public.request_companion_booking(uuid, text, text, timestamptz, numeric, text, text, boolean, text) to authenticated;

create or replace function public.respond_companion_booking(p_booking uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found or auth.uid() is null or not (auth.uid() = b.client_id or auth.uid() = b.student_id) then raise exception 'Booking not found'; end if;
  if p_action in ('accept','decline') then
    if b.student_id is distinct from auth.uid() or b.status <> 'requested' then raise exception 'You can''t do that'; end if;
    if p_action = 'accept' then
      if b.client_id is null then raise exception 'This client deleted their account'; end if;
      if b.starts_at <= now() then raise exception 'This session''s start time has passed'; end if;
      if not public.partner_can_be_paid(b.student_id) then raise exception 'Finish setting up payouts in Dashboard › Earnings before accepting bookings'; end if;
      -- One accept at a time per partner, so two overlapping requests can't both be accepted.
      perform pg_advisory_xact_lock(hashtextextended('accept:' || b.student_id::text, 0));
      if private.partner_busy(b.student_id, b.starts_at, b.hours, b.id) then raise exception 'You already have a session at that time'; end if;
    end if;
    update public.bookings set status = case when p_action = 'accept' then 'accepted' else 'declined' end, updated_at = now() where id = b.id;
    if b.series_id is not null then
      update public.booking_series set status = case when p_action = 'accept' then 'active' else 'ended' end,
        ended_at = case when p_action = 'decline' then now() end, ended_by = case when p_action = 'decline' then auth.uid() end
      where id = b.series_id and status = 'requested';
    end if;
  elsif p_action = 'cancel' then
    if b.status not in ('requested','accepted') then raise exception 'You can''t cancel this booking'; end if;
    if b.starts_at <= now() then raise exception 'This session has already started'; end if;
    update public.bookings set status = 'cancelled', updated_at = now() where id = b.id;
    -- Cancelling a weekly request before it was accepted ends the series too.
    update public.booking_series set status = 'ended', ended_at = now(), ended_by = auth.uid() where id = b.series_id and status = 'requested';
  else raise exception 'Unknown action'; end if;
end $$;

create or replace function public.leave_review(p_booking uuid, p_rating integer, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking;
  if not found or b.client_id is distinct from auth.uid() or b.status <> 'completed' then raise exception 'You can review a booking after it''s completed'; end if;
  if b.student_id is null then raise exception 'This partner deleted their account'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pick 1 to 5 stars'; end if;
  if exists (select 1 from public.reviews where booking_id = b.id) then raise exception 'You already reviewed this booking'; end if;
  insert into public.reviews (booking_id, author_id, student_id, rating, body) values (b.id, auth.uid(), b.student_id, p_rating, left(coalesce(p_body, ''), 1000));
end $$;

/* ---------- 6. Weekly series ---------- */
create or replace function public.server_series_due(p_secret text)
returns jsonb language plpgsql security definer set search_path = 'public', 'private' as $$
declare ser record; nxt timestamptz; tz text;
begin
  perform private.check_secret(p_secret);
  for ser in select * from public.booking_series where status = 'active' and client_id is not null and student_id is not null loop
    select max(starts_at) into nxt from public.bookings where series_id = ser.id;
    -- Same clock time every week, also across daylight saving changes.
    tz := coalesce(ser.timezone, 'America/New_York');
    nxt := ((nxt at time zone tz) + interval '7 days') at time zone tz;
    while nxt is not null and nxt < now() + interval '7 days' loop
      if nxt > now() then
        insert into public.bookings (client_id, student_id, series_id, activity, method, starts_at, hours, rate_cents, amount_cents, location, note, status)
        values (ser.client_id, ser.student_id, ser.id, ser.activity, ser.method, nxt, ser.hours, ser.rate_cents, greatest(round(ser.rate_cents * ser.hours), 500), ser.location, ser.note, 'accepted')
        on conflict (series_id, starts_at) do nothing;
      end if;
      nxt := ((nxt at time zone tz) + interval '7 days') at time zone tz;
    end loop;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents, 'title', b.activity,
      'customer', sp.customer, 'payment_method', sp.payment_method, 'account', sp.stripe_account,
      'account_enabled', coalesce(pa.charges_enabled, false) and pa.stripe_account_id = sp.stripe_account))
    from public.bookings b
    join public.booking_series bs on bs.id = b.series_id and bs.status = 'active'
    join private.series_payment sp on sp.series_id = b.series_id
    left join private.payout_accounts pa on pa.user_id = b.student_id
    where b.status = 'accepted' and b.charge_attempted_at is null and b.starts_at between now() and now() + interval '2 days'), '[]'::jsonb);
end $$;

create or replace function public.server_close_old_bookings(p_secret text)
returns jsonb language plpgsql security definer set search_path = 'public', 'private' as $$
declare done int; expired int; ended int;
begin
  perform private.check_secret(p_secret);
  with c as (
    update public.bookings set status = 'completed', completed_at = now(), updated_at = now()
    where status = 'paid' and starts_at + make_interval(mins => round(hours * 60)::int) + interval '48 hours' < now()
      -- Only an open report holds completion; once an admin resolves it the booking can close.
      and not exists (select 1 from public.reports r where r.booking_id = bookings.id and r.status in ('open', 'reviewing'))
    returning 1)
  select count(*) into done from c;
  perform set_config('fittte.expired', '1', true);
  with e as (
    update public.bookings set status = 'cancelled', updated_at = now()
    where status in ('requested', 'accepted') and starts_at < now()
    returning 1)
  select count(*) into expired from e;
  perform set_config('fittte.expired', '', true);
  -- A weekly series that was never accepted, or never paid, ends when its first session passes.
  with s as (
    update public.booking_series bs set status = 'ended', ended_at = now()
    where bs.status in ('requested', 'active') and bs.first_starts_at < now()
      and not exists (select 1 from private.series_payment sp where sp.series_id = bs.id)
      and not exists (select 1 from public.bookings b where b.series_id = bs.id and b.status in ('paid', 'completed', 'disputed'))
    returning id),
  u as (update public.bookings set status = 'cancelled', updated_at = now() where series_id in (select id from s) and status in ('requested', 'accepted') and starts_at > now() returning 1)
  select count(*) into ended from s;
  return jsonb_build_object('completed', done, 'expired', expired, 'series_ended', ended);
end $$;

/* ---------- 7. A paid application must never fail to submit over a profile limit ---------- */
do $$ declare d text; begin
  d := pg_get_functiondef('private.finalize_partner_application(uuid)'::regprocedure);
  d := replace(d, 'languages = (select array_agg(x) from jsonb_array_elements_text(pr->''languages'') x)',
                  'languages = (select array_agg(l) from (select left(x, 30) l from jsonb_array_elements_text(pr->''languages'') x limit 10) q)');
  if position('limit 10) q)' in d) = 0 then raise exception 'finalize not patched'; end if;
  execute d;
end $$;

/* ---------- 8. Leftovers nothing calls ---------- */
drop function if exists public.slugify(text);
drop function if exists private.maybe_approve_partner(uuid);
drop function if exists public.server_revoke_partner_fee(text, uuid, boolean);

drop function if exists public.display_name(uuid);

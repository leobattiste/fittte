-- Applied to production as migration 20261219151503 "list_only_payable_partners" (exported from supabase_migrations.schema_migrations).
-- Only partners whose live payout account can take card payments are listed, viewable by others, requestable or able to accept.
CREATE OR REPLACE FUNCTION public.partner_can_be_paid(p_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$ select exists (select 1 from private.payout_accounts pa where pa.user_id = p_user and pa.charges_enabled); $function$;
revoke execute on function public.partner_can_be_paid(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.browse_companions(p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(public.companion_card(c, p_lat, p_lng) order by c.updated_at desc), '[]'::jsonb)
  from public.companions c join public.profiles p on p.id = c.user_id and p.student_verified_at is not null
  where c.status = 'active' and public.partner_can_be_paid(c.user_id)
    and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$function$;

CREATE OR REPLACE FUNCTION public.companion_detail(p_user uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select public.companion_card(c) || jsonb_build_object('review_list', coalesce((select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'created_at', r.created_at,
      'author', (select coalesce(nullif(p2.display_name,''), p2.first_name) from public.profiles p2 where p2.id = r.author_id)) order by r.created_at desc)
      from (select * from public.reviews r2 where r2.student_id = c.user_id order by r2.created_at desc limit 20) r), '[]'::jsonb),
      'can_be_paid', public.partner_can_be_paid(c.user_id))
  from public.companions c join public.profiles p on p.id = c.user_id
  where c.user_id = p_user and ((c.status = 'active' and p.student_verified_at is not null and public.partner_can_be_paid(c.user_id)) or c.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$function$;

CREATE OR REPLACE FUNCTION public.request_companion_booking(p_student uuid, p_activity text, p_method text, p_starts timestamp with time zone, p_hours numeric, p_location text, p_note text, p_weekly boolean DEFAULT false)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare c public.companions; rate int; sid uuid; bid uuid; hrs numeric := greatest(least(coalesce(p_hours, 1), 12), 0.5);
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  select * into c from public.companions where user_id = p_student and status = 'active';
  if not found or not public.is_student(p_student) or not public.partner_can_be_paid(p_student) then raise exception 'This partner isn''t taking bookings right now'; end if;
  if p_student = auth.uid() then raise exception 'You can''t book yourself'; end if;
  if public.blocked_between(auth.uid(), p_student) then raise exception 'You can''t book this partner'; end if;
  if not exists (select 1 from public.companion_activities where user_id = p_student and activity = p_activity) then raise exception 'Pick one of their activities'; end if;
  if p_method <> 'in_person' then raise exception 'Sessions are in person'; end if;
  rate := c.rate_in_person;
  if rate is null then raise exception 'This partner hasn''t set a rate yet'; end if;
  if hrs < c.min_hours then raise exception 'This partner''s minimum booking is % hours', c.min_hours; end if;
  if p_starts < now() + make_interval(hours => greatest(c.notice_hours, 1)) then
    raise exception 'This partner needs at least % hours'' notice', greatest(c.notice_hours, 1); end if;
  if p_weekly and not c.recurring then raise exception 'This partner only takes one-time bookings'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.respond_companion_booking(p_booking uuid, p_action text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_action in ('accept','decline') then
    if b.student_id <> auth.uid() or b.status <> 'requested' then raise exception 'You can''t do that'; end if;
    if p_action = 'accept' and b.starts_at <= now() then raise exception 'This session''s start time has passed'; end if;
    if p_action = 'accept' and not public.partner_can_be_paid(b.student_id) then raise exception 'Finish setting up payouts in Dashboard › Payouts before accepting bookings'; end if;
    update public.bookings set status = case when p_action = 'accept' then 'accepted' else 'declined' end, updated_at = now() where id = b.id;
    if b.series_id is not null then
      update public.booking_series set status = case when p_action = 'accept' then 'active' else 'ended' end,
        ended_at = case when p_action = 'decline' then now() end, ended_by = case when p_action = 'decline' then auth.uid() end
      where id = b.series_id and status = 'requested';
    end if;
  elsif p_action = 'cancel' then
    if auth.uid() not in (b.client_id, b.student_id) or b.status not in ('requested','accepted') then raise exception 'You can''t cancel this booking'; end if;
    if b.starts_at <= now() then raise exception 'This session has already started'; end if;
    update public.bookings set status = 'cancelled', updated_at = now() where id = b.id;
  else raise exception 'Unknown action'; end if;
end $function$;

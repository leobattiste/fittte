-- 1. The list of barbers took about 2 seconds for 12 barbers and was cut off at 3 when a phone asked for it more than once:
--    every quarter hour of two weeks asked the database again whether the barber was busy. Now each barber's busy times are read once.
create or replace function private.hb_slots(p_barber uuid, p_minutes integer, p_from date, p_days integer, p_except uuid default null, p_max integer default 2000) returns setof timestamptz
language plpgsql stable security definer set search_path to '' as $$
declare b public.barbers; d date; h jsonb; t timestamptz; close_at timestamptz; e timestamptz; today date; n int := 0; busy tstzmultirange; rest tstzmultirange; gap interval; soonest timestamptz;
begin
  select * into b from public.barbers where user_id = p_barber;
  if not found or coalesce(p_minutes, 0) < 5 then return; end if;
  today := (now() at time zone b.timezone)::date; gap := make_interval(mins => b.buffer_min); soonest := now() + make_interval(mins => b.notice_min);
  -- Appointments with the time around them, and time off. The same rules as hb_busy, which still checks the one time being booked.
  select coalesce(range_agg(x.r), '{}') into busy from (
    select tstzrange(a.starts_at - gap, a.ends_at + gap) r from public.appointments a where a.barber_id = p_barber and a.id is distinct from p_except and a.ends_at > a.starts_at and a.ends_at > now() - interval '1 day'
      and (a.status in ('requested', 'confirmed') or (a.status = 'held' and a.hold_until > now()))
    union all
    select tstzrange(o.starts_at, o.ends_at) from public.barber_time_off o where o.user_id = p_barber and o.ends_at > o.starts_at and o.ends_at > now() - interval '1 day' and not (o.ends_at = 'infinity' and private.hb_tester(p_barber))) x;
  for i in 0 .. least(greatest(p_days, 1), 62) - 1 loop
    d := greatest(p_from, today) + i;
    exit when d > today + b.advance_days;
    continue when d = today and not b.same_day;
    h := b.hours -> to_char(d, 'dy'); continue when h is null;
    t := (d + (h ->> 'from')::time) at time zone b.timezone;
    close_at := case when h ->> 'to' = '24:00' then (d + 1)::timestamp at time zone b.timezone else (d + (h ->> 'to')::time) at time zone b.timezone end;
    continue when close_at <= t or tstzrange(t, close_at) <@ busy;
    select coalesce(range_agg(tstzrange((d + (x ->> 'from')::time) at time zone b.timezone, (d + (x ->> 'to')::time) at time zone b.timezone)), '{}') into rest
      from jsonb_array_elements(h -> 'breaks') x where (x ->> 'to')::time > (x ->> 'from')::time;
    loop
      e := t + make_interval(mins => p_minutes);
      exit when e > close_at;
      if t >= soonest and not tstzrange(t, e) && rest and not tstzrange(t, e) && busy then
        return next t; n := n + 1;
        if n >= p_max then return; end if;
      end if;
      t := t + interval '15 minutes';
    end loop;
  end loop;
end $$;

-- 2. A review can be reported. The report keeps the review's words, so it can be judged after the review is gone.
alter table public.reports add column review_id uuid references public.barber_reviews (id) on delete set null;
create index reports_review_id_idx on public.reports (review_id);
create function public.report_review(p_review uuid, p_reason text, p_details text default '') returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid(); r public.barber_reviews;
begin
  if me is null then raise exception 'Sign in to continue.'; end if;
  select * into r from public.barber_reviews where id = p_review;
  if not found then raise exception 'This review is gone.'; end if;
  if r.author_id = me then raise exception 'You can''t report your own review.'; end if;
  if exists (select 1 from public.reports x where x.review_id = r.id and x.reporter_id = me) then return; end if;
  insert into public.reports (reporter_id, subject_id, review_id, reason, details)
  values (me, coalesce(r.author_id, r.barber_id), r.id, left(coalesce(nullif(trim(p_reason), ''), 'Something else'), 120), left(concat_ws(E'\n\n', nullif(trim(p_details), ''), 'Review by ' || r.author_name || ', ' || r.rating || ' of 5: ' || r.body), 2000));
end $$;
-- Takes the reported review down and closes the report.
create function public.admin_remove_review(p_report uuid) returns void language plpgsql security definer set search_path to '' as $$
declare v uuid;
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  select review_id into v from public.reports where id = p_report;
  if v is not null then
    update public.reports set status = 'actioned' where review_id = v;
    delete from public.barber_reviews where id = v;
  end if;
end $$;
do $$
declare d text := pg_get_functiondef('public.admin_reports()'::regprocedure);
begin
  if position('''status'', r.status, ''created_at''' in d) = 0 then raise exception 'admin_reports has changed'; end if;
  execute replace(d, '''status'', r.status, ''created_at''', '''status'', r.status, ''review'', r.review_id is not null, ''created_at''');
end $$;

-- 3. The homepage's App Store button reads one address, not the settings table, which the public can't open.
create function public.app_store_link() returns text language sql stable security definer set search_path to '' as $$ select app_store_url from public.app_settings limit 1 $$;
revoke all on function public.report_review(uuid, text, text), public.admin_remove_review(uuid) from public, anon;
grant execute on function public.report_review(uuid, text, text), public.admin_remove_review(uuid) to authenticated;
grant execute on function public.app_store_link() to anon, authenticated;

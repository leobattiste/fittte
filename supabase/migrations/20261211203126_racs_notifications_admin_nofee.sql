-- Applied to production as migration 20261211203126 "racs_notifications_admin_nofee" (exported from supabase_migrations.schema_migrations).
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('donation','approved','rejected','request','follow','update','booking','review','service_approved','service_rejected'));

create or replace function private.notify_booking() returns trigger language plpgsql security definer set search_path to '' as $$
declare target uuid; actor uuid; title text;
begin
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  select s.title into title from public.services s where s.id = new.service_id;
  if new.status in ('requested', 'paid', 'completed') then target := new.student_id; actor := new.client_id;
  elsif new.status in ('accepted','declined','refunded') then target := new.client_id; actor := new.student_id;
  elsif new.status = 'cancelled' then
    target := case when auth.uid() = new.client_id then new.student_id else new.client_id end;
    actor := case when auth.uid() = new.client_id then new.client_id else new.student_id end;
  else return new; end if;
  insert into public.notifications (user_id, kind, actor_id, amount_cents, body)
  values (target, 'booking', actor, new.amount_cents, new.status || '|' || coalesce(title, '') || '|' || new.id);
  return new;
end $$;
drop trigger if exists service_bookings_notify on public.service_bookings;
create trigger service_bookings_notify after insert or update of status on public.service_bookings for each row execute function private.notify_booking();

create or replace function private.notify_review() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into public.notifications (user_id, kind, actor_id, body) values (new.student_id, 'review', new.author_id, new.rating::text || '|' || new.service_id);
  return new;
end $$;
drop trigger if exists service_reviews_notify on public.service_reviews;
create trigger service_reviews_notify after insert on public.service_reviews for each row execute function private.notify_review();

create or replace function public.admin_review_services()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(public.service_card(s) order by s.updated_at) from public.services s where s.status = 'review'), '[]'::jsonb);
end $$;

create or replace function public.admin_decide_service(p_service uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare s public.services;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then raise exception 'Admins only'; end if;
  update public.services set status = case when p_approve then 'active' else 'removed' end, updated_at = now() where id = p_service and status = 'review' returning * into s;
  if not found then raise exception 'Service is not in review'; end if;
  insert into public.notifications (user_id, kind, body) values (s.student_id, case when p_approve then 'service_approved' else 'service_rejected' end, s.title || coalesce(': ' || nullif(trim(p_note), ''), ''));
end $$;
revoke all on function public.admin_review_services() from public, anon;
revoke all on function public.admin_decide_service(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_services() to authenticated;
grant execute on function public.admin_decide_service(uuid, boolean, text) to authenticated;

-- No platform fee on bookings.
alter table public.service_bookings alter column fee_cents set default 0;
update public.service_bookings set fee_cents = 0 where status in ('requested','accepted');
create or replace function public.request_booking(p_service uuid, p_starts timestamptz, p_hours numeric, p_delivery text, p_location text, p_note text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare s public.services; amt int; bid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  select * into s from public.services where id = p_service and status = 'active';
  if not found then raise exception 'This service isn''t available'; end if;
  if s.student_id = auth.uid() then raise exception 'You can''t book your own service'; end if;
  if public.blocked_between(auth.uid(), s.student_id) then raise exception 'You can''t book this student'; end if;
  if not (p_delivery = any(s.delivery)) then raise exception 'Choose in person or remote'; end if;
  if p_starts < now() then raise exception 'Pick a future time'; end if;
  amt := case when s.pricing = 'hourly' then round(s.price_cents * greatest(coalesce(p_hours, 1), 0.5)) else s.price_cents end;
  insert into public.service_bookings (service_id, client_id, student_id, starts_at, hours, delivery, location, note, amount_cents, fee_cents)
  values (s.id, auth.uid(), s.student_id, p_starts, case when s.pricing = 'hourly' then greatest(coalesce(p_hours, 1), 0.5) end, p_delivery,
          left(nullif(trim(p_location), ''), 200), left(coalesce(p_note, ''), 1000), amt, 0)
  returning id into bid;
  return bid;
end $$;

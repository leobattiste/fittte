-- Applied to production as migration 20261211194911 "racs_services_bookings" (exported from supabase_migrations.schema_migrations).
alter table public.profiles add column if not exists languages text[] not null default '{}' check (cardinality(languages) <= 10);
grant update (languages) on public.profiles to authenticated;

create table public.services (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('companionship','home','yard','errands','moving','pets','education','tech','design','photo','writing','dev','business','events','other')),
  subcategory text check (char_length(subcategory) <= 60),
  title text not null check (char_length(title) between 3 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  delivery text[] not null default '{in_person}' check (delivery <@ array['in_person','remote'] and cardinality(delivery) between 1 and 2),
  pricing text not null default 'hourly' check (pricing in ('hourly','fixed')),
  price_cents int not null check (price_cents between 500 and 100000),
  city text check (char_length(city) <= 60), state text check (char_length(state) <= 40),
  radius_miles int check (radius_miles between 1 and 100),
  availability jsonb not null default '{}'::jsonb,
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  status text not null default 'active' check (status in ('draft','review','active','paused','removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index services_browse on public.services (status, category);
create index services_student on public.services (student_id);
alter table public.services enable row level security;
create policy services_read on public.services for select using (status = 'active' or student_id = auth.uid());
create policy services_insert on public.services for insert to authenticated with check (student_id = auth.uid() and public.is_student(auth.uid()) and status in ('draft','review','active','paused') and (category <> 'other' or status <> 'active'));
create policy services_update on public.services for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid() and status in ('draft','review','active','paused') and (category <> 'other' or status <> 'active'));
create policy services_delete on public.services for delete to authenticated using (student_id = auth.uid());

create table public.service_bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id) on delete restrict,
  client_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  starts_at timestamptz not null,
  hours numeric(4,1) check (hours between 0.5 and 24),
  delivery text not null check (delivery in ('in_person','remote')),
  location text check (char_length(location) <= 200),
  note text not null default '' check (char_length(note) <= 1000),
  amount_cents int not null check (amount_cents >= 500),
  fee_cents int not null default 0,
  status text not null default 'requested' check (status in ('requested','accepted','declined','paid','completed','cancelled','disputed','refunded')),
  stripe_payment_intent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (client_id <> student_id)
);
create index service_bookings_client on public.service_bookings (client_id, created_at desc);
create index service_bookings_student on public.service_bookings (student_id, created_at desc);
alter table public.service_bookings enable row level security;
create policy service_bookings_read on public.service_bookings for select to authenticated using (auth.uid() in (client_id, student_id));

create table public.service_reviews (
  booking_id uuid primary key references public.service_bookings(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now()
);
create index service_reviews_student on public.service_reviews (student_id, created_at desc);
alter table public.service_reviews enable row level security;
create policy service_reviews_read on public.service_reviews for select using (true);

create function public.request_booking(p_service uuid, p_starts timestamptz, p_hours numeric, p_delivery text, p_location text, p_note text)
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
          left(nullif(trim(p_location), ''), 200), left(coalesce(p_note, ''), 1000), amt, round(amt * 0.10))
  returning id into bid;
  return bid;
end $$;

create function public.respond_booking(p_booking uuid, p_action text)
returns void language plpgsql security definer set search_path to '' as $$
declare b public.service_bookings;
begin
  select * into b from public.service_bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_action in ('accept','decline') then
    if b.student_id <> auth.uid() or b.status <> 'requested' then raise exception 'You can''t do that'; end if;
    update public.service_bookings set status = case when p_action = 'accept' then 'accepted' else 'declined' end, updated_at = now() where id = b.id;
  elsif p_action = 'cancel' then
    if auth.uid() not in (b.client_id, b.student_id) or b.status not in ('requested','accepted') then raise exception 'You can''t cancel this booking'; end if;
    update public.service_bookings set status = 'cancelled', updated_at = now() where id = b.id;
  elsif p_action = 'complete' then
    if b.client_id <> auth.uid() or b.status <> 'paid' then raise exception 'You can''t do that'; end if;
    update public.service_bookings set status = 'completed', updated_at = now() where id = b.id;
  else raise exception 'Unknown action'; end if;
end $$;

create function public.leave_review(p_booking uuid, p_rating int, p_body text)
returns void language plpgsql security definer set search_path to '' as $$
declare b public.service_bookings;
begin
  select * into b from public.service_bookings where id = p_booking;
  if not found or b.client_id <> auth.uid() or b.status <> 'completed' then raise exception 'You can review a booking after it''s completed'; end if;
  insert into public.service_reviews (booking_id, service_id, author_id, student_id, rating, body)
  values (b.id, b.service_id, auth.uid(), b.student_id, p_rating, left(coalesce(p_body, ''), 1000));
end $$;

revoke all on function public.request_booking(uuid, timestamptz, numeric, text, text, text) from public, anon;
revoke all on function public.respond_booking(uuid, text) from public, anon;
revoke all on function public.leave_review(uuid, int, text) from public, anon;
grant execute on function public.request_booking(uuid, timestamptz, numeric, text, text, text) to authenticated;
grant execute on function public.respond_booking(uuid, text) to authenticated;
grant execute on function public.leave_review(uuid, int, text) to authenticated;
revoke all on public.services, public.service_bookings, public.service_reviews from anon, authenticated;
grant select on public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;
grant select on public.service_bookings to authenticated;
grant select on public.service_reviews to anon, authenticated;

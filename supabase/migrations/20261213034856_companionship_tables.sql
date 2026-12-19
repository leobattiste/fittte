-- Applied to production as migration 20261213034856 "companionship_tables" (exported from supabase_migrations.schema_migrations).
drop trigger if exists service_bookings_notify on public.service_bookings;
drop trigger if exists service_reviews_notify on public.service_reviews;
drop policy if exists services_insert on public.services;
drop policy if exists services_update on public.services;
drop function if exists public.browse_services(text, uuid);
drop function if exists public.browse_services_near(double precision, double precision, double precision, text);
drop function if exists public.service_detail(uuid);
drop function if exists public.service_id_by_path(text, text);
drop function if exists public.request_booking(uuid, timestamptz, numeric, text, text, text);
drop function if exists public.respond_booking(uuid, text);
drop function if exists public.respond_booking(uuid, boolean);
drop function if exists public.my_service_bookings();
drop function if exists public.leave_review(uuid, integer, text);
drop function if exists public.server_booking(text, uuid);
drop function if exists public.server_set_booking(text, uuid, text, text, text, text);
drop function if exists public.admin_review_services();
drop function if exists public.admin_decide_service(uuid, boolean, text);
drop function if exists public.is_listed_sub(text, text);
drop function if exists private.notify_booking();
drop function if exists private.notify_review();
drop trigger if exists service_slug on public.services;
drop function if exists public.service_set_slug();
drop function if exists public.service_card(public.services);
alter table public.service_reviews set schema archive;
alter table public.service_bookings set schema archive;
alter table public.services set schema archive;
alter table public.service_subcategories set schema archive;
revoke all on all tables in schema archive from anon, authenticated, public;

create table public.activities (category text not null, name text primary key, flagged boolean not null default false);
alter table public.activities enable row level security;
create policy "activities readable" on public.activities for select to anon, authenticated using (true);
grant select on public.activities to anon, authenticated;
insert into public.activities (category, name, flagged) values ('arts', 'Arts & crafts', false),('arts', 'Cultural experiences', false),('arts', 'Creative workshops', false),('arts', 'Museums & galleries', false),('arts', 'Photography outings', false),('arts', 'Theater & performing arts', false),('dining', 'Coffee shop visits', false),('dining', 'Cooking & baking together', true),('dining', 'Dining out', false),('dining', 'Food & drink tasting', false),('dining', 'Food festivals & markets', false),('conversation', 'Casual conversations', false),('conversation', 'General companionship', false),('conversation', 'Language practice', false),('conversation', 'Motivational conversations', false),('conversation', 'Regular social check-ins', false),('conversation', 'Friendly listening', false),('entertainment', 'Arcades & amusement centers', false),('entertainment', 'Board games, card games & puzzles', false),('entertainment', 'Escape rooms', false),('entertainment', 'Karaoke', false),('entertainment', 'Movies & television', false),('entertainment', 'Theme parks', false),('entertainment', 'Video gaming', false),('errands', 'Appointment accompaniment', true),('errands', 'Everyday errands', false),('errands', 'Grocery shopping', false),('errands', 'Personal shopping', false),('errands', 'Thrift & antique shopping', false),('events', 'Community events', false),('events', 'Concerts & music festivals', false),('events', 'Nightlife outings', true),('events', 'Professional events', false),('events', 'Social gatherings', false),('events', 'Special occasions', false),('events', 'Sporting events', false),('assistance', 'Gardening & plant care', true),('assistance', 'Home organization', true),('assistance', 'Laundry assistance', true),('assistance', 'Light housekeeping', true),('assistance', 'Meal preparation', true),('assistance', 'Pet care & companionship', true),('fitness', 'Dancing', false),('fitness', 'Fitness accountability', false),('fitness', 'Group fitness classes', false),('fitness', 'Gym workouts', false),('fitness', 'Recreational sports', false),('fitness', 'Running & jogging', false),('fitness', 'Walking', false),('fitness', 'Yoga & stretching', false),('outdoors', 'Beach outings', false),('outdoors', 'Botanical garden visits', false),('outdoors', 'Cycling', false),('outdoors', 'Fishing', false),('outdoors', 'Hiking & nature walks', false),('outdoors', 'Kayaking & paddleboarding', false),('outdoors', 'Picnics & park visits', false),('studying', 'Coworking sessions', false),('studying', 'Library visits', false),('studying', 'Personal projects', false),('studying', 'Productivity accountability', false),('studying', 'Reading together', false),('studying', 'Study sessions', false),('studying', 'Writing sessions', false),('tech', 'Computer assistance', false),('tech', 'Digital literacy', false),('tech', 'Online services assistance', false),('tech', 'Smartphone & tablet assistance', false),('tech', 'Social media assistance', false),('tech', 'Video calling assistance', false),('travel', 'Day trips', false),('travel', 'Local exploration', false),('travel', 'Local guided tours', false),('travel', 'Sightseeing & tourist attractions', false);

create table public.companions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','active','paused')),
  rate_in_person int check (rate_in_person between 500 and 100000),
  rate_video int check (rate_video between 500 and 100000),
  rate_audio int check (rate_audio between 500 and 100000),
  recurring boolean not null default true,
  availability jsonb not null default '{"days":[],"hours":{},"note":""}',
  city text check (char_length(city) <= 60), state text check (char_length(state) <= 40),
  lat double precision check (lat between -90 and 90), lng double precision check (lng between -180 and 180),
  radius_miles int not null default 10 check (radius_miles between 1 and 100),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (status <> 'active' or coalesce(rate_in_person, rate_video, rate_audio) is not null),
  check (status <> 'active' or rate_in_person is null or lat is not null)
);
create table public.companion_activities (
  user_id uuid not null references public.companions(user_id) on delete cascade,
  activity text not null references public.activities(name) on update cascade,
  primary key (user_id, activity)
);
alter table public.companions enable row level security;
alter table public.companion_activities enable row level security;
create policy "own companion" on public.companions for select to authenticated using (user_id = auth.uid());
create policy "own activities" on public.companion_activities for select to authenticated using (user_id = auth.uid());

create table public.booking_series (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  activity text not null references public.activities(name) on update cascade,
  method text not null check (method in ('in_person','video','audio')),
  first_starts_at timestamptz not null, hours numeric not null check (hours between 0.5 and 12), rate_cents int not null,
  location text check (char_length(location) <= 200), note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'requested' check (status in ('requested','active','ended')),
  ended_by uuid, ended_at timestamptz, created_at timestamptz not null default now(),
  check (client_id <> student_id)
);
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  series_id uuid references public.booking_series(id) on delete set null,
  activity text not null references public.activities(name) on update cascade,
  method text not null check (method in ('in_person','video','audio')),
  starts_at timestamptz not null, hours numeric not null check (hours between 0.5 and 12),
  rate_cents int not null, amount_cents int not null check (amount_cents >= 500), fee_cents int not null default 0,
  location text check (char_length(location) <= 200), note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'requested' check (status in ('requested','accepted','declined','paid','completed','cancelled','disputed','refunded')),
  stripe_payment_intent text, stripe_checkout_session text, transfer_id text,
  charge_attempted_at timestamptz, charge_error text,
  paid_at timestamptz, completed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (client_id <> student_id),
  unique (series_id, starts_at)
);
create index bookings_client on public.bookings (client_id, starts_at desc);
create index bookings_student on public.bookings (student_id, starts_at desc);
create table public.reviews (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5), body text not null default '' check (char_length(body) <= 1000),
  created_at timestamptz not null default now()
);
create table private.series_payment (series_id uuid primary key references public.booking_series(id) on delete cascade, customer text not null, payment_method text not null);
alter table public.booking_series enable row level security;
alter table public.bookings enable row level security;
alter table public.reviews enable row level security;
create policy "own series" on public.booking_series for select to authenticated using (auth.uid() in (client_id, student_id));
create policy "own bookings" on public.bookings for select to authenticated using (auth.uid() in (client_id, student_id));
create policy "reviews readable" on public.reviews for select to anon, authenticated using (true);
grant select on public.reviews to anon, authenticated;
alter table private.series_payment enable row level security;

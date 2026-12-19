-- Applied to production as migration 20261212140748 "service_slugs_and_gallery" (exported from supabase_migrations.schema_migrations).
create or replace function public.slugify(p text) returns text language sql immutable set search_path to '' as $$
  select coalesce(nullif(left(trim(both '-' from regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g')), 60), ''), 'service');
$$;

alter table public.services add column if not exists slug text;

create or replace function public.service_set_slug() returns trigger language plpgsql set search_path to '' as $$
declare base text := trim(both '-' from public.slugify(new.title)); candidate text := base; n int := 1;
begin
  if tg_op = 'UPDATE' and new.title is not distinct from old.title and new.slug is not null and new.slug is not distinct from old.slug then return new; end if;
  while exists (select 1 from public.services s where s.student_id = new.student_id and s.slug = candidate and s.id <> new.id) loop
    n := n + 1; candidate := base || '-' || n;
  end loop;
  new.slug := candidate;
  return new;
end $$;

drop trigger if exists service_slug on public.services;
create trigger service_slug before insert or update of title, slug on public.services for each row execute function public.service_set_slug();
update public.services set slug = null;
alter table public.services alter column slug set not null;
create unique index if not exists services_student_slug on public.services (student_id, slug);

create or replace function public.service_card(s public.services) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'student_id', s.student_id, 'slug', s.slug, 'category', s.category, 'subcategory', s.subcategory, 'title', s.title,
    'description', s.description, 'delivery', to_jsonb(s.delivery), 'pricing', s.pricing, 'price_cents', s.price_cents, 'city', s.city, 'state', s.state,
    'radius_miles', s.radius_miles, 'lat', s.lat, 'lng', s.lng, 'availability', s.availability, 'status', s.status, 'created_at', s.created_at,
    'student', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url,
        'college', p.college, 'major', p.major, 'languages', to_jsonb(p.languages), 'joined', p.created_at) from public.profiles p where p.id = s.student_id),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.service_reviews r where r.student_id = s.student_id),
    'reviews', (select count(*) from public.service_reviews r where r.student_id = s.student_id),
    'jobs', (select count(*) from public.service_bookings b where b.student_id = s.student_id and b.status = 'completed'));
$$;
update public.services set photos = '{}' where photos <> '{}';

create or replace function public.service_id_by_path(p_username text, p_slug text) returns uuid language sql stable security definer set search_path to '' as $$
  select s.id from public.services s join public.profiles p on p.id = s.student_id
  where (p.username = lower(p_username) or p.id::text = p_username) and s.slug = lower(p_slug)
    and (s.status = 'active' or s.student_id = auth.uid())
    and (auth.uid() is null or not public.blocked_between(auth.uid(), s.student_id));
$$;
grant execute on function public.service_id_by_path(text, text) to anon, authenticated;

alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username not in
  ('admin','api','bookings','explore','help','legal','messages','notifications','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search')) not valid;

create table if not exists public.profile_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  url text not null check (url ~ '^https://'),
  caption text not null default '' check (char_length(caption) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists profile_photos_user on public.profile_photos (user_id, created_at desc);
alter table public.profile_photos enable row level security;

drop policy if exists "gallery visible" on public.profile_photos;
drop policy if exists "gallery own add" on public.profile_photos;
drop policy if exists "gallery own edit" on public.profile_photos;
drop policy if exists "gallery own remove" on public.profile_photos;
create policy "gallery visible" on public.profile_photos for select to anon, authenticated
  using (auth.uid() is null or not public.blocked_between(auth.uid(), user_id));
create policy "gallery own add" on public.profile_photos for insert to authenticated
  with check (user_id = auth.uid() and (select count(*) from public.profile_photos x where x.user_id = auth.uid()) < 60);
create policy "gallery own edit" on public.profile_photos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "gallery own remove" on public.profile_photos for delete to authenticated using (user_id = auth.uid());
grant select on public.profile_photos to anon, authenticated;
grant insert, update (caption), delete on public.profile_photos to authenticated;

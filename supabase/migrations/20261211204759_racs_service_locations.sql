-- Applied to production as migration 20261211204759 "racs_service_locations" (exported from supabase_migrations.schema_migrations).
create extension if not exists postgis with schema extensions;

-- Approximate point for in-person services (rounded to ~0.5 mile by the app before saving).
alter table public.services add column if not exists lat double precision check (lat between -90 and 90),
  add column if not exists lng double precision check (lng between -180 and 180);
create index if not exists services_geo on public.services using gist ((extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography)) where lat is not null;

create or replace function public.service_card(s public.services) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'student_id', s.student_id, 'category', s.category, 'subcategory', s.subcategory, 'title', s.title,
    'description', s.description, 'delivery', to_jsonb(s.delivery), 'pricing', s.pricing, 'price_cents', s.price_cents, 'city', s.city, 'state', s.state,
    'radius_miles', s.radius_miles, 'lat', s.lat, 'lng', s.lng, 'availability', s.availability, 'photos', to_jsonb(s.photos), 'status', s.status, 'created_at', s.created_at,
    'student', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url,
        'college', p.college, 'major', p.major, 'languages', to_jsonb(p.languages), 'joined', p.created_at) from public.profiles p where p.id = s.student_id),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.service_reviews r where r.student_id = s.student_id),
    'reviews', (select count(*) from public.service_reviews r where r.student_id = s.student_id),
    'jobs', (select count(*) from public.service_bookings b where b.student_id = s.student_id and b.status = 'completed'));
$$;
revoke all on function public.service_card(public.services) from public, anon, authenticated;

-- Optional origin: adds distance_miles, and with p_miles keeps in-person services within that distance (remote services always pass).
create or replace function public.browse_services_near(p_lat double precision, p_lng double precision, p_miles double precision default null, p_category text default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  with o as (select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography g)
  select coalesce(jsonb_agg(public.service_card(s) || jsonb_build_object('distance_miles', d.mi) order by d.mi nulls last), '[]'::jsonb)
  from public.services s, o,
    lateral (select case when s.lat is null then null else round((extensions.st_distance(o.g, extensions.st_setsrid(extensions.st_makepoint(s.lng, s.lat), 4326)::extensions.geography) / 1609.344)::numeric, 1) end mi) d
  where s.status = 'active'
    and (p_category is null or s.category = p_category)
    and (auth.uid() is null or not public.blocked_between(auth.uid(), s.student_id))
    and (p_miles is null or 'remote' = any(s.delivery) or (d.mi is not null and d.mi <= p_miles));
$$;
grant execute on function public.browse_services_near(double precision, double precision, double precision, text) to anon, authenticated;

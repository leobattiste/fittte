-- Cards say if a barber is open now or when they open: the weekly hours, and the end of any time off that covers this moment.
-- Only adds two fields to the card; nothing stored changes.
create or replace function private.hb_card(b public.barbers, p_lat double precision, p_lng double precision) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', b.user_id, 'name', private.hb_name(b.user_id), 'username', p.username, 'avatar_url', p.avatar_url, 'status', b.status,
    'cover_url', (select f.url from public.barber_photos f where f.user_id = b.user_id order by f.featured desc, f.sort, f.created_at limit 1),
    'gallery', (select coalesce(jsonb_agg(x.url order by x.featured desc, x.sort, x.created_at), '[]') from (select f.url, f.featured, f.sort, f.created_at from public.barber_photos f where f.user_id = b.user_id order by f.featured desc, f.sort, f.created_at limit 8) x),
    'place', b.place, 'travel_miles', case when b.place = 'mobile' then b.travel_miles end, 'specialties', to_jsonb(b.specialties),
    'shop_name', nullif(b.shop_name, ''), 'address', case when b.place = 'shop' then b.address end, 'city', b.city, 'state', b.state, 'lat', g.lat, 'lng', g.lng, 'timezone', b.timezone, 'years', b.years, 'languages', to_jsonb(p.languages),
    'instant', b.instant, 'cancel_hours', b.cancel_hours,
    'from_cents', (select min(s.price_cents) from public.barber_services s where s.user_id = b.user_id and s.active),
    'categories', coalesce((select jsonb_agg(distinct s.category) from public.barber_services s where s.user_id = b.user_id and s.active), '[]'),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.barber_reviews r where r.barber_id = b.user_id),
    'reviews', (select count(*) from public.barber_reviews r where r.barber_id = b.user_id),
    'miles', case when p_lat is null or g.lat is null then null else private.hb_miles(p_lat, p_lng, g.lat, g.lng) end,
    'next', case when b.status = 'live' then (select s from private.hb_slots(b.user_id, (select min(v.minutes) from public.barber_services v where v.user_id = b.user_id and v.active), current_date, 14, null, 1) s) end,
    'hours', b.hours, 'away_until', (select max(o.ends_at) from public.barber_time_off o where o.user_id = b.user_id and o.starts_at <= now() and o.ends_at > now()),
    'saved', exists (select 1 from public.saved_barbers v where v.user_id = auth.uid() and v.barber_id = b.user_id))
  from public.profiles p, lateral (select case when b.place = 'shop' then b.lat else round(b.lat::numeric, 2)::double precision end lat, case when b.place = 'shop' then b.lng else round(b.lng::numeric, 2)::double precision end lng) g where p.id = b.user_id;
$$;

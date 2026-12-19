-- Applied to production as migration 20261217183825 "partner_traits" (exported from supabase_migrations.schema_migrations).
alter table public.companions add column if not exists experience text check (experience in ('beginner','intermediate','advanced')),
  add column if not exists goals text[] not null default '{}', add column if not exists intensity text check (intensity in ('low','moderate','high')),
  add column if not exists environments text[] not null default '{}', add column if not exists gender text check (gender in ('male','female'));

CREATE OR REPLACE FUNCTION public.companion_card(c companions, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'user_id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url, 'bio', p.bio,
    'college', case when v.ok then p.college end, 'major', case when v.ok then p.major end,
    'languages', case when v.ok then to_jsonb(p.languages) else '[]'::jsonb end,
    'status', c.status, 'rates', jsonb_build_object('in_person', c.rate_in_person, 'video', c.rate_video, 'audio', c.rate_audio),
    'recurring', c.recurring, 'availability', c.availability, 'city', c.city, 'state', c.state, 'lat', c.lat, 'lng', c.lng, 'radius_miles', c.radius_miles,
    'experience', c.experience, 'goals', to_jsonb(c.goals), 'intensity', c.intensity, 'environments', to_jsonb(c.environments), 'gender', c.gender,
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
$function$;

CREATE OR REPLACE FUNCTION public.save_companion(p jsonb, p_activities text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare me uuid := auth.uid(); st text := coalesce(p->>'status', 'draft');
  g text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'goals','[]')) x), '{}');
  e text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'environments','[]')) x), '{}');
begin
  if me is null or not public.is_student(me) then raise exception 'Become a partner first'; end if;
  if st not in ('draft','active','paused') then raise exception 'Unknown status'; end if;
  if exists (select 1 from unnest(coalesce(p_activities, '{}')) a where a not in (select name from public.activities)) then raise exception 'Pick activities from the list'; end if;
  if st = 'active' and cardinality(coalesce(p_activities, '{}')) = 0 then raise exception 'Pick at least one activity'; end if;
  if not g <@ array['muscle','weight_loss','endurance','health','strength'] then raise exception 'Pick goals from the list'; end if;
  if not e <@ array['gym','outdoors','home','studio'] then raise exception 'Pick places from the list'; end if;
  insert into public.companions as c (user_id, status, rate_in_person, rate_video, rate_audio, recurring, availability, city, state, lat, lng, radius_miles,
    experience, goals, intensity, environments, gender, updated_at)
  values (me, st, (p->>'rate_in_person')::int, (p->>'rate_video')::int, (p->>'rate_audio')::int, coalesce((p->>'recurring')::boolean, true),
    coalesce(p->'availability', '{"days":[],"hours":{},"note":""}'), left(p->>'city', 60), left(p->>'state', 40), (p->>'lat')::float8, (p->>'lng')::float8,
    coalesce((p->>'radius_miles')::int, 10), nullif(p->>'experience',''), g, nullif(p->>'intensity',''), e, nullif(p->>'gender',''), now())
  on conflict (user_id) do update set status = excluded.status, rate_in_person = excluded.rate_in_person, rate_video = excluded.rate_video,
    rate_audio = excluded.rate_audio, recurring = excluded.recurring, availability = excluded.availability, city = excluded.city, state = excluded.state,
    lat = excluded.lat, lng = excluded.lng, radius_miles = excluded.radius_miles, experience = excluded.experience, goals = excluded.goals,
    intensity = excluded.intensity, environments = excluded.environments, gender = excluded.gender, updated_at = now();
  delete from public.companion_activities where user_id = me;
  insert into public.companion_activities (user_id, activity) select me, a from unnest(coalesce(p_activities, '{}')) a on conflict do nothing;
end $function$;

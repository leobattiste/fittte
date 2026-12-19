-- Applied to production as migration 20261219125555 "partner_application_v2" (exported from supabase_migrations.schema_migrations).
-- Partner application v2: a tabbed application saved as a draft, an optional ID check, a required one-time fee,
-- and listing only after the fee is paid (in live mode) and the application is submitted.

-- 1) Application record: draft, private personal details, submission, and which Stripe mode each result came from.
alter table private.partner_applications
  add column if not exists draft jsonb not null default '{}'::jsonb,
  add column if not exists started_at timestamptz,
  add column if not exists submitted_at timestamptz,
  add column if not exists full_name text,
  add column if not exists birthdate date,
  add column if not exists phone text,
  add column if not exists identity_livemode boolean,
  add column if not exists fee_livemode boolean,
  add column if not exists fee_amount integer;
alter table private.partner_applications alter column updated_at set default now();

-- 2) What clients can book a partner for, and booking rules.
alter table public.companions
  add column if not exists services text[] not null default '{}',
  add column if not exists min_hours numeric not null default 1,
  add column if not exists notice_hours integer not null default 1;

create table if not exists public.partner_services (slug text primary key, label text not null, sort int not null);
insert into public.partner_services (slug, label, sort) values
  ('companionship', 'Workout companionship', 1), ('accountability', 'Accountability', 2),
  ('motivation', 'Motivation', 3), ('assistance', 'Workout assistance', 4), ('new_activities', 'Trying something new', 5)
on conflict (slug) do update set label = excluded.label, sort = excluded.sort;
alter table public.partner_services enable row level security;
drop policy if exists "services readable" on public.partner_services;
create policy "services readable" on public.partner_services for select to anon, authenticated using (true);

-- Safe readers for untrusted draft JSON: a non-array reads as empty, a non-number as null.
CREATE OR REPLACE FUNCTION private.jarr(j jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $f$
  select case when jsonb_typeof(j) = 'array' then coalesce((select array_agg(x #>> '{}') from jsonb_array_elements(j) x where jsonb_typeof(x) = 'string'), '{}') else '{}'::text[] end;
$f$;
CREATE OR REPLACE FUNCTION private.jnum(t text) RETURNS numeric LANGUAGE plpgsql IMMUTABLE AS $f$
begin return t::numeric; exception when others then return null; end $f$;
CREATE OR REPLACE FUNCTION private.jobj(j jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $f$
  select case when jsonb_typeof(j) = 'object' then j else '{}'::jsonb end;
$f$;

-- 3) Server-side validation of a draft. Returns the problems, one per missing or invalid field (empty = complete).
CREATE OR REPLACE FUNCTION private.partner_draft_problems(d jsonb)
 RETURNS text[] LANGUAGE plpgsql STABLE SET search_path TO 'public', 'private'
AS $function$
declare
  pe jsonb := private.jobj(d->'personal'); pr jsonb := private.jobj(d->'profile'); av jsonb := private.jobj(d->'availability'); pc jsonb := private.jobj(d->'pricing');
  acts text[] := private.jarr(d->'activities'); svcs text[] := private.jarr(d->'services'); langs text[] := private.jarr(pr->'languages');
  envs text[] := private.jarr(av->'environments'); days text[] := private.jarr(av->'days');
  out text[] := '{}'; dob date; digits text; rate int; dd text;
begin
  -- Personal information
  if length(trim(coalesce(pe->>'fullName', ''))) < 3 or position(' ' in trim(coalesce(pe->>'fullName', ''))) = 0 then out := array_append(out, 'personal.fullName'); end if;
  begin dob := (pe->>'birthdate')::date; exception when others then dob := null; end;
  if dob is null or dob > (current_date - interval '18 years')::date or dob < (current_date - interval '100 years')::date then out := array_append(out, 'personal.birthdate'); end if;
  if coalesce(pe->>'gender', '') not in ('male', 'female', 'nonbinary', 'prefer_not') then out := array_append(out, 'personal.gender'); end if;
  if coalesce(pe->>'city', '') = '' or private.jnum(pe->>'lat') is null then out := array_append(out, 'personal.location'); end if;
  digits := regexp_replace(coalesce(pe->>'phone', ''), '\D', '', 'g');
  if length(digits) < 10 or length(digits) > 15 then out := array_append(out, 'personal.phone'); end if;
  -- Profile
  if coalesce(pr->>'avatarUrl', '') !~ '^https://' then out := array_append(out, 'profile.avatar'); end if;
  if length(trim(coalesce(pr->>'bio', ''))) < 40 then out := array_append(out, 'profile.bio'); end if;
  if cardinality(langs) = 0 then out := array_append(out, 'profile.languages'); end if;
  if coalesce(pr->>'experience', '') not in ('beginner', 'intermediate', 'advanced') then out := array_append(out, 'profile.experience'); end if;
  if coalesce(pr->>'intensity', '') not in ('low', 'moderate', 'high') then out := array_append(out, 'profile.intensity'); end if;
  -- Activities (from the catalog, up to 3 categories)
  if cardinality(acts) = 0 or exists (select 1 from unnest(acts) a where a not in (select name from public.activities))
     or (select count(distinct category) from public.activities where name = any(acts)) > 3 then out := array_append(out, 'activities'); end if;
  -- Services
  if cardinality(svcs) = 0 or exists (select 1 from unnest(svcs) s where s not in (select slug from public.partner_services)) then out := array_append(out, 'services'); end if;
  -- Availability
  if cardinality(days) = 0 or exists (select 1 from unnest(days) x where x not in ('mon','tue','wed','thu','fri','sat','sun')) then out := array_append(out, 'availability.days'); end if;
  foreach dd in array days loop
    if jsonb_typeof(av->'hours') <> 'object' or coalesce(av->'hours'->dd->>'from', '') = '' or coalesce(av->'hours'->dd->>'to', '') = '' or (av->'hours'->dd->>'from') >= (av->'hours'->dd->>'to') then
      out := array_append(out, 'availability.hours'); exit; end if;
  end loop;
  if cardinality(envs) = 0 or not envs <@ array['gym','outdoors','home','studio'] then out := array_append(out, 'availability.environments'); end if;
  if coalesce(av->>'city', '') = '' or private.jnum(av->>'lat') is null then out := array_append(out, 'availability.area'); end if;
  if coalesce(private.jnum(av->>'radiusMiles'), 0) not in (5, 10, 15, 25, 50) then out := array_append(out, 'availability.radius'); end if;
  -- Pricing
  rate := round(private.jnum(pc->>'rateCents'));
  if rate is null or rate < 500 or rate > 100000 then out := array_append(out, 'pricing.rate'); end if;
  if coalesce(private.jnum(pc->>'minHours'), 0) not in (1, 1.5, 2, 3) then out := array_append(out, 'pricing.minHours'); end if;
  if coalesce(private.jnum(pc->>'noticeHours'), 0) not in (1, 2, 12, 24, 48) then out := array_append(out, 'pricing.notice'); end if;
  return out;
exception when others then
  return array['draft'];
end $function$;

-- 4) The signed-in user's application, for the tabs and the "Continue partner application" label.
CREATE OR REPLACE FUNCTION public.my_partner_application()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
  select case when a.user_id is null then null else jsonb_build_object(
    'draft', a.draft, 'started', a.started_at is not null, 'submitted', a.submitted_at is not null, 'submitted_at', a.submitted_at,
    'identity', coalesce(case when a.identity_livemode is false and a.identity_status = 'verified' then 'none' else a.identity_status end, 'none'),
    'identity_error', a.identity_error,
    'fee_paid', a.fee_paid_at is not null and a.fee_livemode is true, 'fee_paid_test', a.fee_paid_at is not null and a.fee_livemode is false,
    'problems', to_jsonb(private.partner_draft_problems(a.draft))) end
  from (select auth.uid() uid) me left join private.partner_applications a on a.user_id = me.uid;
$function$;

-- 5) Autosave. Keeps private details in their own columns too.
CREATE OR REPLACE FUNCTION public.save_partner_application(p_draft jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare me uuid := auth.uid(); dob date;
begin
  if me is null then raise exception 'Sign in to save your application'; end if;
  if jsonb_typeof(p_draft) <> 'object' or length(p_draft::text) > 40000 then raise exception 'That application is too large to save'; end if;
  begin dob := (p_draft->'personal'->>'birthdate')::date; exception when others then dob := null; end;
  insert into private.partner_applications (user_id, draft, started_at, full_name, birthdate, phone, updated_at)
  values (me, p_draft, now(), left(nullif(trim(p_draft->'personal'->>'fullName'), ''), 120), dob, left(nullif(trim(p_draft->'personal'->>'phone'), ''), 32), now())
  on conflict (user_id) do update set draft = excluded.draft, started_at = coalesce(partner_applications.started_at, now()),
    full_name = excluded.full_name, birthdate = excluded.birthdate, phone = excluded.phone, updated_at = now();
  return to_jsonb(private.partner_draft_problems(p_draft));
end $function$;

-- 6) Publish the application: copy the draft into the public profile and partner profile, then list it.
--    Only after the fee is paid in live mode and the draft is complete. Safe to call more than once.
CREATE OR REPLACE FUNCTION private.finalize_partner_application(p_user uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare a private.partner_applications; d jsonb; pe jsonb; pr jsonb; av jsonb; pc jsonb; g text; u text;
begin
  select * into a from private.partner_applications where user_id = p_user for update;
  if not found or a.fee_paid_at is null or a.fee_livemode is not true then return false; end if;
  if cardinality(private.partner_draft_problems(a.draft)) > 0 then return false; end if;
  d := a.draft; pe := d->'personal'; pr := d->'profile'; av := d->'availability'; pc := d->'pricing';
  g := case when pe->>'gender' in ('male', 'female') then pe->>'gender' end;
  update public.profiles set
    bio = left(trim(pr->>'bio'), 600), avatar_url = pr->>'avatarUrl',
    languages = (select array_agg(x) from jsonb_array_elements_text(pr->'languages') x),
    city = left(pe->>'city', 60), state = left(pe->>'state', 40), birthdate = a.birthdate,
    first_name = coalesce(nullif(first_name, ''), split_part(trim(pe->>'fullName'), ' ', 1)),
    student_verified_at = coalesce(student_verified_at, now())
  where id = p_user;
  insert into public.companions as c (user_id, status, rate_in_person, recurring, availability, city, state, lat, lng, radius_miles,
    experience, goals, intensity, environments, gender, services, min_hours, notice_hours, updated_at)
  values (p_user, 'active', (pc->>'rateCents')::int, coalesce((pc->>'weekly')::boolean, true),
    jsonb_build_object('days', av->'days', 'hours', av->'hours', 'note', left(coalesce(av->>'note', ''), 120)),
    left(av->>'city', 60), left(av->>'state', 40), (av->>'lat')::float8, (av->>'lng')::float8, (av->>'radiusMiles')::int,
    pr->>'experience', coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(pr->'goals', '[]')) x where x in ('muscle','weight_loss','endurance','health','strength')), '{}'),
    pr->>'intensity', (select array_agg(x) from jsonb_array_elements_text(av->'environments') x), g,
    (select array_agg(x) from jsonb_array_elements_text(d->'services') x), (pc->>'minHours')::numeric, (pc->>'noticeHours')::int, now())
  on conflict (user_id) do update set status = case when c.status = 'paused' then 'paused' else 'active' end,
    rate_in_person = excluded.rate_in_person, recurring = excluded.recurring, availability = excluded.availability, city = excluded.city, state = excluded.state,
    lat = excluded.lat, lng = excluded.lng, radius_miles = excluded.radius_miles, experience = excluded.experience, goals = excluded.goals,
    intensity = excluded.intensity, environments = excluded.environments, gender = excluded.gender, services = excluded.services,
    min_hours = excluded.min_hours, notice_hours = excluded.notice_hours, updated_at = now();
  delete from public.companion_activities where user_id = p_user;
  insert into public.companion_activities (user_id, activity) select p_user, x from jsonb_array_elements_text(d->'activities') x on conflict do nothing;
  -- Additional photos (up to 6) become profile photos the first time.
  if a.submitted_at is null then
    for u in select x from jsonb_array_elements_text(coalesce(pr->'photos', '[]')) x where x ~ '^https://' limit 6 loop
      insert into public.profile_photos (user_id, url) values (p_user, u);
    end loop;
  end if;
  update private.partner_applications set submitted_at = coalesce(submitted_at, now()), updated_at = now() where user_id = p_user;
  return true;
end $function$;

-- 7) Submit from the app (when the fee was already paid). Returns what's still missing, if anything.
CREATE OR REPLACE FUNCTION public.submit_partner_application()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare me uuid := auth.uid(); a private.partner_applications; probs text[];
begin
  if me is null then raise exception 'Sign in to submit'; end if;
  select * into a from private.partner_applications where user_id = me;
  if not found then raise exception 'Start your application first'; end if;
  probs := private.partner_draft_problems(a.draft);
  if cardinality(probs) > 0 then return jsonb_build_object('submitted', false, 'problems', to_jsonb(probs)); end if;
  if a.fee_paid_at is null or a.fee_livemode is not true then return jsonb_build_object('submitted', false, 'problems', '["fee"]'::jsonb); end if;
  return jsonb_build_object('submitted', private.finalize_partner_application(me), 'problems', '[]'::jsonb);
end $function$;

-- 8) Fee and ID results record which Stripe mode they came from. Sandbox results never list anyone.
DROP FUNCTION IF EXISTS public.server_mark_partner_fee(text, uuid, text);
CREATE OR REPLACE FUNCTION public.server_mark_partner_fee(p_secret text, p_user uuid, p_session text, p_livemode boolean, p_amount integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare done boolean;
begin
  perform private.check_secret(p_secret);
  insert into private.partner_applications (user_id, fee_session, fee_paid_at, fee_livemode, fee_amount) values (p_user, p_session, now(), p_livemode, p_amount)
  on conflict (user_id) do update set
    fee_session = case when partner_applications.fee_livemode is true then partner_applications.fee_session else excluded.fee_session end,
    fee_paid_at = case when partner_applications.fee_livemode is true then partner_applications.fee_paid_at else now() end,
    fee_livemode = coalesce(partner_applications.fee_livemode, false) or excluded.fee_livemode,
    fee_amount = case when partner_applications.fee_livemode is true then partner_applications.fee_amount else excluded.fee_amount end,
    updated_at = now();
  done := private.finalize_partner_application(p_user);
  return jsonb_build_object('submitted', done);
end $function$;

DROP FUNCTION IF EXISTS public.server_set_identity(text, uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.server_set_identity(p_secret text, p_user uuid, p_session text, p_status text, p_error text DEFAULT NULL::text, p_livemode boolean DEFAULT true)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  insert into private.partner_applications (user_id, identity_session, identity_status, identity_error, identity_livemode) values (p_user, p_session, p_status, p_error, p_livemode)
  on conflict (user_id) do update set
    identity_session = case when partner_applications.identity_status = 'verified' and partner_applications.identity_livemode is true then partner_applications.identity_session else excluded.identity_session end,
    identity_status = case when partner_applications.identity_status = 'verified' and partner_applications.identity_livemode is true then 'verified' else excluded.identity_status end,
    identity_error = case when partner_applications.identity_status = 'verified' and partner_applications.identity_livemode is true then null else excluded.identity_error end,
    identity_livemode = case when partner_applications.identity_status = 'verified' and partner_applications.identity_livemode is true then true else excluded.identity_livemode end,
    updated_at = now();
end $function$;

-- Approval now happens only through finalize_partner_application (fee paid live + complete application).
CREATE OR REPLACE FUNCTION private.maybe_approve_partner(p_user uuid)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$ select private.finalize_partner_application(p_user); $function$;

CREATE OR REPLACE FUNCTION public.server_partner_application(p_secret text, p_user uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return (select to_jsonb(a) - 'draft' - 'phone' - 'birthdate' || jsonb_build_object('problems', to_jsonb(private.partner_draft_problems(a.draft)),
      'approved', (select student_verified_at is not null from public.profiles where id = p_user))
    from private.partner_applications a where a.user_id = p_user);
end $function$;

-- 9) Account summary: application status for labels everywhere.
CREATE OR REPLACE FUNCTION public.my_account()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'city', p.city, 'state', p.state,
    'career', p.career, 'interests', to_jsonb(p.interests), 'languages', to_jsonb(p.languages), 'links', p.links,
    'partner', p.student_verified_at is not null, 'student', p.student_verified_at is not null,
    'allow_requests', p.allow_requests, 'is_private', p.is_private, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'application', (select jsonb_build_object(
        'identity', coalesce(case when a.identity_livemode is false and a.identity_status = 'verified' then 'none' else a.identity_status end, 'none'),
        'identity_error', a.identity_error, 'fee_paid', a.fee_paid_at is not null and a.fee_livemode is true,
        'started', a.started_at is not null, 'submitted', a.submitted_at is not null)
      from private.partner_applications a where a.user_id = p.id),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$function$;

-- 10) Public partner cards: only approved partners, with services, booking rules and a live ID-verified badge.
CREATE OR REPLACE FUNCTION public.companion_card(c companions, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'user_id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url, 'bio', p.bio,
    'languages', case when v.ok then to_jsonb(p.languages) else '[]'::jsonb end,
    'status', c.status, 'rates', jsonb_build_object('in_person', c.rate_in_person, 'video', c.rate_video, 'audio', c.rate_audio),
    'recurring', c.recurring, 'availability', c.availability, 'city', c.city, 'state', c.state, 'lat', c.lat, 'lng', c.lng, 'radius_miles', c.radius_miles,
    'experience', c.experience, 'goals', to_jsonb(c.goals), 'intensity', c.intensity, 'environments', to_jsonb(c.environments), 'gender', c.gender,
    'services', to_jsonb(c.services), 'min_hours', c.min_hours, 'notice_hours', c.notice_hours,
    'id_verified', exists (select 1 from private.partner_applications a where a.user_id = c.user_id and a.identity_status = 'verified' and a.identity_livemode is true),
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

CREATE OR REPLACE FUNCTION public.browse_companions(p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(public.companion_card(c, p_lat, p_lng) order by c.updated_at desc), '[]'::jsonb)
  from public.companions c join public.profiles p on p.id = c.user_id and p.student_verified_at is not null
  where c.status = 'active' and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$function$;

CREATE OR REPLACE FUNCTION public.companion_detail(p_user uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select public.companion_card(c) || jsonb_build_object('review_list', coalesce((select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'created_at', r.created_at,
      'author', (select coalesce(nullif(p2.display_name,''), p2.first_name) from public.profiles p2 where p2.id = r.author_id)) order by r.created_at desc)
      from (select * from public.reviews r2 where r2.student_id = c.user_id order by r2.created_at desc limit 20) r), '[]'::jsonb))
  from public.companions c join public.profiles p on p.id = c.user_id
  where c.user_id = p_user and ((c.status = 'active' and p.student_verified_at is not null) or c.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$function$;

-- 11) Partner editor (approved partners) also saves services and booking rules.
CREATE OR REPLACE FUNCTION public.save_companion(p jsonb, p_activities text[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare me uuid := auth.uid(); st text := coalesce(p->>'status', 'draft');
  g text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'goals','[]')) x), '{}');
  e text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'environments','[]')) x), '{}');
  s text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'services','[]')) x), '{}');
  mh numeric := coalesce((p->>'min_hours')::numeric, 1); nh int := coalesce((p->>'notice_hours')::int, 1);
begin
  if me is null or not public.is_student(me) then raise exception 'Become a partner first'; end if;
  if st not in ('draft','active','paused') then raise exception 'Unknown status'; end if;
  if exists (select 1 from unnest(coalesce(p_activities, '{}')) a where a not in (select name from public.activities)) then raise exception 'Pick activities from the list'; end if;
  if (select count(distinct category) from public.activities where name = any(coalesce(p_activities, '{}'))) > 3 then raise exception 'Pick activities from up to 3 categories'; end if;
  if st = 'active' and cardinality(coalesce(p_activities, '{}')) = 0 then raise exception 'Pick at least one activity'; end if;
  if st = 'active' and cardinality(s) = 0 then raise exception 'Pick at least one service'; end if;
  if not g <@ array['muscle','weight_loss','endurance','health','strength'] then raise exception 'Pick goals from the list'; end if;
  if not e <@ array['gym','outdoors','home','studio'] then raise exception 'Pick places from the list'; end if;
  if exists (select 1 from unnest(s) x where x not in (select slug from public.partner_services)) then raise exception 'Pick services from the list'; end if;
  if mh not in (1, 1.5, 2, 3) then raise exception 'Pick a minimum booking length from the list'; end if;
  if nh not in (1, 2, 12, 24, 48) then raise exception 'Pick how much notice you need from the list'; end if;
  insert into public.companions as c (user_id, status, rate_in_person, rate_video, rate_audio, recurring, availability, city, state, lat, lng, radius_miles,
    experience, goals, intensity, environments, gender, services, min_hours, notice_hours, updated_at)
  values (me, st, (p->>'rate_in_person')::int, null, null, coalesce((p->>'recurring')::boolean, true),
    coalesce(p->'availability', '{"days":[],"hours":{},"note":""}'), left(p->>'city', 60), left(p->>'state', 40), (p->>'lat')::float8, (p->>'lng')::float8,
    coalesce((p->>'radius_miles')::int, 10), nullif(p->>'experience',''), g, nullif(p->>'intensity',''), e, nullif(p->>'gender',''), s, mh, nh, now())
  on conflict (user_id) do update set status = excluded.status, rate_in_person = excluded.rate_in_person, rate_video = null,
    rate_audio = null, recurring = excluded.recurring, availability = excluded.availability, city = excluded.city, state = excluded.state,
    lat = excluded.lat, lng = excluded.lng, radius_miles = excluded.radius_miles, experience = excluded.experience, goals = excluded.goals,
    intensity = excluded.intensity, environments = excluded.environments, gender = excluded.gender, services = excluded.services,
    min_hours = excluded.min_hours, notice_hours = excluded.notice_hours, updated_at = now();
  delete from public.companion_activities where user_id = me;
  insert into public.companion_activities (user_id, activity) select me, a from unnest(coalesce(p_activities, '{}')) a on conflict do nothing;
end $function$;

-- 12) Bookings respect the partner's minimum length and notice, and only approved partners can be booked.
CREATE OR REPLACE FUNCTION public.request_companion_booking(p_student uuid, p_activity text, p_method text, p_starts timestamp with time zone, p_hours numeric, p_location text, p_note text, p_weekly boolean DEFAULT false)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare c public.companions; rate int; sid uuid; bid uuid; hrs numeric := greatest(least(coalesce(p_hours, 1), 12), 0.5);
begin
  if auth.uid() is null then raise exception 'Sign in to book'; end if;
  select * into c from public.companions where user_id = p_student and status = 'active';
  if not found or not public.is_student(p_student) then raise exception 'This partner isn''t taking bookings right now'; end if;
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

-- 13) Admin view of partner applications and their payment status (no private details).
CREATE OR REPLACE FUNCTION public.admin_partner_applications()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'user_id', a.user_id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
      'started_at', a.started_at, 'updated_at', a.updated_at, 'submitted_at', a.submitted_at,
      'identity', coalesce(a.identity_status, 'none'), 'identity_live', a.identity_livemode is true,
      'fee_paid', a.fee_paid_at is not null, 'fee_live', a.fee_livemode is true, 'fee_amount', a.fee_amount,
      'missing', cardinality(private.partner_draft_problems(a.draft)),
      'payouts', (select bool_or(pa.charges_enabled) from private.payout_accounts pa where pa.user_id = a.user_id),
      'approved', p.student_verified_at is not null) order by a.updated_at desc)
    from private.partner_applications a join public.profiles p on p.id = a.user_id), '[]'::jsonb);
end $function$;

-- Admin view of recent payments recorded on bookings.
CREATE OR REPLACE FUNCTION public.admin_booking_payments()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'status', b.status, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents,
      'starts_at', b.starts_at, 'paid_at', b.paid_at, 'charge_error', b.charge_error, 'payment_intent', b.stripe_payment_intent,
      'client', (select coalesce(nullif(display_name, ''), first_name) from public.profiles where id = b.client_id),
      'partner', (select coalesce(nullif(display_name, ''), first_name) from public.profiles where id = b.student_id)) order by b.updated_at desc)
    from (select * from public.bookings order by updated_at desc limit 100) b), '[]'::jsonb);
end $function$;

-- Grants: signed-in users only for user functions; server functions stay secret-gated.
revoke execute on function public.my_partner_application() from public, anon;
revoke execute on function public.save_partner_application(jsonb) from public, anon;
revoke execute on function public.submit_partner_application() from public, anon;
revoke execute on function public.admin_partner_applications() from public, anon;
revoke execute on function public.admin_booking_payments() from public, anon;
grant execute on function public.my_partner_application() to authenticated;
grant execute on function public.save_partner_application(jsonb) to authenticated;
grant execute on function public.submit_partner_application() to authenticated;
grant execute on function public.admin_partner_applications() to authenticated;
grant execute on function public.admin_booking_payments() to authenticated;
revoke execute on function private.partner_draft_problems(jsonb) from public, anon, authenticated;
revoke execute on function private.jarr(jsonb), private.jnum(text), private.jobj(jsonb) from public, anon, authenticated;
revoke execute on function private.finalize_partner_application(uuid) from public, anon, authenticated;

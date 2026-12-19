-- Applied to production as migration 20261210135203 "student_profile_fields" (exported from supabase_migrations.schema_migrations).
alter table public.profiles
  add column if not exists major text check (char_length(major) <= 80),
  add column if not exists degree text check (degree in ('associate','bachelor','master','doctorate')),
  add column if not exists academic_year text check (academic_year in ('freshman','sophomore','junior','senior','graduate')),
  add column if not exists grad_year int check (grad_year between 2000 and 2100),
  add column if not exists career text check (char_length(career) <= 200),
  add column if not exists interests text[] not null default '{}' check (cardinality(interests) <= 10),
  add column if not exists links jsonb not null default '{}'::jsonb check (jsonb_typeof(links) = 'object');

alter table public.profiles drop constraint if exists profiles_college_len;
alter table public.profiles add constraint profiles_college_len check (char_length(college) <= 100);

grant update (major, degree, academic_year, grad_year, career, interests, links) on public.profiles to authenticated;

create or replace function public.public_profile(p_username text)
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'bio',p.bio,
    'avatar_url',p.avatar_url,'college',p.college,'verified',p.student_verified_at is not null,'joined',p.created_at,'allow_requests',p.allow_requests,
    'major',p.major,'degree',p.degree,'academic_year',p.academic_year,'grad_year',p.grad_year,'city',p.city,'state',p.state,
    'career',p.career,'interests',to_jsonb(p.interests),'links',p.links,
    'followers',(select count(*) from public.follows f where f.followee_id=p.id),
    'following',(select count(*) from public.follows f where f.follower_id=p.id),
    'i_follow',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=p.id),
    'supported',(select count(distinct d.campaign_id) from public.donations d where d.donor_id=p.id and not d.anonymous and not d.test and d.net_amount_cents>0),
    'campaigns',coalesce((select jsonb_agg(public.campaign_card(c) order by c.created_at desc) from public.campaigns c where c.student_id=p.id and (c.status in ('active','closed') or c.student_id=auth.uid())),'[]'))
  from public.profiles p where (p.username=lower(p_username) or p.id::text=p_username) and (auth.uid() is null or not public.blocked_between(auth.uid(),p.id));
$function$;

create or replace function public.my_account()
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'college', p.college, 'school_email', p.school_email,
    'major', p.major, 'degree', p.degree, 'academic_year', p.academic_year, 'grad_year', p.grad_year, 'city', p.city, 'state', p.state,
    'career', p.career, 'interests', to_jsonb(p.interests), 'links', p.links,
    'student', p.student_verified_at is not null, 'allow_requests', p.allow_requests, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'saved', coalesce((select jsonb_agg(s.campaign_id) from saved_campaigns s where s.user_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'campaigns', coalesce((select jsonb_agg(public.campaign_card(c) order by c.created_at desc) from campaigns c where c.student_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'pending_code_email', (select sc.email from private.school_codes sc where sc.user_id = p.id and sc.expires_at > now()),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$function$;

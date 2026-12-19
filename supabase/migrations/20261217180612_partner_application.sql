-- Applied to production as migration 20261217180612 "partner_application" (exported from supabase_migrations.schema_migrations).
create table if not exists private.partner_applications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  identity_session text, identity_status text not null default 'none' check (identity_status in ('none','pending','verified','failed')),
  identity_error text, fee_session text, fee_paid_at timestamptz, updated_at timestamptz not null default now()
);
alter table private.partner_applications enable row level security;

create or replace function private.maybe_approve_partner(p_user uuid) returns void language sql security definer set search_path to 'public','private' as $$
  update public.profiles set student_verified_at = coalesce(student_verified_at, now())
  where id = p_user and exists (select 1 from private.partner_applications a where a.user_id = p_user and a.identity_status = 'verified' and a.fee_paid_at is not null);
$$;

create or replace function public.server_set_identity(p_secret text, p_user uuid, p_session text, p_status text, p_error text default null) returns void
language plpgsql security definer set search_path to 'public','private' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.partner_applications (user_id, identity_session, identity_status, identity_error) values (p_user, p_session, p_status, p_error)
  on conflict (user_id) do update set identity_session = excluded.identity_session,
    identity_status = case when partner_applications.identity_status = 'verified' then 'verified' else excluded.identity_status end,
    identity_error = excluded.identity_error, updated_at = now();
  perform private.maybe_approve_partner(p_user);
end $$;

create or replace function public.server_mark_partner_fee(p_secret text, p_user uuid, p_session text) returns void
language plpgsql security definer set search_path to 'public','private' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.partner_applications (user_id, fee_session, fee_paid_at) values (p_user, p_session, now())
  on conflict (user_id) do update set fee_session = excluded.fee_session, fee_paid_at = coalesce(partner_applications.fee_paid_at, now()), updated_at = now();
  perform private.maybe_approve_partner(p_user);
end $$;

create or replace function public.server_partner_application(p_secret text, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public','private' as $$
begin
  perform private.check_secret(p_secret);
  return (select to_jsonb(a) from private.partner_applications a where a.user_id = p_user);
end $$;

revoke all on function public.server_set_identity(text,uuid,text,text,text), public.server_mark_partner_fee(text,uuid,text), public.server_partner_application(text,uuid) from public;
grant execute on function public.server_set_identity(text,uuid,text,text,text), public.server_mark_partner_fee(text,uuid,text), public.server_partner_application(text,uuid) to anon, authenticated;
revoke all on function private.maybe_approve_partner(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_account()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'college', p.college, 'school_email', p.school_email,
    'major', p.major, 'degree', p.degree, 'academic_year', p.academic_year, 'grad_year', p.grad_year, 'city', p.city, 'state', p.state,
    'career', p.career, 'interests', to_jsonb(p.interests), 'languages', to_jsonb(p.languages), 'links', p.links,
    'student', p.student_verified_at is not null, 'allow_requests', p.allow_requests, 'is_private', p.is_private, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'pending_code_email', (select sc.email from private.school_codes sc where sc.user_id = p.id and sc.expires_at > now()),
    'application', (select jsonb_build_object('identity', a.identity_status, 'identity_error', a.identity_error, 'fee_paid', a.fee_paid_at is not null)
                    from private.partner_applications a where a.user_id = p.id),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$function$;

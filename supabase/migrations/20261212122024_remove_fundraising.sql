-- Applied to production as migration 20261212122024 "remove_fundraising" (exported from supabase_migrations.schema_migrations).
create schema if not exists archive;
revoke all on schema archive from anon, authenticated, public;

create table archive.report_campaigns as select id as report_id, campaign_id from public.reports where campaign_id is not null;
create table archive.notification_campaigns as select id as notification_id, kind, campaign_id from public.notifications where campaign_id is not null;
delete from public.notifications where kind in ('donation', 'update', 'approved', 'rejected');

drop trigger if exists campaign_guard on public.campaigns;
drop trigger if exists campaign_review_notify on public.campaigns;
drop trigger if exists update_notify on public.campaign_updates;
drop trigger if exists donation_notify on public.donations;

drop function if exists public.test_donate(uuid, integer, integer, boolean, text);
drop function if exists public.explore_campaigns();
drop function if exists public.campaign_detail(uuid);
drop function if exists public.server_campaign_payout(text, uuid);
drop function if exists public.record_donation(text, text, uuid, uuid, integer, integer, boolean, text);
drop function if exists public.admin_campaigns();
drop function if exists public.admin_set_campaign(uuid, text, text);
drop function if exists public.campaign_guard();
drop function if exists public.on_campaign_review_notify();
drop function if exists public.on_donation_notify();
drop function if exists public.on_update_notify();
drop function if exists public.supporters_directory();
drop function if exists public.my_donations();
drop function if exists public.my_supporters();
drop function if exists public.server_prepare_checkout(text, uuid, uuid, uuid, integer, integer, boolean, text, boolean);
drop function if exists public.server_get_checkout(text, uuid, text, text);
drop function if exists public.server_link_checkout(text, uuid, text, text);
drop function if exists public.server_record_checkout(text, uuid, text, text, text);
drop function if exists public.server_payment_lifecycle cascade;
drop function if exists private.stripe_prepare_checkout(text, uuid, uuid, uuid, integer, integer, boolean, text, boolean);
drop function if exists private.stripe_get_checkout(text, uuid, text, text);
drop function if exists private.stripe_link_checkout(text, uuid, text, text);
drop function if exists private.stripe_record_checkout(text, uuid, text, text, text);
drop function if exists private.stripe_payment_lifecycle(text, text, text, text, text, text, text, integer);

create or replace function public.notify(p_user uuid, p_kind text, p_pref text, p_actor uuid, p_campaign uuid, p_thread uuid, p_amount integer, p_body text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_pref is not null and coalesce(((select notification_prefs from profiles where id = p_user) ->> p_pref)::boolean, true) = false then return; end if;
  insert into notifications (user_id, kind, actor_id, thread_id, amount_cents, body)
  values (p_user, p_kind, p_actor, p_thread, p_amount, p_body);
end $$;

create or replace function public.my_notifications()
returns setof jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id', n.id, 'kind', n.kind, 'created_at', n.created_at, 'read', n.read_at is not null,
    'amount_cents', n.amount_cents, 'body', n.body, 'thread_id', n.thread_id,
    'actor', case when a.id is null then null else jsonb_build_object('id', a.id, 'name', coalesce(nullif(a.display_name, ''), a.first_name), 'username', a.username, 'avatar_url', a.avatar_url, 'verified', a.student_verified_at is not null) end)
  from notifications n
  left join profiles a on a.id = n.actor_id
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit 200;
$$;

create or replace function public.admin_reports()
returns setof jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  return query
    select jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
      'subject', jsonb_build_object('id', s.id, 'name', coalesce(nullif(s.display_name, ''), s.first_name), 'username', s.username),
      'reporter', coalesce(nullif(rp.display_name, ''), rp.first_name))
    from reports r
    join profiles s on s.id = r.subject_id
    join profiles rp on rp.id = r.reporter_id
    where r.status in ('open', 'reviewing')
    order by r.created_at desc;
end $$;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path to 'public', 'auth' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  delete from auth.users where id = me;
end $$;

create or replace function public.my_account()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'college', p.college, 'school_email', p.school_email,
    'major', p.major, 'degree', p.degree, 'academic_year', p.academic_year, 'grad_year', p.grad_year, 'city', p.city, 'state', p.state,
    'career', p.career, 'interests', to_jsonb(p.interests), 'languages', to_jsonb(p.languages), 'links', p.links,
    'student', p.student_verified_at is not null, 'allow_requests', p.allow_requests, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'pending_code_email', (select sc.email from private.school_codes sc where sc.user_id = p.id and sc.expires_at > now()),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$$;

create or replace function public.public_profile(p_username text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'bio',p.bio,
    'avatar_url',p.avatar_url,'college',p.college,'verified',p.student_verified_at is not null,'joined',p.created_at,'allow_requests',p.allow_requests,
    'major',p.major,'degree',p.degree,'academic_year',p.academic_year,'grad_year',p.grad_year,'city',p.city,'state',p.state,
    'career',p.career,'interests',to_jsonb(p.interests),'languages',to_jsonb(p.languages),'links',p.links,
    'followers',(select count(*) from public.follows f where f.followee_id=p.id),
    'following',(select count(*) from public.follows f where f.follower_id=p.id),
    'i_follow',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=p.id))
  from public.profiles p where (p.username=lower(p_username) or p.id::text=p_username) and (auth.uid() is null or not public.blocked_between(auth.uid(),p.id));
$$;

alter table public.notifications drop column if exists campaign_id;
alter table public.reports drop column if exists campaign_id;

alter table public.campaign_documents set schema archive;
alter table public.campaign_updates set schema archive;
alter table public.saved_campaigns set schema archive;
alter table public.donations set schema archive;
alter table public.campaigns set schema archive;
alter table private.checkout_intents set schema archive;
alter table private.payment_events set schema archive;
revoke all on all tables in schema archive from anon, authenticated, public;

drop policy if exists "docs upload own" on storage.objects;

-- Applied to production as migration 20261219200720 "remove_legacy_schema_and_functions" (exported from supabase_migrations.schema_migrations).
-- Remove what's left of the fundraising, services and v1 companion versions.

-- 1) Archived tables from earlier versions (campaigns, donations, services, v1 fellows...). Nothing current references them.
drop schema if exists archive cascade;

-- 2) Dead functions and superseded overloads.
drop function if exists public.cancel_booking(uuid);
drop function if exists public.complete_booking(uuid);
drop function if exists public.complete_test_verification();
drop function if exists public.fellow_reviews(uuid);
drop function if exists public.after_booking_change();
drop function if exists public.before_review_insert();
drop function if exists public.server_set_payout_account(text, uuid, text, boolean);
drop function if exists public.server_payout_account(text, uuid);
drop function if exists public.server_save_series_card(text, uuid, text, text);

-- 3) Public profiles no longer return school fields; drop the old student columns.
CREATE OR REPLACE FUNCTION public.public_profile(p_username text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'bio',p.bio,
    'avatar_url',p.avatar_url,'verified',p.student_verified_at is not null,'joined',p.created_at,'allow_requests',p.allow_requests,
    'private', p.is_private, 'limited', not v.ok,
    'city', case when v.ok then p.city end, 'state', case when v.ok then p.state end, 'career', case when v.ok then p.career end,
    'interests', case when v.ok then to_jsonb(p.interests) else '[]'::jsonb end,
    'languages', case when v.ok then to_jsonb(p.languages) else '[]'::jsonb end, 'links', case when v.ok then p.links else '{}'::jsonb end,
    'followers',(select count(*) from public.follows f where f.followee_id=p.id),
    'following',(select count(*) from public.follows f where f.follower_id=p.id),
    'i_follow',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=p.id))
  from public.profiles p, lateral (select public.can_see_private(auth.uid(), p.id) ok) v
  where (p.username=lower(p_username) or p.id::text=p_username) and (auth.uid() is null or not public.blocked_between(auth.uid(),p.id));
$function$;
alter table public.profiles drop column if exists college, drop column if exists major, drop column if exists degree,
  drop column if exists academic_year, drop column if exists grad_year, drop column if exists school_email, drop column if exists verification;
update public.profiles set notification_prefs = notification_prefs - 'donations' - 'updates' where notification_prefs ?| array['donations', 'updates'];

-- 4) notify() without the old campaign argument.
CREATE OR REPLACE FUNCTION public.notify_user(p_user uuid, p_kind text, p_pref text, p_actor uuid, p_thread uuid, p_amount integer, p_body text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if p_user is null or p_user = p_actor then return; end if;
  if p_pref is not null and coalesce(((select notification_prefs from profiles where id = p_user) ->> p_pref)::boolean, true) = false then return; end if;
  insert into notifications (user_id, kind, actor_id, thread_id, amount_cents, body) values (p_user, p_kind, p_actor, p_thread, p_amount, p_body);
end $function$;
revoke execute on function public.notify_user(uuid, text, text, uuid, uuid, integer, text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.on_follow_notify()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ begin perform public.notify_user(new.followee_id, 'follow', 'follows', new.follower_id, null, null, null); return new; end $function$;
CREATE OR REPLACE FUNCTION public.on_thread_notify()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ begin perform public.notify_user(case when new.user_a = new.requested_by then new.user_b else new.user_a end, 'request', 'requests', new.requested_by, new.id, null, null); return new; end $function$;
CREATE OR REPLACE FUNCTION private.notify_message()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare t public.threads; target uuid;
begin
  select * into t from public.threads where id = new.thread_id;
  if not found or t.status <> 'accepted' then return new; end if;
  target := case when t.user_a = new.sender_id then t.user_b else t.user_a end;
  if target is null or exists (select 1 from public.notifications n where n.user_id = target and n.kind = 'message' and n.thread_id = t.id and n.read_at is null) then
    return new;
  end if;
  perform public.notify_user(target, 'message', 'messages', new.sender_id, t.id, null, null);
  return new;
end $function$;
drop function if exists public.notify(uuid, text, text, uuid, uuid, uuid, integer, text);

-- 5) fittte, not Fellowsheap.
CREATE OR REPLACE FUNCTION public.send_dm(p_peer uuid, p_body text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  a uuid := least(me, p_peer);
  b uuid := greatest(me, p_peer);
  t threads;
  sent_pending integer;
begin
  if me is null then raise exception 'Sign in to send messages'; end if;
  if me = p_peer then raise exception 'You can''t message yourself'; end if;
  if not exists (select 1 from profiles where id = p_peer) then raise exception 'That person isn''t on fittte'; end if;
  if public.blocked_between(me, p_peer) then raise exception 'You can''t message this person'; end if;
  select * into t from threads where user_a = a and user_b = b;
  if t is null then
    if not coalesce((select allow_requests from profiles where id = p_peer), true) then
      raise exception 'This person isn''t accepting new message requests';
    end if;
    insert into threads (user_a, user_b, requested_by) values (a, b, me) returning * into t;
  elsif t.status = 'declined' then
    raise exception 'This person isn''t accepting messages from you';
  elsif t.status = 'request' then
    if t.requested_by = me then
      select count(*) into sent_pending from thread_messages where thread_id = t.id and sender_id = me;
      if sent_pending >= 3 then raise exception 'Wait for a reply before sending more'; end if;
    else
      update threads set status = 'accepted' where id = t.id;
    end if;
  end if;
  insert into thread_messages (thread_id, sender_id, body, flagged) values (t.id, me, trim(p_body), public.message_flagged(p_body));
  update threads set last_at = now() where id = t.id;
  return t.id;
end $function$;

-- 6) No new uploads to the old fundraising buckets (fellow-photos, campaign-docs).
drop policy if exists "fellows upload own photos" on storage.objects;
drop policy if exists "fellows replace own photos" on storage.objects;
drop policy if exists "docs read own or admin" on storage.objects;

-- 7) Advisor fixes: RLS on the remaining private tables (only server functions touch them), fixed search_path on helpers.
alter table private.secrets enable row level security;
alter table private.payout_accounts enable row level security;
alter function private.jarr(jsonb) set search_path = '';
alter function private.jnum(text) set search_path = '';
alter function private.jobj(jsonb) set search_path = '';

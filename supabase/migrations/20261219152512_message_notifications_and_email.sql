-- Applied to production as migration 20261219152512 "message_notifications_and_email" (exported from supabase_migrations.schema_migrations).
create extension if not exists pg_net with schema extensions;

alter table public.notifications add column if not exists emailed_at timestamptz;

-- New messages in an accepted conversation notify the other person (one unread notice per conversation, not one per message).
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
  perform public.notify(target, 'message', 'messages', new.sender_id, null, t.id, null, null);
  return new;
end $function$;
revoke execute on function private.notify_message() from public, anon, authenticated;
drop trigger if exists thread_messages_notify on public.thread_messages;
create trigger thread_messages_notify after insert on public.thread_messages for each row execute function private.notify_message();

-- Email the important notifications (bookings, message requests, messages, reviews) through the site's email route.
CREATE OR REPLACE FUNCTION private.email_notification()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if new.kind not in ('booking', 'request', 'message', 'review') then return new; end if;
  if coalesce(((select notification_prefs from public.profiles where id = new.user_id) ->> 'email')::boolean, true) = false then return new; end if;
  perform net.http_post(
    url := 'https://www.fittte.com/api/notifications/email',
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-fittte-secret', (select value from private.secrets where name = 'server')),
    timeout_milliseconds := 5000);
  return new;
exception when others then
  return new; -- never block the notification itself
end $function$;
revoke execute on function private.email_notification() from public, anon, authenticated;
drop trigger if exists notifications_email on public.notifications;
create trigger notifications_email after insert on public.notifications for each row execute function private.email_notification();

-- The email route claims a notification once (so retries never double-send) and gets what it needs to write the email.
CREATE OR REPLACE FUNCTION public.server_claim_notification_email(p_secret text, p_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare n public.notifications;
begin
  perform private.check_secret(p_secret);
  update public.notifications set emailed_at = now() where id = p_id and emailed_at is null returning * into n;
  if not found then return null; end if;
  return jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'amount_cents', n.amount_cents, 'thread_id', n.thread_id,
    'to', (select u.email from auth.users u where u.id = n.user_id),
    'name', (select coalesce(nullif(p.display_name, ''), p.first_name) from public.profiles p where p.id = n.user_id),
    'actor', (select coalesce(nullif(p.display_name, ''), p.first_name) from public.profiles p where p.id = n.actor_id));
end $function$;

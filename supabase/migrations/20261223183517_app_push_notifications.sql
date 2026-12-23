-- The iPhone app: notifications to a member's phones. Emails keep following the "Email me" switch; phones follow the phone's own setting.
create table private.push_devices (
  token text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  environment text not null check (environment in ('production', 'development')),
  updated_at timestamptz not null default now());
create index push_devices_user on private.push_devices (user_id);
alter table private.push_devices enable row level security;
revoke all on private.push_devices from public, anon, authenticated;
alter table public.notifications add column pushed_at timestamptz;

create function public.register_push_device(p_token text, p_environment text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_token is null or lower(p_token) !~ '^[0-9a-f]{64,200}$' or p_environment not in ('production', 'development') then raise exception 'That device can''t get notifications'; end if;
  -- A phone belongs to whoever signed in on it last.
  insert into private.push_devices (token, user_id, environment) values (lower(p_token), me, p_environment)
  on conflict (token) do update set user_id = excluded.user_id, environment = excluded.environment, updated_at = now();
  delete from private.push_devices d where d.user_id = me and d.token not in (select x.token from private.push_devices x where x.user_id = me order by x.updated_at desc limit 10);
end $$;
create function public.forget_push_device(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from private.push_devices where token = lower(p_token) and user_id = auth.uid();
$$;
revoke all on function public.register_push_device(text, text) from public, anon;
revoke all on function public.forget_push_device(text) from public, anon;
grant execute on function public.register_push_device(text, text) to authenticated;
grant execute on function public.forget_push_device(text) to authenticated;

create function public.server_claim_notification_push(p_secret text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  perform private.check_secret(p_secret);
  update public.notifications set pushed_at = now() where id = p_id and pushed_at is null returning * into n;
  if not found then return null; end if;
  return jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'amount_cents', n.amount_cents, 'thread_id', n.thread_id, 'name', null,
    'actor', (select coalesce(nullif(p.display_name, ''), p.first_name) from public.profiles p where p.id = n.actor_id),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('token', d.token, 'environment', d.environment)) from private.push_devices d where d.user_id = n.user_id), '[]'::jsonb));
end $$;
create function public.server_forget_push_devices(p_secret text, p_tokens text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  delete from private.push_devices where token = any(p_tokens);
end $$;
revoke all on function public.server_claim_notification_push(text, uuid) from public, anon, authenticated;
revoke all on function public.server_forget_push_devices(text, text[]) from public, anon, authenticated;
grant execute on function public.server_claim_notification_push(text, uuid) to service_role;
grant execute on function public.server_forget_push_devices(text, text[]) to service_role;

-- The email switch is checked when the email is claimed, so turning emails off doesn't also turn off the phone.
create or replace function public.server_claim_notification_email(p_secret text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  perform private.check_secret(p_secret);
  update public.notifications x set emailed_at = now() where x.id = p_id and x.emailed_at is null
    and coalesce(((select p.notification_prefs from public.profiles p where p.id = x.user_id) ->> 'email')::boolean, true) returning * into n;
  if not found then return null; end if;
  return jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'amount_cents', n.amount_cents, 'thread_id', n.thread_id,
    'to', (select u.email from auth.users u where u.id = n.user_id),
    'name', (select coalesce(nullif(p.display_name, ''), p.first_name) from public.profiles p where p.id = n.user_id),
    'actor', (select coalesce(nullif(p.display_name, ''), p.first_name) from public.profiles p where p.id = n.actor_id));
end $$;

create or replace function private.email_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind not in ('booking', 'request', 'message', 'review', 'follow') then return new; end if;
  if coalesce(((select notification_prefs from public.profiles where id = new.user_id) ->> 'email')::boolean, true) = false
     and not exists (select 1 from private.push_devices d where d.user_id = new.user_id) then return new; end if;
  perform net.http_post(
    url := 'https://www.fittte.com/api/notifications/email',
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-fittte-secret', (select value from private.secrets where name = 'server')),
    timeout_milliseconds := 5000);
  return new;
exception when others then
  return new; -- never block the notification itself
end $$;
revoke all on function private.email_notification() from public, anon, authenticated;

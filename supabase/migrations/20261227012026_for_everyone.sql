-- Frechcut is for every barber and client. Creole is no longer one of the languages.
update public.profiles set lang = 'en' where lang = 'ht';
alter table public.profiles drop constraint profiles_lang_check;
alter table public.profiles add constraint profiles_lang_check check (lang in ('en', 'es', 'fr'));
create or replace function public.set_language(p_lang text) returns void language sql security definer set search_path to '' as $$ update public.profiles set lang = p_lang where id = auth.uid() and p_lang in ('en', 'es', 'fr') $$;
update public.profiles set languages = case when cardinality(array_remove(languages, 'Haitian Creole')) = 0 then array['English'] else array_remove(languages, 'Haitian Creole') end where 'Haitian Creole' = any (languages);
-- The example barbers' own words.
update public.profiles p set bio = replace(replace(replace(p.bio, 'Haitian barber in ', 'Barber in '), 'I’m a Haitian barber based in ', 'I’m based in '), 'Appointments are welcome in English or Kreyòl.', 'New and returning clients are welcome.')
  from public.barbers b where b.user_id = p.id and b.demo and p.bio ~ 'Haitian|Kreyòl';

create function pg_temp.patch(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(a in d) = 0 then raise notice '% has changed', f; raise exception 'patch'; end if;
  execute replace(d, a, b);
end $$;

/* ───────── Keys the server makes or is given, sealed with a secret the database doesn't have ───────── */
create table private.server_keys (name text primary key check (name ~ '^[a-z_]{2,40}$'), public text not null default '', sealed text not null default '', meta jsonb not null default '{}', updated_at timestamptz not null default now());
create function public.server_key(p_secret text, p_name text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('public', k.public, 'sealed', k.sealed, 'meta', k.meta) from private.server_keys k where k.name = p_name);
end $$;
-- Without `p_replace` the first one kept wins, so two servers starting at once end up with the same key.
create function public.server_key_keep(p_secret text, p_name text, p_public text, p_sealed text, p_meta jsonb default '{}', p_replace boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.server_keys (name, public, sealed, meta) values (p_name, p_public, p_sealed, p_meta) on conflict (name) do nothing;
  if p_replace then update private.server_keys set public = p_public, sealed = p_sealed, meta = p_meta, updated_at = now() where name = p_name; end if;
  return public.server_key(p_secret, p_name);
end $$;

/* ───────── Notifications in the browser ───────── */
-- Only the browsers' own delivery services, so nobody can make our server call an address of theirs.
create table private.web_push (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)/'),
  user_id uuid not null references auth.users (id) on delete cascade, p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'), auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'), updated_at timestamptz not null default now());
create index web_push_user on private.web_push (user_id);
create function public.register_web_push(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin
  begin
    insert into private.web_push (endpoint, user_id, p256dh, auth) values (p_endpoint, me, p_p256dh, p_auth)
      on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
  exception when check_violation then raise exception 'This browser can''t get notifications'; end;
  delete from private.web_push d where d.user_id = me and d.endpoint not in (select x.endpoint from private.web_push x where x.user_id = me order by x.updated_at desc limit 10);
end $$;
create function public.forget_web_push(p_endpoint text) returns void language sql security definer set search_path to '' as $$ delete from private.web_push where endpoint = p_endpoint and user_id = auth.uid() $$;
create function public.server_forget_web_push(p_secret text, p_endpoints text[]) returns void language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); delete from private.web_push where endpoint = any (p_endpoints); end $$;
select pg_temp.patch('public.server_claim_notification_push(text,uuid)', '''devices'', coalesce(', '''user_id'', n.user_id, ''web'', coalesce((select jsonb_agg(jsonb_build_object(''endpoint'', w.endpoint, ''keys'', jsonb_build_object(''p256dh'', w.p256dh, ''auth'', w.auth))) from private.web_push w where w.user_id = n.user_id), ''[]''::jsonb),
    ''devices'', coalesce(');
select pg_temp.patch('public.admin_suspend_member(uuid,text)', 'delete from private.push_devices where user_id = p_user;', 'delete from private.push_devices where user_id = p_user;
  delete from private.web_push where user_id = p_user;');

-- Accept or Decline pressed on a notification. The server has checked the notification's own signature; the same rules as in the app decide the rest.
create function public.server_answer_request(p_secret text, p_user uuid, p_id uuid, p_accept boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  perform set_config('request.jwt.claim.sub', p_user::text, true), set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  return public.respond_appointment(p_id, case when p_accept then 'accept' else 'decline' end);
end $$;

/* ───────── Apple Wallet ───────── */
-- The phones that hold an appointment's pass. Apple gives us an address to tell them when it changes.
create table private.wallet_passes (
  appointment_id uuid not null references public.appointments (id) on delete cascade, device text not null check (device ~ '^[A-Za-z0-9_-]{8,128}$'), push_token text not null check (push_token ~ '^[0-9a-fA-F]{32,200}$'),
  created_at timestamptz not null default now(), primary key (appointment_id, device));
create index wallet_passes_device on private.wallet_passes (device);
-- What goes on the pass: the client's view of the appointment.
create function public.server_wallet_pass(p_secret text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select private.hb_appointment(a, a.client_id) || jsonb_build_object('updated_at', a.updated_at, 'lang', p.lang, 'lat', b.lat, 'lng', b.lng)
    from public.appointments a join public.profiles p on p.id = a.client_id left join public.barbers b on b.user_id = a.barber_id and a.place = 'shop' where a.id = p_id);
end $$;
create function public.server_wallet_device(p_secret text, p_id uuid, p_device text, p_token text, p_on boolean) returns boolean language plpgsql security definer set search_path to '' as $$
declare new_one boolean;
begin
  perform private.check_secret(p_secret);
  if not p_on then delete from private.wallet_passes where appointment_id = p_id and device = p_device; return true; end if;
  select not exists (select 1 from private.wallet_passes where appointment_id = p_id and device = p_device) into new_one;
  insert into private.wallet_passes (appointment_id, device, push_token) values (p_id, p_device, p_token) on conflict (appointment_id, device) do update set push_token = excluded.push_token;
  return new_one;
end $$;
create function public.server_wallet_changed(p_secret text, p_device text, p_since timestamptz) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('ids', jsonb_agg(a.id), 'last', max(a.updated_at)) from private.wallet_passes w join public.appointments a on a.id = w.appointment_id where w.device = p_device and (p_since is null or a.updated_at > p_since));
end $$;
create function public.server_wallet_tokens(p_secret text, p_id uuid) returns text[] language plpgsql stable security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); return array(select w.push_token from private.wallet_passes w where w.appointment_id = p_id); end $$;

-- Our server is also told when the only thing to update is a browser or a pass.
select pg_temp.patch('private.email_notification()', 'and not exists (select 1 from private.push_devices d where d.user_id = new.user_id)', 'and not exists (select 1 from private.push_devices d where d.user_id = new.user_id)
     and not exists (select 1 from private.web_push w where w.user_id = new.user_id)
     and not (new.kind = ''booking'' and exists (select 1 from private.wallet_passes w where w.appointment_id::text = split_part(new.body, ''|'', 3)))');

-- Admin, Settings couldn't read the App Store address back.
grant select (app_store_url) on public.app_settings to authenticated;

alter table private.server_keys enable row level security; alter table private.web_push enable row level security; alter table private.wallet_passes enable row level security;
revoke all on private.server_keys, private.web_push, private.wallet_passes from public, anon, authenticated;
revoke all on function public.server_key(text, text), public.server_key_keep(text, text, text, text, jsonb, boolean), public.server_forget_web_push(text, text[]), public.server_answer_request(text, uuid, uuid, boolean), public.server_wallet_pass(text, uuid), public.server_wallet_device(text, uuid, text, text, boolean), public.server_wallet_changed(text, text, timestamptz), public.server_wallet_tokens(text, uuid) from public, anon, authenticated;
grant execute on function public.server_key(text, text), public.server_key_keep(text, text, text, text, jsonb, boolean), public.server_forget_web_push(text, text[]), public.server_answer_request(text, uuid, uuid, boolean), public.server_wallet_pass(text, uuid), public.server_wallet_device(text, uuid, text, text, boolean), public.server_wallet_changed(text, text, timestamptz), public.server_wallet_tokens(text, uuid) to service_role;
revoke all on function public.register_web_push(text, text, text), public.forget_web_push(text) from public, anon;
grant execute on function public.register_web_push(text, text, text), public.forget_web_push(text) to authenticated;
drop function pg_temp.patch(regprocedure, text, text);

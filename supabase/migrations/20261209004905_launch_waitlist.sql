-- Applied to production as migration 20261209004905 "launch_waitlist" (exported from supabase_migrations.schema_migrations).
begin;
create table if not exists private.launch_waitlist (
  email text primary key check (email = lower(btrim(email)) and length(email) <= 254),
  consent_version text not null check (consent_version = 'launch-updates-v1'),
  consented_at timestamptz not null default now()
);
create table if not exists private.launch_waitlist_limits (
  bucket text not null,
  window_start timestamptz not null,
  attempts integer not null check (attempts > 0),
  primary key (bucket, window_start)
);
alter table private.launch_waitlist enable row level security;
alter table private.launch_waitlist_limits enable row level security;
revoke all on private.launch_waitlist, private.launch_waitlist_limits from public, anon, authenticated;
create or replace function public.submit_launch_waitlist(p_secret text, p_email text, p_bucket text)
returns text language plpgsql security definer set search_path = pg_catalog
as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
  w timestamptz := date_bin(interval '15 minutes', now(), timestamptz '2000-01-01 00:00:00+00');
  n integer;
begin
  perform private.check_secret(p_secret);
  if p_bucket is null or p_bucket !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  delete from private.launch_waitlist_limits where window_start < now() - interval '24 hours';
  insert into private.launch_waitlist_limits as l (bucket, window_start, attempts)
  values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set attempts = l.attempts + 1 where l.attempts < 8
  returning attempts into n;
  if n is null then return 'limited'; end if;
  if length(e) > 254 or length(split_part(e, '@', 1)) > 64 or e !~ '^[^@[:space:]]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then return 'invalid'; end if;
  insert into private.launch_waitlist (email, consent_version) values (e, 'launch-updates-v1') on conflict (email) do nothing;
  return 'ok';
end;
$$;
revoke execute on function public.submit_launch_waitlist(text,text,text) from public, anon, authenticated;
grant execute on function public.submit_launch_waitlist(text,text,text) to anon;
commit;

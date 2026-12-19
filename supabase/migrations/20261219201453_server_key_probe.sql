create or replace function public.server_key_probe()
returns boolean language sql security invoker set search_path = '' as $$ select true $$;
revoke all on function public.server_key_probe() from public, anon, authenticated;
grant execute on function public.server_key_probe() to service_role;
comment on function public.server_key_probe() is 'Returns true only to the server-only key; used by /api/health/server-key.';

-- API routes now reach the database with the server-only secret key, so functions that take
-- the server secret are closed to the public roles and callable only by service_role.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname like 'server\_%' or pg_get_function_identity_arguments(p.oid) ilike '%p_secret%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

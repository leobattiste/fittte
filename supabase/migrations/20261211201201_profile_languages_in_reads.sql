-- Applied to production as migration 20261211201201 "profile_languages_in_reads" (exported from supabase_migrations.schema_migrations).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.public_profile(text)'::regprocedure);
  if d !~ '''languages''' then
    d := replace(d, '''interests'',to_jsonb(p.interests)', '''interests'',to_jsonb(p.interests),''languages'',to_jsonb(p.languages)');
    execute d;
  end if;
  d := pg_get_functiondef('public.my_account()'::regprocedure);
  if d !~ '''languages''' then
    d := replace(d, '''interests'', to_jsonb(p.interests)', '''interests'', to_jsonb(p.interests), ''languages'', to_jsonb(p.languages)');
    execute d;
  end if;
end $$;
select pg_get_functiondef('public.public_profile(text)'::regprocedure) ~ 'languages' a, pg_get_functiondef('public.my_account()'::regprocedure) ~ 'languages' b;

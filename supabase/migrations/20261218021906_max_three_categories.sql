-- Applied to production as migration 20261218021906 "max_three_categories" (exported from supabase_migrations.schema_migrations).
create or replace function public.companion_category_limit() returns trigger language plpgsql set search_path to '' as $$
begin
  if (select count(distinct a.category) from public.companion_activities ca join public.activities a on a.name = ca.activity where ca.user_id = new.user_id) > 3 then
    raise exception 'Pick activities from up to 3 categories';
  end if;
  return new;
end $$;
drop trigger if exists companion_category_limit on public.companion_activities;
create constraint trigger companion_category_limit after insert on public.companion_activities
  deferrable initially deferred for each row execute function public.companion_category_limit();
revoke execute on function public.companion_category_limit() from public, anon, authenticated;

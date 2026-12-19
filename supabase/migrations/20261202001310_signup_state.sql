-- Applied to production as migration 20261202001310 "signup_state" (exported from supabase_migrations.schema_migrations).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare full_name text := coalesce(new.raw_user_meta_data->>'full_name', '');
begin
  insert into profiles (id, first_name, last_initial, birthdate, city, state)
  values (new.id, split_part(full_name, ' ', 1), upper(left(split_part(full_name, ' ', 2), 1)),
          nullif(new.raw_user_meta_data->>'birthdate', '')::date,
          nullif(new.raw_user_meta_data->>'city', ''),
          nullif(new.raw_user_meta_data->>'state', ''));
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

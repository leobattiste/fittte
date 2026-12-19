-- Applied to production as migration 20261202000653 "lock_down_helpers" (exported from supabase_migrations.schema_migrations).
revoke execute on function public.display_name(uuid) from public, anon, authenticated;
revoke execute on function public.is_admin(uuid), public.is_member(uuid), public.fellow_reviews(uuid) from public, anon;
grant execute on function public.is_admin(uuid), public.is_member(uuid), public.fellow_reviews(uuid) to authenticated;
grant execute on function public.fellow_directory() to anon, authenticated;

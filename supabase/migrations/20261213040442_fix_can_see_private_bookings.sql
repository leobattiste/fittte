-- Applied to production as migration 20261213040442 "fix_can_see_private_bookings" (exported from supabase_migrations.schema_migrations).
CREATE OR REPLACE FUNCTION public.can_see_private(p_viewer uuid, p_owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select p_viewer = p_owner
    or not coalesce((select is_private from public.profiles where id = p_owner), false)
    or (p_viewer is not null and (
      exists (select 1 from public.threads t where (t.user_a = p_viewer and t.user_b = p_owner) or (t.user_a = p_owner and t.user_b = p_viewer))
      or exists (select 1 from public.bookings b where (b.client_id = p_viewer and b.student_id = p_owner) or (b.client_id = p_owner and b.student_id = p_viewer))));
$function$;

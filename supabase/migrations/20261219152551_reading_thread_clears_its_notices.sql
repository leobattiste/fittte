-- Applied to production as migration 20261219152551 "reading_thread_clears_its_notices" (exported from supabase_migrations.schema_migrations).
-- Opening a conversation also clears its "new message" notice, so the next message notifies again.
CREATE OR REPLACE FUNCTION public.mark_thread_read(p_thread uuid)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  update thread_messages m set read_at = now()
  from threads t
  where m.thread_id = p_thread and t.id = p_thread and auth.uid() in (t.user_a, t.user_b)
    and m.sender_id <> auth.uid() and m.read_at is null;
  update notifications set read_at = now()
  where user_id = auth.uid() and thread_id = p_thread and kind = 'message' and read_at is null;
$function$;

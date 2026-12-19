-- Applied to production as migration 20261219142623 "unlist_keeps_partner_status" (exported from supabase_migrations.schema_migrations).
-- Unlisting hides the partner by removing approval only; their own Live/Paused choice is kept for when they relist.
CREATE OR REPLACE FUNCTION private.unlist_partner(p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  update private.partner_applications set fee_paid_at = null, fee_livemode = null, fee_amount = null, fee_session = null,
    fee_waived = false, submitted_at = null, fee_refunded_at = now(), updated_at = now()
  where user_id = p_user;
  update public.profiles set student_verified_at = null where id = p_user;
end $function$;
revoke execute on function private.unlist_partner(uuid) from public, anon, authenticated;

-- Applied to production as migration 20261206231725 "fundraising_lockdown" (exported from supabase_migrations.schema_migrations).
alter function public.message_flagged(text) set search_path = public;
revoke execute on function public.campaign_card(public.campaigns), public.blocked_between(uuid, uuid) from public, anon, authenticated;
-- Retired companionship features: no longer callable from the app.
revoke execute on function public.fellow_directory(), public.fellow_reviews(uuid), public.send_message(uuid, text), public.mark_read(uuid),
  public.my_bookings(), public.my_conversations(), public.respond_booking(uuid, boolean), public.cancel_booking(uuid), public.complete_booking(uuid),
  public.upsert_my_listing(jsonb), public.set_listing_hidden(boolean), public.start_test_membership(public.membership_plan),
  public.cancel_test_membership(), public.complete_test_verification(), public.admin_listings(), public.admin_set_approval(uuid, boolean)
  from public, anon, authenticated;

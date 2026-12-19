-- Applied to production as migration 20261219152649 "mark_pre_live_id_check_as_test" (exported from supabase_migrations.schema_migrations).
-- The one ID check recorded before live/test tracking existed came from a test (non-live) Stripe account; mark it as test so it isn't shown as verified.
update private.partner_applications set identity_livemode = false
where identity_livemode is null and identity_status <> 'none' and identity_session = 'vs_1UoE9eDsNpocVw6vqBkQngJO';

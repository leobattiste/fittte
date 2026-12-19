-- Applied to production as migration 20261206231201 "campaign_draft_rules" (exported from supabase_migrations.schema_migrations).
alter table public.campaigns drop constraint if exists campaigns_description_check;
alter table public.campaigns add constraint campaigns_description_check
  check (char_length(description) <= 5000 and (status = 'draft' or char_length(description) >= 50));

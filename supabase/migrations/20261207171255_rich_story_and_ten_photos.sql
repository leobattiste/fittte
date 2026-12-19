-- Applied to production as migration 20261207171255 "rich_story_and_ten_photos" (exported from supabase_migrations.schema_migrations).
-- Stories are now formatted HTML; allow more room. Up to 10 photos (cover + 9).
alter table public.campaigns drop constraint if exists campaigns_description_check;
alter table public.campaigns add constraint campaigns_description_check
  check (char_length(description) <= 20000 and (status = 'draft' or char_length(description) >= 50));
alter table public.campaigns drop constraint if exists campaigns_photos_check;
alter table public.campaigns add constraint campaigns_photos_check check (cardinality(photos) <= 9);

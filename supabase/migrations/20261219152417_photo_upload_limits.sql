-- Applied to production as migration 20261219152417 "photo_upload_limits" (exported from supabase_migrations.schema_migrations).
-- Photos only, up to 10 MB each (the app downscales before uploading). Stops the public bucket from hosting other files.
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif']
where id = 'campaign-photos';

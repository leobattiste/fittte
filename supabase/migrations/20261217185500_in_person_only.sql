-- Applied to production as migration 20261217185500 "in_person_only" (exported from supabase_migrations.schema_migrations).
-- Sessions are physical only: no video or audio rates or bookings.
update public.companions set rate_video = null, rate_audio = null where rate_video is not null or rate_audio is not null;
alter table public.companions add constraint companions_in_person_only check (rate_video is null and rate_audio is null);
alter table public.bookings add constraint bookings_in_person_only check (method = 'in_person') not valid;
alter table public.booking_series add constraint booking_series_in_person_only check (method = 'in_person') not valid;

-- Applied to production as migration 20261212142630 "reserve_dashboard" (exported from supabase_migrations.schema_migrations).
alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username not in
  ('admin','api','bookings','dashboard','explore','help','legal','messages','notifications','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search')) not valid;

-- Applied to production as migration 20261218031015 "posts_policy_and_reserved_names" (exported from supabase_migrations.schema_migrations).
drop policy if exists "partners post" on public.posts;
create policy "partners post" on public.posts for insert to authenticated with check (author_id = auth.uid() and public.is_student(auth.uid())
  and array_to_string(photos, ' ') ~ '^https://\S+( https://\S+)*$');
drop function if exists private.photos_ok(text[]);
revoke usage on schema private from authenticated;
alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username not in
  ('admin','api','bookings','categories','dashboard','explore','feed','help','legal','messages','notifications','p','partners','posts','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search')) not valid;

-- 1. Photo storage. The app's only upload bucket (campaign-photos) was removed by mistake on 2026-12-19; this is its replacement.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "photos own add" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos own read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "photos own remove" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2. Message notifications: 'message' was missing from the allowed kinds, so every message in an accepted chat failed.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('donation','approved','rejected','request','follow','update','booking','review','service_approved','service_rejected','message'));

-- 3. Row-level policies call blocked_between, so members need to run it. It now answers only about the person asking.
create or replace function public.blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = 'public' as $$
  select auth.uid() in (a, b) and exists (select 1 from blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;
grant execute on function public.blocked_between(uuid, uuid) to anon, authenticated;

-- 4. Gallery inserts: the 60-photo limit read its own table from its own policy (infinite recursion).
create or replace function private.gallery_has_room(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.profile_photos x where x.user_id = p_user) < 60;
$$;
create or replace function public.gallery_has_room()
returns boolean language sql stable security definer set search_path = '' as $$ select private.gallery_has_room(auth.uid()); $$;
revoke all on function private.gallery_has_room(uuid) from public;
revoke all on function public.gallery_has_room() from public, anon;
grant execute on function public.gallery_has_room() to authenticated;
drop policy "gallery own add" on public.profile_photos;
create policy "gallery own add" on public.profile_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.gallery_has_room()));

-- 5. The application accepts 600-character bios; the profile allowed 500, so a paid application could fail to submit.
alter table public.profiles drop constraint profiles_bio_len;
alter table public.profiles add constraint profiles_bio_len check (char_length(bio) <= 600);

-- 6. One unsubmitted draft points at a photo that no longer exists: ask for it again instead of publishing a broken image.
update private.partner_applications set draft = jsonb_set(draft, '{profile,avatarUrl}', 'null'::jsonb), updated_at = now()
where draft->'profile'->>'avatarUrl' like '%/object/public/campaign-photos/%';

-- The fundraising buckets (campaign-photos, campaign-docs, fellow-photos) and their files were
-- deleted through the Storage API on 2026-12-19. Drop any storage policies that still name them.
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) ~ '(campaign-photos|campaign-docs|fellow-photos)'
  loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

-- Applied to production as migration 20261207154402 "my_donations_and_supporters" (exported from supabase_migrations.schema_migrations).
-- Donations I made, newest first.
create or replace function public.my_donations()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', d.id, 'amount_cents', d.amount_cents, 'tip_cents', d.tip_cents, 'anonymous', d.anonymous,
    'message', d.message, 'test', d.test, 'created_at', d.created_at,
    'campaign', jsonb_build_object('id', c.id, 'title', c.title, 'category', c.category, 'cover_url', c.cover_url, 'status', c.status),
    'student', jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
                                  'avatar_url', p.avatar_url, 'verified', p.student_verified_at is not null))
  from donations d join campaigns c on c.id = d.campaign_id join profiles p on p.id = c.student_id
  where d.donor_id = auth.uid()
  order by d.created_at desc
  limit 500;
$$;

-- People who supported my campaigns. Anonymous donations are grouped without names.
create or replace function public.my_supporters()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', coalesce(x.donor_id::text, 'anonymous'),
    'name', case when x.donor_id is null then null else coalesce(nullif(p.display_name, ''), p.first_name) end,
    'username', p.username, 'avatar_url', p.avatar_url, 'verified', coalesce(p.student_verified_at is not null, false),
    'total_cents', x.total, 'count', x.n, 'last_at', x.last, 'last_message', x.msg)
  from (
    select case when d.anonymous then null else d.donor_id end donor_id, sum(d.amount_cents) total, count(*) n, max(d.created_at) last,
           (array_agg(d.message order by d.created_at desc) filter (where d.message is not null))[1] msg
    from donations d join campaigns c on c.id = d.campaign_id
    where c.student_id = auth.uid()
    group by 1
  ) x left join profiles p on p.id = x.donor_id
  order by x.last desc;
$$;

revoke execute on function public.my_donations(), public.my_supporters() from public, anon;
grant execute on function public.my_donations(), public.my_supporters() to authenticated;
revoke execute on function public.supporters_directory() from public, anon, authenticated;

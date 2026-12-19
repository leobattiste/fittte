-- Applied to production as migration 20261211200939 "racs_service_reads" (exported from supabase_migrations.schema_migrations).
create or replace function public.service_card(s public.services) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'student_id', s.student_id, 'category', s.category, 'subcategory', s.subcategory, 'title', s.title,
    'description', s.description, 'delivery', to_jsonb(s.delivery), 'pricing', s.pricing, 'price_cents', s.price_cents, 'city', s.city, 'state', s.state,
    'radius_miles', s.radius_miles, 'availability', s.availability, 'photos', to_jsonb(s.photos), 'status', s.status, 'created_at', s.created_at,
    'student', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url,
        'college', p.college, 'major', p.major, 'languages', to_jsonb(p.languages), 'joined', p.created_at) from public.profiles p where p.id = s.student_id),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.service_reviews r where r.student_id = s.student_id),
    'reviews', (select count(*) from public.service_reviews r where r.student_id = s.student_id),
    'jobs', (select count(*) from public.service_bookings b where b.student_id = s.student_id and b.status = 'completed'));
$$;

create or replace function public.browse_services(p_category text default null, p_student uuid default null)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(public.service_card(s) order by s.created_at desc), '[]'::jsonb)
  from public.services s
  where (s.status = 'active' or (p_student is not null and s.student_id = auth.uid() and p_student = auth.uid()))
    and (p_category is null or s.category = p_category)
    and (p_student is null or s.student_id = p_student)
    and (auth.uid() is null or not public.blocked_between(auth.uid(), s.student_id));
$$;

create or replace function public.service_detail(p_id uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select public.service_card(s) || jsonb_build_object('review_list', coalesce((select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'created_at', r.created_at,
      'author', (select coalesce(nullif(p.display_name,''), p.first_name) from public.profiles p where p.id = r.author_id)) order by r.created_at desc)
      from (select * from public.service_reviews r2 where r2.student_id = s.student_id order by r2.created_at desc limit 20) r), '[]'::jsonb))
  from public.services s
  where s.id = p_id and (s.status = 'active' or s.student_id = auth.uid())
    and (auth.uid() is null or not public.blocked_between(auth.uid(), s.student_id));
$$;

revoke all on function public.service_card(public.services) from public, anon, authenticated;
grant execute on function public.browse_services(text, uuid) to anon, authenticated;
grant execute on function public.service_detail(uuid) to anon, authenticated;

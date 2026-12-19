-- Applied to production as migration 20261207183254 "campaign_location" (exported from supabase_migrations.schema_migrations).
alter table public.campaigns add column if not exists location text not null default '' check (char_length(location) <= 80);
update public.campaigns set location = 'Orlando, FL' where student_id = '2169bf35-f90e-4b67-b79a-edf1080f954f';
CREATE OR REPLACE FUNCTION public.campaign_card(c campaigns)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'category', c.category, 'description', c.description, 'goal_cents', c.goal_cents,
    'cover_url', c.cover_url, 'photos', c.photos, 'college', c.college, 'location', c.location, 'status', c.status, 'review_note', c.review_note,
    'created_at', c.created_at, 'closed_at', c.closed_at,
    'raised_cents', coalesce((select sum(d.amount_cents) from donations d where d.campaign_id = c.id), 0),
    'supporters', (select count(distinct coalesce(d.donor_id::text, d.id::text)) from donations d where d.campaign_id = c.id),
    'student', jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
                                  'avatar_url', p.avatar_url, 'verified', p.student_verified_at is not null))
  from profiles p where p.id = c.student_id;
$function$;

-- Applied to production as migration 20261219022455 "remove_school_verification" (exported from supabase_migrations.schema_migrations).
CREATE OR REPLACE FUNCTION public.my_account()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'city', p.city, 'state', p.state,
    'career', p.career, 'interests', to_jsonb(p.interests), 'languages', to_jsonb(p.languages), 'links', p.links,
    'partner', p.student_verified_at is not null, 'student', p.student_verified_at is not null,
    'allow_requests', p.allow_requests, 'is_private', p.is_private, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'application', (select jsonb_build_object('identity', a.identity_status, 'identity_error', a.identity_error, 'fee_paid', a.fee_paid_at is not null)
                    from private.partner_applications a where a.user_id = p.id),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$function$;

DROP TRIGGER IF EXISTS email_confirmed_verify ON auth.users;
DROP FUNCTION IF EXISTS public.on_email_confirmed();
DROP FUNCTION IF EXISTS public.issue_school_code(text, uuid, text);
DROP FUNCTION IF EXISTS public.verify_school_code(text);
DROP TABLE IF EXISTS private.school_codes;

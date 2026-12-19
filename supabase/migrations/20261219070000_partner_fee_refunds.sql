-- Refunded or charged-back application fees take the partner off Partners; admins can waive the fee or remove a listing.

alter table private.partner_applications
  add column if not exists fee_refunded_at timestamptz,
  add column if not exists fee_waived boolean not null default false;

-- Take a partner off Partners and put their application back to "fee unpaid". Their draft is kept.
CREATE OR REPLACE FUNCTION private.unlist_partner(p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  update private.partner_applications set fee_paid_at = null, fee_livemode = null, fee_amount = null, fee_session = null,
    fee_waived = false, submitted_at = null, fee_refunded_at = now(), updated_at = now()
  where user_id = p_user;
  -- Removing approval hides them; their own Live/Paused choice is kept for when they relist.
  update public.profiles set student_verified_at = null where id = p_user;
end $function$;

-- Webhook: the application fee was fully refunded or a chargeback was lost.
-- Only a refund in the same Stripe mode as the recorded fee counts (a test refund never unlists a live partner).
CREATE OR REPLACE FUNCTION public.server_revoke_partner_fee(p_secret text, p_user uuid, p_livemode boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare a private.partner_applications;
begin
  perform private.check_secret(p_secret);
  select * into a from private.partner_applications where user_id = p_user for update;
  if not found or a.fee_paid_at is null or a.fee_waived or coalesce(a.fee_livemode, true) <> p_livemode then
    return jsonb_build_object('unlisted', false);
  end if;
  perform private.unlist_partner(p_user);
  return jsonb_build_object('unlisted', true);
end $function$;

-- Admin: waive the fee (no charge) and list the partner if the application is complete.
CREATE OR REPLACE FUNCTION public.admin_waive_partner_fee(p_user uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  update private.partner_applications set fee_paid_at = now(), fee_livemode = true, fee_amount = 0, fee_waived = true, fee_refunded_at = null, updated_at = now()
  where user_id = p_user;
  if not found then raise exception 'This person hasn''t started an application'; end if;
  return jsonb_build_object('listed', private.finalize_partner_application(p_user),
    'missing', (select cardinality(private.partner_draft_problems(draft)) from private.partner_applications where user_id = p_user));
end $function$;

-- Admin: take a partner off Partners (for example after refunding their fee by hand in Stripe).
CREATE OR REPLACE FUNCTION public.admin_unlist_partner(p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  perform private.unlist_partner(p_user);
end $function$;

CREATE OR REPLACE FUNCTION public.my_partner_application()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
  select case when a.user_id is null then null else jsonb_build_object(
    'draft', a.draft, 'started', a.started_at is not null, 'submitted', a.submitted_at is not null, 'submitted_at', a.submitted_at,
    'identity', coalesce(case when a.identity_livemode is false and a.identity_status = 'verified' then 'none' else a.identity_status end, 'none'),
    'identity_error', a.identity_error,
    'fee_paid', a.fee_paid_at is not null and a.fee_livemode is true, 'fee_paid_test', a.fee_paid_at is not null and a.fee_livemode is false,
    'fee_waived', a.fee_waived, 'fee_refunded', a.fee_refunded_at is not null and a.fee_paid_at is null,
    'problems', to_jsonb(private.partner_draft_problems(a.draft))) end
  from (select auth.uid() uid) me left join private.partner_applications a on a.user_id = me.uid;
$function$;

CREATE OR REPLACE FUNCTION public.admin_partner_applications()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'user_id', a.user_id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
      'started_at', a.started_at, 'updated_at', a.updated_at, 'submitted_at', a.submitted_at,
      'identity', coalesce(a.identity_status, 'none'), 'identity_live', a.identity_livemode is true,
      'fee_paid', a.fee_paid_at is not null, 'fee_live', a.fee_livemode is true, 'fee_amount', a.fee_amount,
      'fee_waived', a.fee_waived, 'fee_refunded_at', a.fee_refunded_at,
      'missing', cardinality(private.partner_draft_problems(a.draft)),
      'payouts', (select bool_or(pa.charges_enabled) from private.payout_accounts pa where pa.user_id = a.user_id),
      'approved', p.student_verified_at is not null) order by a.updated_at desc)
    from private.partner_applications a join public.profiles p on p.id = a.user_id), '[]'::jsonb);
end $function$;

revoke execute on function private.unlist_partner(uuid) from public, anon, authenticated;
revoke execute on function public.admin_waive_partner_fee(uuid) from public, anon;
revoke execute on function public.admin_unlist_partner(uuid) from public, anon;
grant execute on function public.admin_waive_partner_fee(uuid) to authenticated;
grant execute on function public.admin_unlist_partner(uuid) to authenticated;

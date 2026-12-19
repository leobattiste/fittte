-- Applied to production as migration 20261219144924 "payout_account_for_applicants" (exported from supabase_migrations.schema_migrations).
-- Applicants connect payouts as part of the partner application, so allow approved partners or anyone with a started application.
CREATE OR REPLACE FUNCTION private.stripe_set_payout_account(p_secret text, p_user uuid, p_account text, p_enabled boolean, p_livemode boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare existing text;
begin
  perform private.check_secret(p_secret);
  if p_user is null or p_account is null or p_account !~ '^acct_' or p_livemode is null or p_enabled is null then
    raise exception 'Invalid payout account' using errcode='22023';
  end if;
  if not exists (select 1 from public.profiles where id=p_user and student_verified_at is not null)
     and not exists (select 1 from private.partner_applications where user_id=p_user and started_at is not null) then
    raise exception 'Start your partner application first';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_livemode::text, 0));
  select stripe_account_id into existing from private.payout_account_modes where user_id=p_user and livemode=p_livemode;
  if existing is not null and existing<>p_account then raise exception 'Payout account mapping is immutable' using errcode='23505'; end if;
  insert into private.payout_account_modes(user_id,livemode,stripe_account_id,charges_enabled)
  values(p_user,p_livemode,p_account,p_enabled)
  on conflict(user_id,livemode) do update set charges_enabled=excluded.charges_enabled,updated_at=now();
  if p_livemode then
    insert into private.payout_accounts(user_id,stripe_account_id,charges_enabled,updated_at)
    values(p_user,p_account,p_enabled,now())
    on conflict(user_id) do update set stripe_account_id=excluded.stripe_account_id,charges_enabled=excluded.charges_enabled,updated_at=now();
  end if;
end $function$;

-- Applied to production as migration 20261219151234 "booking_timing_rules" (exported from supabase_migrations.schema_migrations).
-- Booking timing: the server sees start/end times; accept/cancel only before a session starts;
-- a daily job completes paid sessions 48 hours after they end and expires unanswered or unpaid requests once their start passes.

CREATE OR REPLACE FUNCTION public.server_booking(p_secret text, p_booking uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('id', b.id, 'client_id', b.client_id, 'student_id', b.student_id, 'status', b.status, 'amount_cents', b.amount_cents,
    'fee_cents', b.fee_cents, 'title', b.activity, 'series_id', b.series_id, 'payment_intent', b.stripe_payment_intent, 'transfer_id', b.transfer_id,
    'starts_at', b.starts_at, 'ends_at', b.starts_at + make_interval(mins => round(b.hours * 60)::int),
    'student_account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = b.student_id),
    'student_enabled', (select pa.charges_enabled from private.payout_accounts pa where pa.user_id = b.student_id))
    from public.bookings b where b.id = p_booking);
end $function$;

CREATE OR REPLACE FUNCTION public.respond_companion_booking(p_booking uuid, p_action text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_action in ('accept','decline') then
    if b.student_id <> auth.uid() or b.status <> 'requested' then raise exception 'You can''t do that'; end if;
    if p_action = 'accept' and b.starts_at <= now() then raise exception 'This session''s start time has passed'; end if;
    update public.bookings set status = case when p_action = 'accept' then 'accepted' else 'declined' end, updated_at = now() where id = b.id;
    if b.series_id is not null then
      update public.booking_series set status = case when p_action = 'accept' then 'active' else 'ended' end,
        ended_at = case when p_action = 'decline' then now() end, ended_by = case when p_action = 'decline' then auth.uid() end
      where id = b.series_id and status = 'requested';
    end if;
  elsif p_action = 'cancel' then
    if auth.uid() not in (b.client_id, b.student_id) or b.status not in ('requested','accepted') then raise exception 'You can''t cancel this booking'; end if;
    if b.starts_at <= now() then raise exception 'This session has already started'; end if;
    update public.bookings set status = 'cancelled', updated_at = now() where id = b.id;
  else raise exception 'Unknown action'; end if;
end $function$;

-- Daily: complete paid sessions 48h after they end (the window to report a problem), and expire requests nobody acted on in time.
CREATE OR REPLACE FUNCTION public.server_close_old_bookings(p_secret text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare done int; expired int;
begin
  perform private.check_secret(p_secret);
  with c as (
    update public.bookings set status = 'completed', completed_at = now(), updated_at = now()
    where status = 'paid' and starts_at + make_interval(mins => round(hours * 60)::int) + interval '48 hours' < now()
      and not exists (select 1 from public.reports r where r.booking_id = bookings.id)
    returning 1)
  select count(*) into done from c;
  with e as (
    update public.bookings set status = 'cancelled', updated_at = now()
    where status in ('requested', 'accepted') and starts_at < now()
    returning 1)
  select count(*) into expired from e;
  return jsonb_build_object('completed', done, 'expired', expired);
end $function$;
revoke execute on function public.server_close_old_bookings(text) from public, anon, authenticated;
grant execute on function public.server_close_old_bookings(text) to anon, authenticated;

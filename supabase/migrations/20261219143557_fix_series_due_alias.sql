-- Applied to production as migration 20261219143557 "fix_series_due_alias" (exported from supabase_migrations.schema_migrations).
-- The loop variable "s" clashed with the table alias "s", so the daily weekly-bookings job failed ("s.id" is ambiguous).
CREATE OR REPLACE FUNCTION public.server_series_due(p_secret text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare ser record; nxt timestamptz;
begin
  perform private.check_secret(p_secret);
  for ser in select * from public.booking_series where status = 'active' loop
    select max(starts_at) + interval '7 days' into nxt from public.bookings where series_id = ser.id;
    while nxt is not null and nxt < now() + interval '7 days' loop
      if nxt > now() then
        insert into public.bookings (client_id, student_id, series_id, activity, method, starts_at, hours, rate_cents, amount_cents, location, note, status)
        values (ser.client_id, ser.student_id, ser.id, ser.activity, ser.method, nxt, ser.hours, ser.rate_cents, greatest(round(ser.rate_cents * ser.hours), 500), ser.location, ser.note, 'accepted')
        on conflict (series_id, starts_at) do nothing;
      end if;
      nxt := nxt + interval '7 days';
    end loop;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents, 'title', b.activity,
      'customer', sp.customer, 'payment_method', sp.payment_method, 'account', sp.stripe_account,
      'account_enabled', coalesce(pa.charges_enabled, false) and pa.stripe_account_id = sp.stripe_account))
    from public.bookings b
    join public.booking_series bs on bs.id = b.series_id and bs.status = 'active'
    join private.series_payment sp on sp.series_id = b.series_id
    left join private.payout_accounts pa on pa.user_id = b.student_id
    where b.status = 'accepted' and b.charge_attempted_at is null and b.starts_at between now() and now() + interval '2 days'), '[]'::jsonb);
end $function$;

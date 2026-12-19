-- Applied to production as migration 20261219025806 "connect_direct_charges" (exported from supabase_migrations.schema_migrations).
alter table private.series_payment add column if not exists stripe_account text;

CREATE OR REPLACE FUNCTION public.server_set_booking(p_secret text, p_booking uuid, p_status text, p_payment_intent text DEFAULT NULL::text, p_session text DEFAULT NULL::text, p_transfer text DEFAULT NULL::text, p_charge_error text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare cur text;
begin
  perform private.check_secret(p_secret);
  if p_status not in ('accepted','paid','completed','refunded','disputed','cancelled') then raise exception 'bad status'; end if;
  select status into cur from public.bookings where id = p_booking for update;
  if cur is null then return; end if;
  if cur <> p_status and not (
       (cur = 'accepted' and p_status in ('paid','cancelled'))
    or (cur = 'paid' and p_status in ('completed','refunded','disputed'))
    or (cur = 'completed' and p_status in ('refunded','disputed'))
    or (cur = 'disputed' and p_status = 'refunded')
  ) then return; end if;
  update public.bookings set status = p_status, updated_at = now(),
    stripe_payment_intent = coalesce(p_payment_intent, stripe_payment_intent), stripe_checkout_session = coalesce(p_session, stripe_checkout_session),
    transfer_id = coalesce(p_transfer, transfer_id),
    charge_error = case when p_status = 'paid' then null else coalesce(p_charge_error, charge_error) end,
    paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else paid_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_booking;
end $function$;

CREATE OR REPLACE FUNCTION public.server_booking_charge_error(p_secret text, p_booking uuid, p_error text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  update public.bookings set charge_error = p_error, updated_at = now() where id = p_booking and status = 'accepted';
end $function$;

CREATE OR REPLACE FUNCTION public.server_save_series_card(p_secret text, p_series uuid, p_customer text, p_payment_method text, p_account text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  insert into private.series_payment (series_id, customer, payment_method, stripe_account) values (p_series, p_customer, p_payment_method, p_account)
  on conflict (series_id) do update set customer = excluded.customer, payment_method = excluded.payment_method, stripe_account = excluded.stripe_account;
end $function$;

CREATE OR REPLACE FUNCTION public.server_series_due(p_secret text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare s record; nxt timestamptz;
begin
  perform private.check_secret(p_secret);
  for s in select * from public.booking_series where status = 'active' loop
    select max(starts_at) + interval '7 days' into nxt from public.bookings where series_id = s.id;
    while nxt is not null and nxt < now() + interval '7 days' loop
      if nxt > now() then
        insert into public.bookings (client_id, student_id, series_id, activity, method, starts_at, hours, rate_cents, amount_cents, location, note, status)
        values (s.client_id, s.student_id, s.id, s.activity, s.method, nxt, s.hours, s.rate_cents, greatest(round(s.rate_cents * s.hours), 500), s.location, s.note, 'accepted')
        on conflict (series_id, starts_at) do nothing;
      end if;
      nxt := nxt + interval '7 days';
    end loop;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents, 'title', b.activity,
      'customer', sp.customer, 'payment_method', sp.payment_method, 'account', sp.stripe_account,
      'account_enabled', coalesce(pa.charges_enabled, false) and pa.stripe_account_id = sp.stripe_account))
    from public.bookings b
    join public.booking_series s on s.id = b.series_id and s.status = 'active'
    join private.series_payment sp on sp.series_id = b.series_id
    left join private.payout_accounts pa on pa.user_id = b.student_id
    where b.status = 'accepted' and b.charge_attempted_at is null and b.starts_at between now() and now() + interval '2 days'), '[]'::jsonb);
end $function$;

create table if not exists private.stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);
alter table private.stripe_events enable row level security;

CREATE OR REPLACE FUNCTION public.server_event_processed(p_secret text, p_event text)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  return exists (select 1 from private.stripe_events where id = p_event);
end $function$;

CREATE OR REPLACE FUNCTION public.server_event_done(p_secret text, p_event text, p_type text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
begin
  perform private.check_secret(p_secret);
  insert into private.stripe_events (id, type) values (p_event, p_type) on conflict (id) do nothing;
end $function$;

-- Applied to production as migration 20261211201410 "racs_booking_payments" (exported from supabase_migrations.schema_migrations).
alter table public.service_bookings add column if not exists stripe_checkout_session text, add column if not exists transfer_id text, add column if not exists paid_at timestamptz, add column if not exists completed_at timestamptz;

create or replace function public.server_booking(p_secret text, p_booking uuid)
returns jsonb language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('id', b.id, 'client_id', b.client_id, 'student_id', b.student_id, 'status', b.status, 'amount_cents', b.amount_cents,
    'fee_cents', b.fee_cents, 'title', s.title, 'payment_intent', b.stripe_payment_intent, 'transfer_id', b.transfer_id,
    'student_account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = b.student_id),
    'student_enabled', (select pa.charges_enabled from private.payout_accounts pa where pa.user_id = b.student_id))
    from public.service_bookings b join public.services s on s.id = b.service_id where b.id = p_booking);
end $$;

create or replace function public.server_set_booking(p_secret text, p_booking uuid, p_status text, p_payment_intent text default null, p_session text default null, p_transfer text default null)
returns void language plpgsql security definer set search_path to 'public', 'private' as $$
begin
  perform private.check_secret(p_secret);
  if p_status not in ('paid','completed','refunded','disputed','cancelled') then raise exception 'bad status'; end if;
  update public.service_bookings set status = p_status, updated_at = now(),
    stripe_payment_intent = coalesce(p_payment_intent, stripe_payment_intent), stripe_checkout_session = coalesce(p_session, stripe_checkout_session),
    transfer_id = coalesce(p_transfer, transfer_id),
    paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else paid_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_booking;
end $$;

revoke all on function public.server_booking(text, uuid) from public;
revoke all on function public.server_set_booking(text, uuid, text, text, text, text) from public;
grant execute on function public.server_booking(text, uuid) to anon, authenticated;
grant execute on function public.server_set_booking(text, uuid, text, text, text, text) to anon, authenticated;

create or replace function public.respond_booking(p_booking uuid, p_action text)
returns void language plpgsql security definer set search_path to '' as $$
declare b public.service_bookings;
begin
  select * into b from public.service_bookings where id = p_booking for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_action in ('accept','decline') then
    if b.student_id <> auth.uid() or b.status <> 'requested' then raise exception 'You can''t do that'; end if;
    update public.service_bookings set status = case when p_action = 'accept' then 'accepted' else 'declined' end, updated_at = now() where id = b.id;
  elsif p_action = 'cancel' then
    if auth.uid() not in (b.client_id, b.student_id) or b.status not in ('requested','accepted') then raise exception 'You can''t cancel this booking'; end if;
    update public.service_bookings set status = 'cancelled', updated_at = now() where id = b.id;
  else raise exception 'Unknown action'; end if;
end $$;

create or replace function public.my_service_bookings()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'service_id', b.service_id, 'title', s.title, 'category', s.category, 'pricing', s.pricing,
    'client_id', b.client_id, 'student_id', b.student_id, 'starts_at', b.starts_at, 'hours', b.hours, 'delivery', b.delivery, 'location', b.location,
    'note', b.note, 'amount_cents', b.amount_cents, 'fee_cents', b.fee_cents, 'status', b.status, 'created_at', b.created_at,
    'reviewed', exists(select 1 from public.service_reviews r where r.booking_id = b.id),
    'peer', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url)
             from public.profiles p where p.id = case when b.client_id = auth.uid() then b.student_id else b.client_id end))
    order by b.starts_at desc), '[]'::jsonb)
  from public.service_bookings b join public.services s on s.id = b.service_id
  where auth.uid() in (b.client_id, b.student_id);
$$;
revoke all on function public.my_service_bookings() from public, anon;
grant execute on function public.my_service_bookings() to authenticated;

/* ───────── The website's server: money and the daily job ───────── */

create function public.server_appointment(p_secret text, p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select to_jsonb(a) || jsonb_build_object('title', (select string_agg(x ->> 'name', ', ') from jsonb_array_elements(a.services) x),
      'account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = a.barber_id), 'enabled', (select pa.charges_enabled from private.payout_accounts pa where pa.user_id = a.barber_id))
    from public.appointments a where a.id = p_id);
end $$;

/** confirmed: the deposit counts. again: this payment was already recorded. return: it can't be kept, so send it back. */
create function public.server_deposit_paid(p_secret text, p_id uuid, p_intent text, p_live boolean) returns text language plpgsql security definer set search_path to '' as $$
declare a public.appointments;
begin
  perform private.check_secret(p_secret);
  select * into a from public.appointments where id = p_id;
  if not found or a.barber_id is null then return 'return'; end if;
  perform pg_advisory_xact_lock(hashtextextended('chair:' || a.barber_id::text, 0));
  select * into a from public.appointments where id = p_id for update;
  if a.payment_intent = p_intent then return 'again'; end if;
  if a.payment_intent is not null or a.starts_at <= now() then return 'return'; end if;
  -- Paid a moment after the hold ran out: still theirs if nobody took the time.
  if not (a.status = 'held' or (a.status = 'cancelled' and a.cancelled_by is null)) or private.hb_busy(a.barber_id, a.starts_at, a.ends_at, a.id) then return 'return'; end if;
  update public.appointments set status = 'confirmed', deposit = 'paid', payment_intent = p_intent, payment_live = p_live, paid_at = now(), hold_until = null, cancel_reason = null, updated_at = now() where id = a.id returning * into a;
  perform private.hb_tell(a.barber_id, a.client_id, 'booked', a, a.deposit_cents); perform private.hb_tell(a.client_id, a.barber_id, 'confirmed', a, a.deposit_cents);
  return 'confirmed';
end $$;

/** The deposit went back to the client: from a cancellation, or refunded by hand in Stripe. */
create function public.server_deposit_refunded(p_secret text, p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare a public.appointments;
begin
  perform private.check_secret(p_secret);
  update public.appointments set deposit = 'refunded', updated_at = now() where id = p_id and deposit in ('paid', 'refund_due', 'kept') returning * into a;
  if found then perform private.hb_tell(a.client_id, null, 'refunded', a, a.deposit_cents); end if;
end $$;
create function public.server_refunds_due(p_secret text) returns setof uuid language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); return query select id from public.appointments where deposit = 'refund_due' and payment_intent is not null order by updated_at limit 50; end $$;

/** Once a day: lets go of what ran out, finishes what happened, and reminds everyone about the next day and a half. */
create function public.server_daily(p_secret text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a public.appointments; done int := 0; told int := 0; gone int;
begin
  perform private.check_secret(p_secret);
  update public.appointments set status = 'cancelled', deposit = 'none', updated_at = now(), cancel_reason = case when status = 'held' then 'The deposit wasn''t paid in time' else 'The barber didn''t answer in time' end
    where (status = 'held' and hold_until <= now()) or (status = 'requested' and starts_at <= now());
  get diagnostics gone = row_count;
  for a in update public.appointments set status = 'completed', completed_at = ends_at, updated_at = now() where status = 'confirmed' and ends_at < now() - interval '2 hours' returning * loop
    done := done + 1; perform private.hb_tell(a.client_id, a.barber_id, 'completed', a); end loop;
  for a in update public.appointments set reminded_at = now() where status = 'confirmed' and reminded_at is null and client_id is not null and starts_at between now() and now() + interval '36 hours' returning * loop
    told := told + 1; perform private.hb_tell(a.client_id, a.barber_id, 'reminder', a); end loop;
  return jsonb_build_object('let_go', gone, 'completed', done, 'reminded', told);
end $$;

/** The $50. Only an approved barber can pay it, and one unfinished checkout is reused instead of making another. */
create function public.server_barber_fee(p_secret text, p_user uuid, p_attempt uuid default null, p_session text default null, p_expired boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x private.barber_private; st text;
begin
  perform private.check_secret(p_secret);
  select status into st from public.barbers where user_id = p_user;
  select * into x from private.barber_private where user_id = p_user for update;
  if st is null or not found then return null; end if;
  if p_attempt = x.checkout_attempt then
    if p_expired then update private.barber_private set checkout_attempt = gen_random_uuid(), checkout_session = null where user_id = p_user returning * into x;
    elsif p_session is not null then update private.barber_private set checkout_session = p_session where user_id = p_user returning * into x; end if;
  end if;
  return jsonb_build_object('status', st, 'paid', x.fee_paid_at is not null or x.fee_waived, 'attempt', x.checkout_attempt, 'session', x.checkout_session, 'missing', to_jsonb(private.hb_missing(p_user)));
end $$;
create function public.server_barber_fee_paid(p_secret text, p_user uuid, p_session text, p_live boolean, p_amount int) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  if exists (select 1 from private.barber_reversed_fees where session_id = p_session) then return jsonb_build_object('live', false, 'again', true); end if;
  update private.barber_private set fee_paid_at = now(), fee_session = p_session, fee_live = p_live, fee_amount = p_amount where user_id = p_user and fee_paid_at is null;
  if not found then return jsonb_build_object('live', false, 'again', exists (select 1 from private.barber_private where user_id = p_user and fee_session = p_session)); end if;
  return jsonb_build_object('live', private.hb_go_live(p_user), 'again', false);
end $$;
/** Refunding the fee takes the page down. */
create function public.server_barber_fee_reversed(p_secret text, p_user uuid, p_session text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  insert into private.barber_reversed_fees (session_id) values (p_session) on conflict do nothing;
  update private.barber_private set fee_paid_at = null, fee_session = null, fee_live = null, fee_amount = null, checkout_attempt = gen_random_uuid(), checkout_session = null where user_id = p_user and fee_session = p_session;
  if found then update public.barbers set status = 'approved', updated_at = now() where user_id = p_user and status in ('live', 'paused') and not (select fee_waived from private.barber_private where user_id = p_user); end if;
end $$;

/* ───────── Shared with fittte: only what appointments add ───────── */

do $$ declare d text; begin
  -- Someone you have an appointment with can see your private details, like someone you've booked before.
  d := pg_get_functiondef('public.can_see_private(uuid, uuid)'::regprocedure);
  d := replace(d, 'b.status in (''accepted'', ''paid'', ''completed'', ''disputed'', ''refunded'')))));', 'b.status in (''accepted'', ''paid'', ''completed'', ''disputed'', ''refunded'')))
      or exists (select 1 from public.appointments a where a.status in (''requested'', ''confirmed'', ''completed'') and p_viewer in (a.client_id, a.barber_id) and p_owner in (a.client_id, a.barber_id))));');
  if d not like '%public.appointments%' then raise exception 'can_see_private changed'; end if; execute d;

  d := pg_get_functiondef('public.delete_my_account()'::regprocedure);
  d := replace(d, '  perform private.snapshot_member_bookings(me);', '  if exists (select 1 from public.appointments a where me in (a.client_id, a.barber_id) and (a.deposit = ''refund_due'' or (a.status in (''requested'', ''held'', ''confirmed'') and a.ends_at > now() and not a.walk_in))) then
    raise exception ''You have appointments coming up. Cancel them first, then delete your account.'';
  end if;
  perform private.snapshot_member_bookings(me);');
  if d not like '%public.appointments%' then raise exception 'delete_my_account changed'; end if; execute d;

  -- Suspending cancels what's ahead, tells the other person and sends deposits back.
  d := pg_get_functiondef('public.admin_suspend_member(uuid, text)'::regprocedure);
  d := replace(d, '  -- Signed out everywhere, and no way back in until restored.', '  perform private.hb_suspend(p_user, me);
  -- Signed out everywhere, and no way back in until restored.');
  if d not like '%hb_suspend%' then raise exception 'admin_suspend_member changed'; end if; execute d;

  d := pg_get_functiondef('public.admin_reports()'::regprocedure);
  d := replace(d, '''amount_cents'', b.amount_cents, ''status'', b.status) end)', '''amount_cents'', b.amount_cents, ''status'', b.status) end,
      ''appointment'', (select jsonb_build_object(''id'', a.id, ''services'', a.services, ''starts_at'', a.starts_at, ''price_cents'', a.price_cents, ''status'', a.status, ''deposit'', a.deposit) from public.appointments a where a.id = r.appointment_id))');
  if d not like '%public.appointments%' then raise exception 'admin_reports changed'; end if; execute d;

  d := pg_get_functiondef('public.send_dm(uuid, text)'::regprocedure);
  execute replace(d, 'That person isn''''t on fittte', 'That person isn''''t here anymore');

  -- The email and phone alert job calls whichever site is live.
  d := pg_get_functiondef('private.email_notification()'::regprocedure);
  if d like '%''https://www.fittte.com%' then d := regexp_replace(d, '''https://www\.fittte\.com', '(select site_url from public.app_settings limit 1) || ''', 'g'); execute d; end if;
end $$;

create function private.hb_suspend(p_user uuid, p_admin uuid) returns void language plpgsql security definer set search_path to '' as $$
declare a public.appointments;
begin
  for a in update public.appointments set status = 'cancelled', cancelled_by = p_admin, updated_at = now(), deposit = case when deposit = 'paid' then 'refund_due' else 'none' end
    where p_user in (client_id, barber_id) and status in ('requested', 'held', 'confirmed') and starts_at > now() returning * loop
    perform private.hb_tell(case when a.client_id = p_user then a.barber_id else a.client_id end, null, 'unavailable', a, case when a.deposit = 'refund_due' then a.deposit_cents end);
  end loop;
end $$;

alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username <> all (array['admin','api','bookings','categories','dashboard','explore','feed','help','legal','messages','notifications','p','partners','posts','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search','barbers','appointments','apply','book','pay','for-barbers','pricing','support','haitianbarbers','barber'])) not valid;

/* ───────── Who can call what ───────── */
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname like 'hb\_%') or (n.nspname = 'public' and p.proname in ('browse_barbers','barber_detail','open_times','my_appointments','book_barber','respond_appointment','move_appointment','add_walk_in','review_barber','save_barber_mark','saved_barber_list',
      'my_barber','save_barber','save_barber_service','remove_barber_service','add_barber_photo','remove_barber_photo','add_time_off','remove_time_off','submit_barber','pause_barber','hb_account','set_language','admin_barbers','admin_review_barber','admin_appointments',
      'server_appointment','server_deposit_paid','server_deposit_refunded','server_refunds_due','server_daily','server_barber_fee','server_barber_fee_paid','server_barber_fee_reversed')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'private' then continue; end if;
    if f.proname like 'server\_%' then execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname in ('browse_barbers', 'barber_detail', 'open_times') then execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    else execute format('grant execute on function %s to authenticated, service_role', f.sig); end if;
  end loop;
end $$;

/* ───────── Details the server needs: the member's language, and what payout setup can fill in ───────── */
do $$ declare d text; begin
  d := pg_get_functiondef('public.server_claim_notification_email(text, uuid)'::regprocedure);
  d := replace(d, 'return jsonb_build_object(', 'return jsonb_build_object(''lang'', (select p.lang from public.profiles p where p.id = n.user_id), ');
  if d not like '%p.lang%' then raise exception 'server_claim_notification_email changed'; end if; execute d;
  d := pg_get_functiondef('public.server_claim_notification_push(text, uuid)'::regprocedure);
  d := replace(d, 'return jsonb_build_object(', 'return jsonb_build_object(''lang'', (select p.lang from public.profiles p where p.id = n.user_id), ');
  if d not like '%p.lang%' then raise exception 'server_claim_notification_push changed'; end if; execute d;
end $$;
create function public.server_barber_personal(p_secret text, p_user uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('status', b.status, 'fullName', x.full_name, 'birthdate', x.birthdate, 'phone', x.phone, 'city', b.city, 'state', b.state)
    from public.barbers b left join private.barber_private x on x.user_id = b.user_id where b.user_id = p_user);
end $$;
revoke all on function public.server_barber_personal(text, uuid) from public, anon, authenticated;
grant execute on function public.server_barber_personal(text, uuid) to service_role;

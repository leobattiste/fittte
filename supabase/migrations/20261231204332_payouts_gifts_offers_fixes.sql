-- Four faults found in the December 2026 review.

-- 1. Payouts. This still asked for the partner application of the old product, which nobody can start anymore, so a new barber's
--    Stripe account was made and then refused here. A barber page is what makes someone a barber now.
create or replace function private.stripe_set_payout_account(p_secret text, p_user uuid, p_account text, p_enabled boolean, p_livemode boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare existing text;
begin
  perform private.check_secret(p_secret);
  if p_user is null or p_account is null or p_account !~ '^acct_' or p_livemode is null or p_enabled is null then
    raise exception 'Invalid payout account' using errcode='22023';
  end if;
  if not exists (select 1 from public.barbers where user_id=p_user and status <> 'removed')
     and not exists (select 1 from public.profiles where id=p_user and student_verified_at is not null)
     and not exists (select 1 from private.partner_applications where user_id=p_user and started_at is not null) then
    raise exception 'Start your barber application first.';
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
end $$;

-- 2. Gift cards and blocks. blocked_between only answers the two people themselves, and the server is neither of them,
--    so someone who was blocked could still buy. The server looks at the list itself.
create or replace function public.server_gift_start(p_secret text, p_user uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g private.gift_cards; barber uuid := (p ->> 'barber')::uuid; cents int := (p ->> 'cents')::int; mail text := lower(trim(coalesce(p ->> 'email', '')));
begin
  perform private.check_secret(p_secret);
  if public.is_suspended(p_user) then raise exception 'This account is suspended'; end if;
  if barber = p_user then raise exception 'You can''t buy a gift card for yourself to your own shop'; end if;
  if not private.gift_open(barber) or exists (select 1 from public.blocks b where (b.blocker_id = p_user and b.blocked_id = barber) or (b.blocker_id = barber and b.blocked_id = p_user)) then raise exception 'This barber isn''t selling gift cards right now'; end if;
  if cents is null or cents not between 1000 and 50000 or cents % 100 <> 0 then raise exception 'Pick a whole amount from $10 to $500'; end if;
  if mail <> '' and mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Check the email address'; end if;
  if (select count(*) from private.gift_cards where buyer_id = p_user and created_at > now() - interval '1 day') >= 20 then raise exception 'That''s a lot of gift cards today. Try again tomorrow.'; end if;
  insert into private.gift_cards (code, barber_id, buyer_id, barber_name, buyer_name, to_name, to_email, message, lang, amount_cents)
  values (private.gift_code(), barber, p_user, private.hb_name(barber), private.hb_name(p_user), left(trim(coalesce(p ->> 'name', '')), 60), left(mail, 200), left(trim(coalesce(p ->> 'message', '')), 300), (select x.lang from public.profiles x where x.id = p_user), cents) returning * into g;
  return private.gift_full(g);
end $$;

-- 3. A gift card's email is claimed before it's sent, so two requests never send it twice. When sending fails the claim is
--    given back, and the daily job tries again for a week.
create function public.server_gift_email_failed(p_secret text, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  update private.gift_cards set emailed_at = null where id = p_id and status = 'active';
end $$;
revoke all on function public.server_gift_email_failed(text, uuid) from public, anon, authenticated;
grant execute on function public.server_gift_email_failed(text, uuid) to service_role;

create or replace function public.server_gifts_due(p_secret text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  delete from private.gift_cards where status = 'pending' and created_at < now() - interval '3 days';
  return jsonb_build_object('refund', coalesce((select jsonb_agg(id) from private.gift_cards where status = 'refund_due'), '[]'), 'email', coalesce((select jsonb_agg(id) from private.gift_cards where status = 'active' and to_email <> '' and emailed_at is null and paid_at > now() - interval '7 days'), '[]'));
end $$;

-- 4. Offers. An empty list means every service. Saving an offer whose services were all removed emptied the list,
--    which quietly put the discount on everything.
do $$
declare def text := pg_get_functiondef('public.save_offer(jsonb)'::regprocedure);
  old constant text := 'in (select jsonb_array_elements_text(p -> ''service_ids''))); end if;';
begin
  if position(old in def) = 0 then raise exception 'save_offer changed: check this migration'; end if;
  execute replace(def, old, 'in (select jsonb_array_elements_text(p -> ''service_ids'')));
    if cardinality(o.service_ids) = 0 and jsonb_array_length(p -> ''service_ids'') > 0 then raise exception ''Those services are gone. Pick the services again.''; end if; end if;');
end $$;

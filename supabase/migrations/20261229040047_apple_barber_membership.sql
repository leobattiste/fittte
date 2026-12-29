-- Keep each billing provider's records while projecting one membership onto the barber's page.
create table private.apple_barber_subscriptions (
  environment text not null check (environment in ('Production', 'Sandbox')),
  original_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  every text not null check (every in ('month', 'year')),
  state smallint not null check (state between 1 and 5),
  expires_at timestamptz not null,
  access_until timestamptz not null,
  auto_renews boolean not null,
  free_trial boolean not null,
  price_milli integer check (price_milli >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  signed_at timestamptz not null,
  checked_at timestamptz not null default now(),
  primary key (environment, original_id)
);
alter table private.apple_barber_subscriptions enable row level security;
create index apple_barber_subscriptions_user on private.apple_barber_subscriptions (user_id, access_until desc);
create index apple_barber_subscriptions_due on private.apple_barber_subscriptions (checked_at) where state in (1, 3, 4);

alter table private.barber_plans
  add column price_cents integer check (price_cents >= 0),
  add column checkout_provider text check (checkout_provider in ('stripe', 'apple')),
  add column checkout_token uuid,
  add column checkout_until timestamptz;

-- Quotes for old Stripe subscriptions if they have not been reconciled since the new price launched.
update private.barber_plans set price_cents = case every when 'month' then 1400 when 'year' then 14000 end
where subscription is not null and price_cents is null;

create function private.hb_apple_plan(p_user uuid) returns private.apple_barber_subscriptions
language sql stable security definer set search_path to '' as $$
  select a from private.apple_barber_subscriptions a
  where a.user_id = p_user
  order by (a.state in (1, 4) and a.access_until > now()) desc,
    (a.state = 3 and a.expires_at > now() - interval '60 days') desc,
    (a.environment = 'Production') desc, a.expires_at desc, a.signed_at desc, a.original_id
  limit 1
$$;

create or replace function private.hb_plan_ok(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.barbers b where b.user_id = p_user and b.demo)
    or exists (select 1 from private.barber_private x where x.user_id = p_user and x.fee_waived)
    or exists (select 1 from private.barber_plans s where s.user_id = p_user
      and (s.status in ('trialing', 'active') or (s.status = 'past_due' and coalesce(s.late_since, now()) > now() - interval '14 days')))
    or exists (select 1 from private.apple_barber_subscriptions a where a.user_id = p_user and a.state in (1, 4) and a.access_until > now())
$$;

create or replace function private.hb_plan(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  s private.barber_plans;
  a private.apple_barber_subscriptions;
  apple_status text;
  waived boolean;
  trial_used boolean;
begin
  select * into s from private.barber_plans where user_id = p_user;
  a := private.hb_apple_plan(p_user);
  select x.fee_waived into waived from private.barber_private x where x.user_id = p_user;
  trial_used := coalesce(s.trial_used, false) or a.original_id is not null;
  if a.original_id is not null and (s.subscription is null or (
    s.status not in ('trialing', 'active', 'past_due') and
    (a.access_until > now() or a.state = 3 or a.signed_at >= s.updated_at)
  )) then
    apple_status := case
      when a.state = 1 and a.access_until > now() then case when a.free_trial then 'trialing' else 'active' end
      when a.state in (3, 4) and a.expires_at > now() - interval '60 days' then 'past_due'
      else 'canceled' end;
    return jsonb_build_object('ok', private.hb_plan_ok(p_user), 'free', coalesce(waived, false),
      'provider', 'apple', 'status', apple_status, 'every', a.every,
      'renews_at', case when a.state = 4 then a.access_until else a.expires_at end,
      'trial_end', case when a.free_trial then a.expires_at end, 'cancels', not a.auto_renews,
      'trial_used', trial_used, 'live', a.environment = 'Production',
      'price_milli', a.price_milli, 'currency', a.currency);
  end if;
  return jsonb_build_object('ok', private.hb_plan_ok(p_user), 'free', coalesce(waived, false),
    'provider', case when s.subscription is not null then 'stripe' end,
    'status', coalesce(s.status, 'none'), 'every', s.every, 'renews_at', s.renews_at, 'trial_end', s.trial_end,
    'cancels', coalesce(s.cancels, false), 'trial_used', trial_used, 'live', s.live,
    'price_milli', s.price_cents * 10, 'currency', case when s.price_cents is not null then 'USD' end);
end $$;

create or replace function public.server_barber_plan(p_secret text, p_user uuid, p_attempt uuid default null, p_session text default null, p_expired boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare x private.barber_private; s private.barber_plans; st text; miss text[];
begin
  perform private.check_secret(p_secret);
  select status into st from public.barbers where user_id = p_user;
  select * into x from private.barber_private where user_id = p_user;
  if st is null then return null; end if;
  insert into private.barber_plans (user_id) values (p_user) on conflict do nothing;
  select * into s from private.barber_plans where user_id = p_user for update;
  if p_attempt = s.attempt then
    if p_expired and p_session = s.session then
      update private.barber_plans set attempt = gen_random_uuid(), session = null where user_id = p_user returning * into s;
    elsif p_session is not null and (s.session is null or s.session = p_session) then
      update private.barber_plans set session = p_session where user_id = p_user returning * into s;
    end if;
  end if;
  miss := private.hb_missing(p_user);
  return jsonb_build_object('page', st, 'ready', x.ready_at is not null and cardinality(miss) = 0, 'waived', coalesce(x.fee_waived, false),
    'attempt', s.attempt, 'session', s.session, 'customer', s.customer, 'subscription', s.subscription, 'status', s.status,
    'every', s.every, 'cancels', s.cancels, 'trial_used', s.trial_used, 'checkout_token', s.checkout_token);
end $$;

-- A single row lock protects checkout initiation across Apple and Stripe. Existing Stripe IDs and
-- sessions still belong to Stripe. Pending Apple approval blocks a second checkout for up to a day.
create function public.server_barber_plan_checkout(p_secret text, p_user uuid, p_provider text, p_action text, p_token uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  s private.barber_plans;
  a private.apple_barber_subscriptions;
  b_status text;
  ready_at timestamptz;
begin
  perform private.check_secret(p_secret);
  if p_provider is null or p_provider not in ('apple', 'stripe')
    or p_action is null or p_action not in ('start', 'release', 'pending') then
    raise exception 'Invalid checkout operation';
  end if;
  select b.status into b_status from public.barbers b where b.user_id = p_user;
  if b_status is null or b_status = 'removed' then return jsonb_build_object('outcome', 'unavailable'); end if;
  insert into private.barber_plans (user_id) values (p_user) on conflict do nothing;
  select * into s from private.barber_plans where user_id = p_user for update;

  if p_action <> 'start' then
    if s.checkout_provider = p_provider and s.checkout_token = p_token and (p_provider = 'apple' or s.session is null) then
      if p_action = 'pending' then
        update private.barber_plans set checkout_until = now() + interval '24 hours' where user_id = p_user;
      else
        update private.barber_plans set checkout_provider = null, checkout_token = null, checkout_until = null where user_id = p_user;
      end if;
    end if;
    return jsonb_build_object('outcome', 'ok');
  end if;

  a := private.hb_apple_plan(p_user);
  if private.hb_plan_ok(p_user) or s.status in ('trialing', 'active', 'past_due')
    or (a.state = 3 and a.expires_at > now() - interval '60 days') then
    return jsonb_build_object('outcome', 'active');
  end if;
  if b_status = 'draft' then
    select x.ready_at into ready_at from private.barber_private x where x.user_id = p_user;
    if ready_at is null or cardinality(private.hb_missing(p_user)) > 0 then
      return jsonb_build_object('outcome', 'draft');
    end if;
  end if;
  if s.checkout_until > now() then
    if s.checkout_provider = 'stripe' and p_provider = 'stripe' then
      return jsonb_build_object('outcome', 'ok', 'token', s.checkout_token);
    end if;
    return jsonb_build_object('outcome', 'busy');
  end if;
  if p_provider = 'apple' and s.session is not null then return jsonb_build_object('outcome', 'busy'); end if;

  update private.barber_plans set checkout_provider = p_provider, checkout_token = gen_random_uuid(),
    checkout_until = now() + case when p_provider = 'stripe' then interval '35 minutes' else interval '15 minutes' end
    where user_id = p_user returning * into s;
  return jsonb_build_object('outcome', 'ok', 'token', s.checkout_token);
end $$;

-- Existing deployments keep using the original RPC while the new one also records the actual Stripe price.
create function public.server_barber_plan_set(p_secret text, p_user uuid, p_customer text, p_subscription text,
  p_status text, p_every text, p_renews timestamptz, p_trial_end timestamptz, p_cancels boolean, p_live boolean,
  p_price_cents integer) returns jsonb language plpgsql security definer set search_path to '' as $$
declare result jsonb;
begin
  result := public.server_barber_plan_set(p_secret, p_user, p_customer, p_subscription, p_status, p_every, p_renews, p_trial_end, p_cancels, p_live);
  if (result->>'kept')::boolean then
    update private.barber_plans set price_cents = coalesce(p_price_cents, price_cents),
      checkout_provider = case when checkout_provider = 'apple' then checkout_provider end,
      checkout_token = case when checkout_provider = 'apple' then checkout_token end,
      checkout_until = case when checkout_provider = 'apple' then checkout_until end
      where user_id = p_user and subscription = p_subscription;
  end if;
  return result;
end $$;

-- Only the server that checked the purchase with Apple may write. Refunds and renewals may be
-- delivered more than once or out of order, so older signed state never replaces newer state.
create function public.server_apple_barber_plan_set(p_secret text, p_user uuid, p_environment text, p_original text,
  p_every text, p_state smallint, p_expires timestamptz, p_access_until timestamptz, p_auto_renews boolean,
  p_free_trial boolean, p_price_milli integer, p_currency text, p_signed timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  owner uuid;
  applied boolean;
begin
  perform private.check_secret(p_secret);
  if not exists (select 1 from public.barbers where user_id = p_user) then return jsonb_build_object('kept', false); end if;
  insert into private.barber_plans (user_id) values (p_user) on conflict do nothing;
  perform 1 from private.barber_plans where user_id = p_user for update;
  insert into private.apple_barber_subscriptions as a (environment, original_id, user_id, every, state, expires_at,
    access_until, auto_renews, free_trial, price_milli, currency, signed_at)
  values (p_environment, p_original, p_user, p_every, p_state, p_expires,
    p_access_until, p_auto_renews, p_free_trial, p_price_milli, p_currency, p_signed)
  on conflict (environment, original_id) do update
    set every = excluded.every, state = excluded.state, expires_at = excluded.expires_at,
      access_until = excluded.access_until, auto_renews = excluded.auto_renews, free_trial = excluded.free_trial,
      price_milli = coalesce(excluded.price_milli, a.price_milli), currency = coalesce(excluded.currency, a.currency),
      signed_at = excluded.signed_at, checked_at = now()
    where a.user_id = p_user and (a.signed_at < excluded.signed_at or (
      a.signed_at = excluded.signed_at and (a.state not in (2, 5) or excluded.state = a.state)
    ));
  applied := found;

  select user_id into owner from private.apple_barber_subscriptions where environment = p_environment and original_id = p_original;
  if owner is distinct from p_user then return jsonb_build_object('kept', false); end if;
  if applied then
    update private.barber_plans set trial_used = true,
      checkout_provider = case when checkout_provider = 'stripe' then checkout_provider end,
      checkout_token = case when checkout_provider = 'stripe' then checkout_token end,
      checkout_until = case when checkout_provider = 'stripe' then checkout_until end
      where user_id = p_user;
    perform private.hb_plan_page(p_user);
  else
    update private.apple_barber_subscriptions set checked_at = now()
      where environment = p_environment and original_id = p_original and user_id = p_user;
  end if;
  return jsonb_build_object('kept', true);
end $$;

create function public.server_apple_barber_plans_due(p_secret text)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return coalesce((select jsonb_agg(to_jsonb(d)) from (
    select a.user_id, a.environment, a.original_id from private.apple_barber_subscriptions a
    join public.barbers b on b.user_id = a.user_id
    where a.state in (1, 3, 4) and a.expires_at > now() - interval '60 days'
      and a.checked_at < now() - interval '20 hours'
    order by a.checked_at limit 30
  ) d), '[]'::jsonb);
end $$;

revoke all on function private.hb_apple_plan(uuid) from public, anon, authenticated;
revoke all on function public.server_barber_plan_checkout(text, uuid, text, text, uuid),
  public.server_barber_plan_set(text, uuid, text, text, text, text, timestamptz, timestamptz, boolean, boolean, integer),
  public.server_apple_barber_plan_set(text, uuid, text, text, text, smallint, timestamptz, timestamptz, boolean, boolean, integer, text, timestamptz),
  public.server_apple_barber_plans_due(text) from public, anon, authenticated;
grant execute on function public.server_barber_plan_checkout(text, uuid, text, text, uuid),
  public.server_barber_plan_set(text, uuid, text, text, text, text, timestamptz, timestamptz, boolean, boolean, integer),
  public.server_apple_barber_plan_set(text, uuid, text, text, text, smallint, timestamptz, timestamptz, boolean, boolean, integer, text, timestamptz),
  public.server_apple_barber_plans_due(text) to service_role;

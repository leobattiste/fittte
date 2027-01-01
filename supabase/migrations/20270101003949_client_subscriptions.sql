/*
 * Subscriptions a barber sells to clients: a price a month for a number of visits. The money goes straight to the barber's Stripe
 * balance, like deposits and gift cards. A client keeps the price, visits and services they signed up for, whatever the barber changes later.
 */
create function pg_temp.patch(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(a in d) = 0 then raise exception '% has changed', f; end if;
  execute replace(d, a, b);
end $$;

/* ───────── Tables. Private: people reach them only through the functions below. ───────── */
create table private.client_plans (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.barbers (user_id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60), price_cents int not null check (price_cents between 500 and 100000), visits int not null check (visits between 1 and 8),
  service_ids uuid[] not null check (cardinality(service_ids) > 0), active boolean not null default true, created_at timestamptz not null default now());
create index client_plans_user on private.client_plans (user_id);

-- `visits_left` is filled when a month is paid and goes down when they book. What isn't used doesn't move to the next month.
create table private.client_subs (
  id uuid primary key default gen_random_uuid(), plan_id uuid references private.client_plans (id) on delete set null,
  barber_id uuid references public.profiles (id) on delete set null, client_id uuid references public.profiles (id) on delete set null, barber_name text not null, client_name text not null,
  name text not null, price_cents int not null, visits int not null, service_ids uuid[] not null,
  account text not null, customer text, subscription text unique, live boolean,
  status text not null default 'pending' check (status in ('pending', 'active', 'past_due', 'ended')), ending boolean not null default false, stopped_by text check (stopped_by in ('client', 'barber', 'us')),
  visits_left int not null default 0 check (visits_left >= 0), paid_from timestamptz, paid_until timestamptz, last_invoice text,
  started_at timestamptz, ended_at timestamptz, created_at timestamptz not null default now());
create index client_subs_plan on private.client_subs (plan_id); create index client_subs_barber on private.client_subs (barber_id); create index client_subs_client on private.client_subs (client_id);
-- One at a time with each barber.
create unique index client_subs_one on private.client_subs (barber_id, client_id) where status in ('active', 'past_due');
alter table private.client_plans enable row level security; alter table private.client_subs enable row level security;
revoke all on private.client_plans, private.client_subs from public, anon, authenticated;

-- sub_cents is what the subscription covers, already taken off price_cents. sub_used turns false when the visit goes back to the client.
alter table public.appointments add column sub_id uuid references private.client_subs (id) on delete set null, add column sub_name text,
  add column sub_cents int not null default 0 check (sub_cents >= 0), add column sub_used boolean not null default false;
create index appointments_sub on public.appointments (sub_id) where sub_id is not null;

/* ───────── What people see ───────── */
-- blocked_between only answers the person who's signed in; our server asks for both.
create function private.sub_blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.blocks x where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a)) $$;
create function private.sub_open(p_barber uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.barbers b where b.user_id = p_barber and b.status = 'live' and b.taking and not b.demo) and public.partner_can_be_paid(p_barber) $$;
/** Only plans that still cover something can be bought. */
create function private.sub_offers(p_barber uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select case when private.sub_open(p_barber) then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'price_cents', x.price_cents, 'visits', x.visits, 'service_ids', x.service_ids, 'active', true) order by x.price_cents, x.created_at)
    from private.client_plans x where x.user_id = p_barber and x.active and exists (select 1 from public.barber_services s where s.user_id = p_barber and s.active and s.id = any (x.service_ids))), '[]') else '[]' end $$;
/** A client can take back a cancellation, or one we made while the barber was away. Not one the barber made. */
create function private.sub_can_keep(s private.client_subs) returns boolean language sql stable security definer set search_path to '' as $$
  select s.ending and s.status in ('active', 'past_due') and s.stopped_by is distinct from 'barber' and private.sub_open(s.barber_id) and not public.is_suspended(s.client_id) and not private.sub_blocked(s.barber_id, s.client_id) $$;
create function private.sub_row(s private.client_subs, p_me uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'side', case when s.barber_id = p_me then 'barber' else 'client' end, 'plan_id', s.plan_id, 'name', s.name, 'price_cents', s.price_cents, 'visits', s.visits, 'visits_left', case when s.status = 'active' and s.paid_until > now() then s.visits_left else 0 end,
    'service_ids', s.service_ids, 'services', coalesce((select jsonb_agg(x.name order by x.sort, x.created_at) from public.barber_services x where x.user_id = s.barber_id and x.active and x.id = any (s.service_ids)), '[]'),
    'status', s.status, 'ending', s.ending, 'can_keep', s.client_id = p_me and private.sub_can_keep(s), 'paid_until', s.paid_until, 'started_at', s.started_at, 'ended_at', s.ended_at,
    'peer', (select jsonb_build_object('id', coalesce(o.id::text, ''), 'name', o.name, 'username', p.username, 'avatar_url', p.avatar_url)
      from (select case when s.barber_id = p_me then s.client_id else s.barber_id end id, case when s.barber_id = p_me then s.client_name else s.barber_name end name) o left join public.profiles p on p.id = o.id)) $$;
create function private.sub_tell(p_to uuid, p_actor uuid, p_what text, s private.client_subs) returns void language sql security definer set search_path to '' as $$
  insert into public.notifications (user_id, kind, actor_id, amount_cents, body) select p_to, 'booking', p_actor, s.price_cents, p_what || '|' || replace(s.name, '|', ' ') || '|' || s.id || '||' where p_to is not null $$;

create function public.my_subs() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(private.sub_row(s, auth.uid()) order by s.status = 'ended', s.started_at desc), '[]') from private.client_subs s where s.client_id = auth.uid() and s.status <> 'pending' $$;
/** The barber's side: what they sell and who pays for it. */
create function public.my_client_plans() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('payouts', public.partner_can_be_paid(b.user_id),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'price_cents', x.price_cents, 'visits', x.visits, 'service_ids', x.service_ids, 'active', x.active,
      'people', (select count(*) from private.client_subs s where s.plan_id = x.id and s.status in ('active', 'past_due'))) order by x.created_at) from private.client_plans x where x.user_id = b.user_id), '[]'),
    'subs', coalesce((select jsonb_agg(private.sub_row(s, b.user_id) order by s.status = 'ended', s.started_at desc) from (select * from private.client_subs y where y.barber_id = b.user_id and (y.status in ('active', 'past_due') or (y.status = 'ended' and y.ended_at > now() - interval '60 days')) order by y.started_at desc limit 500) s), '[]'))
  from public.barbers b where b.user_id = auth.uid() $$;
create function public.save_client_plan(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); x private.client_plans;
begin
  perform 1 from public.barbers b where b.user_id = me and b.status in ('live', 'paused') for update;
  if not found then raise exception 'Your barber page isn''t live yet'; end if;
  if p ? 'id' then
    select * into x from private.client_plans where id = (p ->> 'id')::uuid and user_id = me for update;
    if not found then raise exception 'That subscription is gone'; end if;
  else
    if not public.partner_can_be_paid(me) then raise exception 'Set up payouts first, so the money reaches your bank'; end if;
    if (select count(*) from private.client_plans where user_id = me) >= 10 then raise exception 'You can have up to 10 subscriptions. Remove one first.'; end if;
    x.id := gen_random_uuid(); x.user_id := me; x.active := true; x.created_at := now();
  end if;
  x.name := trim(coalesce(p ->> 'name', x.name)); x.price_cents := coalesce((p ->> 'price_cents')::int, x.price_cents); x.visits := coalesce((p ->> 'visits')::int, x.visits); x.active := coalesce((p ->> 'active')::boolean, x.active);
  if p ? 'service_ids' then x.service_ids := array(select s.id from public.barber_services s where s.user_id = me and s.active and s.id::text in (select jsonb_array_elements_text(p -> 'service_ids'))); end if;
  if char_length(coalesce(x.name, '')) not between 2 and 60 then raise exception 'Give the subscription a name'; end if;
  if coalesce(x.price_cents, 0) not between 500 and 100000 then raise exception 'Prices are $5 to $1,000'; end if;
  if coalesce(x.visits, 0) not between 1 and 8 then raise exception 'Pick between 1 and 8 visits a month'; end if;
  if coalesce(cardinality(x.service_ids), 0) = 0 then raise exception 'Pick at least one service'; end if;
  insert into private.client_plans select x.* on conflict (id) do update set name = excluded.name, price_cents = excluded.price_cents, visits = excluded.visits, service_ids = excluded.service_ids, active = excluded.active;
  return public.my_client_plans();
end $$;
/** Clients who already have it keep it until they or the barber end it. */
create function public.remove_client_plan(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin delete from private.client_plans where id = p_id and user_id = private.hb_me(); return public.my_client_plans(); end $$;

/* ───────── Booking with a subscription ───────── */
select pg_temp.patch('public.book_visit(jsonb)', 'used int := 0; stake int := 0;', 'used int := 0; stake int := 0; sb private.client_subs; rest uuid[]; cover int := 0;');
select pg_temp.patch('public.book_visit(jsonb)', 'deal := private.hb_deal(p_barber, me, p_services, (p_starts at time zone b.timezone)::date); off := coalesce((deal ->> ''off'')::int, 0); price := (k ->> ''price'')::int - off;',
  '-- One visit covers every service of theirs in it. Offers, gift cards and the deposit are only about the rest.
  rest := p_services;
  if nullif(p ->> ''sub'', '''') is not null then
    select * into sb from private.client_subs where id = (p ->> ''sub'')::uuid and client_id = me and barber_id = p_barber for update;
    if not found or sb.status <> ''active'' or sb.paid_until <= now() then raise exception ''Your subscription isn''''t active right now''; end if;
    if sb.visits_left < 1 then raise exception ''You''''ve used all your visits this month''; end if;
    rest := array(select x from unnest(p_services) x where x <> all (sb.service_ids));
    if cardinality(rest) = cardinality(p_services) then raise exception ''Your subscription doesn''''t cover these services''; end if;
    select coalesce(sum(s.price_cents), 0)::int into cover from public.barber_services s where s.user_id = p_barber and s.active and s.id = any (p_services) and s.id = any (sb.service_ids);
  end if;
  deal := private.hb_deal(p_barber, me, rest, (p_starts at time zone b.timezone)::date); off := coalesce((deal ->> ''off'')::int, 0); price := (k ->> ''price'')::int - cover - off;');
select pg_temp.patch('public.book_visit(jsonb)', 'then (k ->> ''deposit'')::int else 0 end);', 'then (select coalesce(sum(s.deposit_cents), 0)::int from public.barber_services s where s.user_id = p_barber and s.active and s.id = any (rest)) else 0 end);');
select pg_temp.patch('public.book_visit(jsonb)', 'gift_id, gift_cents, gift_stake)', 'gift_id, gift_cents, gift_stake, sub_id, sub_name, sub_cents, sub_used)');
select pg_temp.patch('public.book_visit(jsonb)', 'used, stake)
  returning * into a;', 'used, stake, sb.id, sb.name, cover, sb.id is not null)
  returning * into a;
  if sb.id is not null then update private.client_subs set visits_left = visits_left - 1 where id = sb.id; end if;');

/** When a visit doesn't happen, it goes back to the client, unless they cancelled too late or didn't show up. The same rule as the deposit. */
create function private.sub_back() returns trigger language plpgsql security definer set search_path to '' as $$
declare give boolean := false;
begin
  if new.status in ('cancelled', 'declined') then
    give := not coalesce(old.status in ('confirmed', 'completed', 'no_show') and new.cancelled_by = new.client_id and new.starts_at - make_interval(hours => new.cancel_hours) < now(), false);
  elsif new.status = 'no_show' then give := new.no_show = 'refund';
  elsif new.status = 'completed' and old.status = 'no_show' and not new.sub_used then
    update private.client_subs set visits_left = visits_left - 1 where id = new.sub_id and visits_left > 0;
    new.sub_used := true;
  end if;
  if give and new.sub_used then update private.client_subs set visits_left = visits_left + 1 where id = new.sub_id; new.sub_used := false; end if;
  return new;
end $$;
create trigger appointments_sub_back before update of status on public.appointments for each row when (new.sub_id is not null and new.status is distinct from old.status) execute function private.sub_back();

select pg_temp.patch('private.hb_appointment(public.appointments,uuid)', '''gift_stake'', a.gift_stake,', '''gift_stake'', a.gift_stake, ''sub_name'', a.sub_name, ''sub_cents'', a.sub_cents, ''sub_used'', a.sub_used,');
-- A deposit that arrives after the hold ran out can't bring back a visit that already went back to the client.
select pg_temp.patch('public.server_deposit_paid(text,uuid,text,boolean)', 'and a.gift_cents = 0)', 'and a.gift_cents = 0 and a.sub_name is null)');
select pg_temp.patch('public.barber_detail(text)', '''no_show'', b.no_show,', '''no_show'', b.no_show, ''plans'', private.sub_offers(b.user_id), ''sub'', (select private.sub_row(x, auth.uid()) from private.client_subs x where x.barber_id = b.user_id and x.client_id = auth.uid() and x.status in (''active'', ''past_due'')),');
select pg_temp.patch('public.my_data()', '''saved_barbers'',', '''subscriptions'', public.my_subs(), ''saved_barbers'',');
select pg_temp.patch('public.delete_my_account()', 'perform private.snapshot_member_bookings(me);', 'if exists (select 1 from private.client_subs s where s.barber_id = me and s.status in (''active'', ''past_due'')) then
    raise exception ''Clients still subscribe to you. End their subscriptions first, then delete your account.'';
  end if;
  if exists (select 1 from private.client_subs s where s.client_id = me and s.status in (''active'', ''past_due'') and not s.ending) then
    raise exception ''You still have a subscription. Cancel it first in Profile, Payments, then delete your account.'';
  end if;
  perform private.snapshot_member_bookings(me);');
-- A service someone pays for every month can't just disappear.
create function private.sub_keeps_service() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from public.profiles p where p.id = old.user_id) and exists (select 1 from private.client_subs s where s.barber_id = old.user_id and s.status in ('active', 'past_due') and old.id = any (s.service_ids)) then
    raise exception 'Clients subscribe to this service. End their subscriptions first.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger barber_services_sub_delete before delete on public.barber_services for each row execute function private.sub_keeps_service();
create trigger barber_services_sub_off before update of active on public.barber_services for each row when (old.active and not new.active) execute function private.sub_keeps_service();

/* ───────── For our server only ───────── */
/** Opens one, or hands back the one they left open for the same plan as it is now. */
create function public.server_sub_start(p_secret text, p_user uuid, p_plan uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x private.client_plans; s private.client_subs; acct text;
begin
  perform private.check_secret(p_secret);
  if public.is_suspended(p_user) then raise exception 'This account is suspended'; end if;
  select * into x from private.client_plans where id = p_plan and active;
  if not found or not private.sub_open(x.user_id) or private.sub_blocked(p_user, x.user_id) then raise exception 'This barber isn''t offering that subscription right now'; end if;
  if x.user_id = p_user then raise exception 'You can''t subscribe to yourself'; end if;
  if not exists (select 1 from public.barber_services v where v.user_id = x.user_id and v.active and v.id = any (x.service_ids)) then raise exception 'This barber isn''t offering that subscription right now'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sub:' || x.user_id || p_user, 0));
  if exists (select 1 from private.client_subs o where o.barber_id = x.user_id and o.client_id = p_user and o.status in ('active', 'past_due')) then raise exception 'You already have a subscription with this barber'; end if;
  select pa.stripe_account_id into acct from private.payout_accounts pa where pa.user_id = x.user_id;
  select * into s from private.client_subs o where o.plan_id = x.id and o.client_id = p_user and o.status = 'pending' and o.account = acct and o.name = x.name and o.price_cents = x.price_cents and o.visits = x.visits and o.service_ids = x.service_ids and o.created_at > now() - interval '20 hours' order by o.created_at desc limit 1;
  if not found then
    if (select count(*) from private.client_subs o where o.client_id = p_user and o.created_at > now() - interval '1 day') >= 20 then raise exception 'That''s a lot of tries today. Try again tomorrow.'; end if;
    insert into private.client_subs (plan_id, barber_id, client_id, barber_name, client_name, name, price_cents, visits, service_ids, account)
    values (x.id, x.user_id, p_user, private.hb_name(x.user_id), private.hb_name(p_user), x.name, x.price_cents, x.visits, x.service_ids, acct) returning * into s;
  end if;
  return to_jsonb(s);
end $$;
create function public.server_sub(p_secret text, p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); return (select to_jsonb(s) || jsonb_build_object('can_keep', private.sub_can_keep(s)) from private.client_subs s where s.id = p_id); end $$;
/** Whether a barber can end it now and give the month back: not while a visit it pays for is still coming up. */
create function public.server_sub_endable(p_secret text, p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  if exists (select 1 from public.appointments a where a.sub_id = p_id and a.status in ('requested', 'held', 'confirmed') and a.ends_at > now()) then raise exception 'This subscription is paying for a visit that''s coming up. Cancel that visit first.'; end if;
end $$;
/**
 * Writes down what Stripe says. A month that's paid fills the visits once, however often Stripe tells us. Answers "return" when this payment
 * isn't the one we know: they already subscribed somewhere else, or either account is gone. `p_by` is who stopped it: client, barber or us.
 */
create function public.server_sub_set(p_secret text, p_id uuid, p_subscription text, p_customer text, p_status text, p_ending boolean, p_live boolean, p_invoice text default null, p_from timestamptz default null, p_until timestamptz default null, p_by text default null) returns text language plpgsql security definer set search_path to '' as $$
declare s private.client_subs; o private.client_subs; paid boolean;
begin
  perform private.check_secret(p_secret);
  select * into s from private.client_subs where id = p_id;
  if not found then return 'return'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sub:' || coalesce(s.barber_id::text, '') || coalesce(s.client_id::text, ''), 0));
  select * into s from private.client_subs where id = p_id for update; o := s;
  if s.subscription is not null and s.subscription <> p_subscription then return case when p_status = 'ended' then 'ok' else 'return' end; end if;
  if s.status = 'ended' then return case when p_status = 'ended' then 'ok' else 'return' end; end if;
  paid := p_invoice is not null and p_invoice is distinct from s.last_invoice and p_until is not null and (s.paid_until is null or p_until > s.paid_until);
  if s.status = 'pending' then
    -- Nothing starts before the first month is paid.
    if p_status in ('pending', 'ended') or not paid then return 'ok'; end if;
    if s.barber_id is null or s.client_id is null or exists (select 1 from private.client_subs x where x.barber_id = s.barber_id and x.client_id = s.client_id and x.status in ('active', 'past_due')) then return 'return'; end if;
  end if;
  update private.client_subs set subscription = p_subscription, customer = coalesce(p_customer, customer), live = p_live, status = p_status, ending = p_ending and p_status <> 'ended', stopped_by = case when p_ending then coalesce(p_by, stopped_by) end,
    started_at = coalesce(started_at, now()), ended_at = case when p_status = 'ended' then now() end,
    visits_left = case when paid then visits else visits_left end, paid_from = case when paid then p_from else paid_from end, paid_until = case when paid then p_until else paid_until end, last_invoice = case when paid then p_invoice else last_invoice end
  where id = s.id returning * into s;
  if o.status = 'pending' then perform private.sub_tell(s.barber_id, s.client_id, 'sub_started', s); end if;
  if s.status = 'past_due' and o.status = 'active' then perform private.sub_tell(s.client_id, s.barber_id, 'sub_failed', s); end if;
  if s.status = 'ended' then
    -- Someone who stopped it earlier already knows it ends.
    if not o.ending then perform private.sub_tell(s.barber_id, s.client_id, 'sub_ended', s); perform private.sub_tell(s.client_id, s.barber_id, 'sub_over', s); end if;
  elsif s.ending and not o.ending then
    if p_by is distinct from 'barber' then perform private.sub_tell(s.barber_id, s.client_id, 'sub_stopped', s); end if;
    if p_by is distinct from 'client' then perform private.sub_tell(s.client_id, s.barber_id, 'sub_not_renewing', s); end if;
  end if;
  return 'ok';
end $$;
/**
 * Once a day. `stop`: nobody keeps paying for a barber who can't be booked. `done`: a card that failed for three weeks, or an account that's gone.
 * `look`: a month that should have been paid by now, in case Stripe's message never arrived.
 */
create function public.server_subs_due(p_secret text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  delete from private.client_subs where status = 'pending' and created_at < now() - interval '7 days';
  return (select jsonb_build_object('done', coalesce(jsonb_agg(x.id) filter (where x.what = 'done'), '[]'), 'stop', coalesce(jsonb_agg(x.id) filter (where x.what = 'stop'), '[]'), 'look', coalesce(jsonb_agg(x.id) filter (where x.what = 'look'), '[]'))
    from (select s.id, case when s.barber_id is null or s.client_id is null or (s.status = 'past_due' and s.paid_until < now() - interval '21 days') then 'done'
        when not s.ending and (not exists (select 1 from public.barbers b where b.user_id = s.barber_id and b.status = 'live') or public.is_suspended(s.barber_id) or public.is_suspended(s.client_id) or private.sub_blocked(s.barber_id, s.client_id)) then 'stop'
        when s.paid_until < now() then 'look' end what
      from private.client_subs s where s.status in ('active', 'past_due')) x);
end $$;

-- Pages of ours can't be someone's address.
alter table public.profiles add constraint profiles_username_not_a_plan check (username is null or username not in ('subscribe', 'subscription', 'subscriptions')) not valid;

/* ───────── Who may call what ───────── */
revoke all on function private.sub_blocked(uuid, uuid), private.sub_open(uuid), private.sub_offers(uuid), private.sub_can_keep(private.client_subs), private.sub_row(private.client_subs, uuid), private.sub_tell(uuid, uuid, text, private.client_subs), private.sub_back(), private.sub_keeps_service() from public, anon, authenticated;
revoke all on function public.my_subs(), public.my_client_plans(), public.save_client_plan(jsonb), public.remove_client_plan(uuid) from public, anon, authenticated;
grant execute on function public.my_subs(), public.my_client_plans(), public.save_client_plan(jsonb), public.remove_client_plan(uuid) to authenticated;
revoke all on function public.server_sub_start(text, uuid, uuid), public.server_sub(text, uuid), public.server_sub_endable(text, uuid), public.server_sub_set(text, uuid, text, text, text, boolean, boolean, text, timestamptz, timestamptz, text), public.server_subs_due(text) from public, anon, authenticated;
grant execute on function public.server_sub_start(text, uuid, uuid), public.server_sub(text, uuid), public.server_sub_endable(text, uuid), public.server_sub_set(text, uuid, text, text, text, boolean, boolean, text, timestamptz, timestamptz, text), public.server_subs_due(text) to service_role;

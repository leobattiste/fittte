create function pg_temp.patch(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(a in d) = 0 then raise notice '% has changed', f; raise exception 'patch'; end if;
  execute replace(d, a, b);
end $$;

/* ───────── Example barbers show their hours. Their endless time off still keeps everyone from booking them. ───────── */
select pg_temp.patch('private.hb_card(public.barbers,double precision,double precision)', 'not (o.ends_at = ''infinity'' and private.hb_tester(b.user_id))', 'not (o.ends_at = ''infinity'' and b.demo)');

/* ───────── Tables. All private: people reach them only through the functions below. ───────── */
create table private.barber_offers (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.barbers (user_id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60), kind text not null check (kind in ('percent', 'amount')), value int not null,
  service_ids uuid[] not null default '{}', starts_on date not null, ends_on date, first_visit boolean not null default false, active boolean not null default true,
  sent_at timestamptz, sent_to int not null default 0, created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on), check (case kind when 'percent' then value between 5 and 90 else value between 100 and 50000 end));
create index barber_offers_user on private.barber_offers (user_id);

-- Bought for one barber. The money is the barber's from the start, so the card is only good with them. It never runs out of time.
create table private.gift_cards (
  id uuid primary key default gen_random_uuid(), code text not null unique, barber_id uuid references public.profiles (id) on delete set null, buyer_id uuid references public.profiles (id) on delete set null,
  holder_id uuid references public.profiles (id) on delete set null, barber_name text not null, buyer_name text not null, to_name text not null default '' check (char_length(to_name) <= 60),
  to_email text not null default '' check (char_length(to_email) <= 200), message text not null default '' check (char_length(message) <= 300), lang text not null default 'en',
  amount_cents int not null check (amount_cents between 1000 and 50000), balance_cents int not null default 0 check (balance_cents >= 0 and balance_cents <= amount_cents), refunded_cents int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'active', 'refund_due', 'refunded')), payment_intent text unique, payment_live boolean, paid_at timestamptz, emailed_at timestamptz, refunded_at timestamptz, created_at timestamptz not null default now());
create index gift_cards_barber on private.gift_cards (barber_id); create index gift_cards_buyer on private.gift_cards (buyer_id); create index gift_cards_holder on private.gift_cards (holder_id);
create table private.gift_uses (
  id uuid primary key default gen_random_uuid(), gift_id uuid not null references private.gift_cards (id) on delete cascade, appointment_id uuid unique references public.appointments (id) on delete set null,
  cents int not null check (cents > 0), back_cents int not null default 0 check (back_cents between 0 and cents), created_at timestamptz not null default now());
create index gift_uses_gift on private.gift_uses (gift_id);

-- Who someone is at Stripe, so their saved cards can be listed and removed. Kept without a link to the person, so the cards can still be deleted after the account is.
create table private.card_customers (user_id uuid not null, live boolean not null, customer text not null unique, created_at timestamptz not null default now(), primary key (user_id, live));
create table private.site_domains (domain text primary key check (domain = lower(domain) and char_length(domain) between 4 and 200), user_id uuid not null unique, live boolean not null default false, checked_at timestamptz, created_at timestamptz not null default now());
alter table private.barber_offers enable row level security; alter table private.gift_cards enable row level security; alter table private.gift_uses enable row level security;
alter table private.card_customers enable row level security; alter table private.site_domains enable row level security;
revoke all on private.barber_offers, private.gift_cards, private.gift_uses, private.card_customers, private.site_domains from public, anon, authenticated;

alter table public.barbers add column gifts boolean not null default false;
-- price_cents is what the visit costs after the offer. gift_stake is the part of the gift card that stands in for the deposit.
alter table public.appointments add column offer text, add column off_cents int not null default 0 check (off_cents >= 0), add column gift_id uuid references private.gift_cards (id) on delete set null,
  add column gift_cents int not null default 0 check (gift_cents >= 0), add column gift_stake int not null default 0 check (gift_stake >= 0 and gift_stake <= gift_cents);
create index appointments_gift on public.appointments (gift_id) where gift_id is not null;

/* ───────── Offers ───────── */
create function private.hb_seen(p_barber uuid, p_client uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.appointments a where a.barber_id = p_barber and a.client_id = p_client and (a.status in ('requested', 'confirmed', 'completed', 'no_show') or (a.status = 'held' and a.hold_until > now()))) $$;
/** The best offer for these services on this day: the one that takes the most off. Offers don't add up. */
create function private.hb_deal(p_barber uuid, p_client uuid, p_services uuid[], p_day date) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('name', o.name, 'off', x.off) from private.barber_offers o,
    lateral (select coalesce(sum(s.price_cents), 0)::int base from public.barber_services s where s.user_id = p_barber and s.active and s.id = any (p_services) and (cardinality(o.service_ids) = 0 or s.id = any (o.service_ids))) y,
    lateral (select least(y.base, case when o.kind = 'percent' then round(y.base * o.value / 100.0)::int else o.value end) off) x
  where o.user_id = p_barber and o.active and x.off > 0 and p_day >= o.starts_on and (o.ends_on is null or p_day <= o.ends_on) and not (o.first_visit and private.hb_seen(p_barber, p_client))
  order by x.off desc, o.created_at limit 1 $$;
create function private.hb_reach(p_barber uuid) returns setof uuid language sql stable security definer set search_path to '' as $$
  select distinct a.client_id from public.appointments a join public.profiles p on p.id = a.client_id
  where a.barber_id = p_barber and a.status in ('confirmed', 'completed') and coalesce((p.notification_prefs ->> 'offers')::boolean, false) and not public.is_suspended(p.id) and not public.blocked_between(p_barber, p.id) $$;
create function public.my_offers() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('reach', (select count(*) from private.hb_reach(auth.uid())), 'next_send', (select max(o.sent_at) + interval '7 days' from private.barber_offers o where o.user_id = auth.uid() and o.sent_at > now() - interval '7 days'),
    'list', coalesce((select jsonb_agg(to_jsonb(o) - 'user_id' order by o.created_at desc) from private.barber_offers o where o.user_id = auth.uid()), '[]')) where auth.uid() is not null $$;
create function public.save_offer(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); o private.barber_offers; today date;
begin
  select (now() at time zone b.timezone)::date into today from public.barbers b where b.user_id = me and b.status in ('live', 'paused');
  if not found then raise exception 'Your barber page isn''t live yet'; end if;
  if p ? 'id' then
    select * into o from private.barber_offers where id = (p ->> 'id')::uuid and user_id = me for update;
    if not found then raise exception 'That offer is gone'; end if;
  else
    if (select count(*) from private.barber_offers where user_id = me) >= 20 then raise exception 'You have 20 offers. Remove one first.'; end if;
    o.id := gen_random_uuid(); o.user_id := me; o.active := true; o.service_ids := '{}'; o.first_visit := false; o.starts_on := today; o.created_at := now(); o.sent_to := 0;
  end if;
  o.name := trim(coalesce(p ->> 'name', o.name)); o.kind := coalesce(p ->> 'kind', o.kind); o.value := coalesce((p ->> 'value')::int, o.value); o.active := coalesce((p ->> 'active')::boolean, o.active);
  o.first_visit := coalesce((p ->> 'first_visit')::boolean, o.first_visit); o.starts_on := coalesce((p ->> 'starts_on')::date, o.starts_on);
  if p ? 'ends_on' then o.ends_on := (p ->> 'ends_on')::date; end if;
  if p ? 'service_ids' then o.service_ids := array(select s.id from public.barber_services s where s.user_id = me and s.id::text in (select jsonb_array_elements_text(p -> 'service_ids'))); end if;
  if char_length(coalesce(o.name, '')) not between 2 and 60 then raise exception 'Give the offer a name'; end if;
  if o.kind = 'percent' and coalesce(o.value, 0) not between 5 and 90 then raise exception 'Pick between 5 and 90 percent'; end if;
  if o.kind = 'amount' and coalesce(o.value, 0) not between 100 and 50000 then raise exception 'Pick between $1 and $500'; end if;
  if o.ends_on < o.starts_on then raise exception 'The last day can''t be before the first'; end if;
  insert into private.barber_offers select o.* on conflict (id) do update set name = excluded.name, kind = excluded.kind, value = excluded.value, active = excluded.active, first_visit = excluded.first_visit, starts_on = excluded.starts_on, ends_on = excluded.ends_on, service_ids = excluded.service_ids;
  return public.my_offers();
end $$;
create function public.remove_offer(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin delete from private.barber_offers where id = p_id and user_id = private.hb_me(); return public.my_offers(); end $$;
/** Tells past clients who asked for offers. Once per offer, one a week. */
create function public.send_offer(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); o private.barber_offers; n int; today date;
begin
  select (now() at time zone b.timezone)::date into today from public.barbers b where b.user_id = me and b.status = 'live' and b.taking and not b.demo for update;
  if not found then raise exception 'Your page has to be live and taking bookings first'; end if;
  select * into o from private.barber_offers where id = p_id and user_id = me for update;
  if not found then raise exception 'That offer is gone'; end if;
  if not o.active or o.ends_on < today then raise exception 'Turn this offer on first'; end if;
  if o.first_visit then raise exception 'This offer is for new clients, so there''s nobody to send it to'; end if;
  if o.sent_at is not null then raise exception 'You already sent this offer'; end if;
  if exists (select 1 from private.barber_offers x where x.user_id = me and x.sent_at > now() - interval '7 days') then raise exception 'You can send one offer a week'; end if;
  insert into public.notifications (user_id, kind, actor_id, body) select r, 'booking', me, 'offer|' || replace(o.name, '|', ' ') || '|' || me || '||' from private.hb_reach(me) r;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'None of your clients asked for offers yet'; end if;
  update private.barber_offers set sent_at = now(), sent_to = n where id = o.id;
  return public.my_offers();
end $$;
-- Only people who asked for offers get them, and never by email. Gift card news follows booking updates.
create or replace function private.wants(p_user uuid, p_kind text, p_body text, p_by text) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((p.notification_prefs ->> p_by)::boolean, true) and case when p_kind = 'booking' and split_part(p_body, '|', 1) = 'offer' then p_by <> 'email' and coalesce((p.notification_prefs ->> 'offers')::boolean, false)
    else coalesce((p.notification_prefs ->> case p_kind when 'message' then 'messages' when 'request' then 'requests' when 'review' then 'reviews'
      when 'booking' then case when split_part(p_body, '|', 1) = 'reminder' then 'reminders' when split_part(p_body, '|', 1) like 'plan_%' then '' else 'bookings' end else '' end)::boolean, true) end
  from public.profiles p where p.id = p_user $$;

/* ───────── Gift cards ───────── */
create function private.gift_open(p_barber uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.barbers b where b.user_id = p_barber and b.status = 'live' and b.gifts and not b.demo) and public.partner_can_be_paid(p_barber) $$;
create function private.gift_code() returns text language sql volatile set search_path to '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 31, 1), '') from (select extensions.gen_random_bytes(12) b) r, generate_series(0, 11) i $$;
create function private.gift_clean(p text) returns text language sql immutable set search_path to '' as $$ select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')) $$;
create function private.gift_tell(p_to uuid, p_actor uuid, p_what text, g private.gift_cards, p_cents int) returns void language sql security definer set search_path to '' as $$
  insert into public.notifications (user_id, kind, actor_id, amount_cents, body) select p_to, 'booking', p_actor, p_cents, p_what || '|' || replace(g.barber_name, '|', ' ') || '|' || g.id || '||' where p_to is not null $$;
/** The code is only for who bought it and who has it. The barber sees its last four, and who it's for. */
create function private.gift_row(g private.gift_cards, p_me uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', g.id, 'side', case when g.barber_id = p_me then 'barber' when g.holder_id = p_me then 'holder' else 'buyer' end, 'code', case when p_me in (g.buyer_id, g.holder_id) then g.code end, 'last4', right(g.code, 4), 'barber_id', g.barber_id, 'barber_name', g.barber_name,
    'barber_username', (select p.username from public.profiles p where p.id = g.barber_id), 'barber_avatar', (select p.avatar_url from public.profiles p where p.id = g.barber_id), 'buyer_name', g.buyer_name, 'to_name', g.to_name, 'to_email', case when p_me = g.buyer_id then g.to_email else '' end, 'message', g.message,
    'amount_cents', g.amount_cents, 'balance_cents', g.balance_cents, 'refunded_cents', g.refunded_cents, 'status', g.status, 'taken', g.holder_id is not null, 'mine', g.holder_id is not distinct from p_me and p_me is not null, 'paid_at', g.paid_at,
    'uses', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'cents', u.cents - u.back_cents, 'visit', u.appointment_id is not null, 'at', u.created_at, 'can_undo', g.barber_id = p_me and u.appointment_id is null and u.back_cents = 0 and u.created_at > now() - interval '1 day') order by u.created_at desc) from private.gift_uses u where u.gift_id = g.id and u.cents > u.back_cents), '[]')) $$;
create function public.my_gifts() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(private.gift_row(g, auth.uid()) order by g.paid_at desc), '[]') from private.gift_cards g where auth.uid() in (g.buyer_id, g.holder_id) and g.barber_id is distinct from auth.uid() and g.status <> 'pending' $$;
create function public.sold_gifts() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('on', b.gifts, 'payouts', public.partner_can_be_paid(b.user_id), 'list', coalesce((select jsonb_agg(private.gift_row(g, b.user_id) order by g.paid_at desc) from (select * from private.gift_cards x where x.barber_id = b.user_id and x.status <> 'pending' order by x.paid_at desc limit 300) g), '[]')) from public.barbers b where b.user_id = auth.uid() $$;
create function public.sell_gifts(p_on boolean) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin
  if p_on and not public.partner_can_be_paid(me) then raise exception 'Set up payouts first, so the money reaches your bank'; end if;
  update public.barbers set gifts = p_on, updated_at = now() where user_id = me and status in ('live', 'paused');
  if not found then raise exception 'Your barber page isn''t live yet'; end if;
end $$;
/** What someone with the code sees, signed in or not. */
create function public.see_gift(p_code text) returns jsonb language sql stable security definer set search_path to '' as $$
  select private.gift_row(g, auth.uid()) - 'uses' - 'to_email' || jsonb_build_object('uses', '[]'::jsonb) from private.gift_cards g where g.code = private.gift_clean(p_code) and g.status <> 'pending' $$;
create function public.claim_gift(p_code text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); g private.gift_cards;
begin
  select * into g from private.gift_cards where code = private.gift_clean(p_code) and status <> 'pending' for update;
  if not found then raise exception 'We couldn''t find that gift card. Check the code.'; end if;
  if g.barber_id = me then raise exception 'This gift card is for your own shop. Use it from Gift cards in your Dashboard.'; end if;
  if g.holder_id is not null and g.holder_id <> me then raise exception 'Someone already added this gift card to their account'; end if;
  update private.gift_cards set holder_id = me where id = g.id returning * into g;
  return private.gift_row(g, me);
end $$;
/** In person: the barber types the code and how much to take off. */
create function public.redeem_gift(p_code text, p_cents int) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); g private.gift_cards;
begin
  select * into g from private.gift_cards where code = private.gift_clean(p_code) and barber_id = me and status <> 'pending' for update;
  if not found then raise exception 'We couldn''t find that gift card. Check the code.'; end if;
  if g.status <> 'active' or g.balance_cents = 0 then raise exception 'There''s nothing left on this gift card'; end if;
  if coalesce(p_cents, 0) < 1 or p_cents > g.balance_cents then raise exception 'That''s more than what''s left on the card'; end if;
  update private.gift_cards set balance_cents = balance_cents - p_cents where id = g.id returning * into g;
  insert into private.gift_uses (gift_id, cents) values (g.id, p_cents);
  perform private.gift_tell(coalesce(g.holder_id, g.buyer_id), me, 'gift_used', g, p_cents);
  return private.gift_row(g, me);
end $$;
create function public.undo_gift_use(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); g private.gift_cards; u private.gift_uses;
begin
  select x.* into g from private.gift_cards x join private.gift_uses y on y.gift_id = x.id where y.id = p_id and x.barber_id = me for update of x;
  select * into u from private.gift_uses where id = p_id and gift_id = g.id and appointment_id is null and back_cents = 0 and created_at > now() - interval '1 day' for update;
  if u.id is null or g.status <> 'active' then raise exception 'This can''t be put back anymore'; end if;
  update private.gift_uses set back_cents = cents where id = u.id;
  update private.gift_cards set balance_cents = balance_cents + u.cents where id = g.id returning * into g;
  return private.gift_row(g, me);
end $$;

/** When a visit doesn't happen, the card gets its money back, except the part that stood in for a deposit the barber keeps. */
create function private.gift_back() returns trigger language plpgsql security definer set search_path to '' as $$
declare u private.gift_uses; g private.gift_cards; keep int;
begin
  select * into g from private.gift_cards where id = new.gift_id for update;
  select * into u from private.gift_uses where appointment_id = new.id for update;
  if g.id is null or u.id is null then return null; end if;
  if new.status in ('cancelled', 'declined') then
    keep := case when old.status in ('confirmed', 'completed', 'no_show') and new.cancelled_by = new.client_id and new.starts_at - make_interval(hours => new.cancel_hours) < now() then new.gift_stake else 0 end;
  elsif new.status = 'no_show' then keep := case when new.no_show = 'refund' then 0 else new.gift_stake end;
  elsif new.status = 'completed' and old.status = 'no_show' then keep := least(u.cents, u.cents - u.back_cents + case when g.status = 'active' then g.balance_cents else 0 end);
  else return null; end if;
  update private.gift_cards set balance_cents = least(amount_cents, balance_cents + (u.cents - u.back_cents) - keep), status = case when status = 'refunded' and (u.cents - u.back_cents) > keep then 'active' else status end where id = g.id;
  update private.gift_uses set back_cents = u.cents - keep where id = u.id;
  return null;
end $$;
create trigger appointments_gift_back after update of status on public.appointments for each row when (new.gift_cents > 0 and new.status is distinct from old.status) execute function private.gift_back();

/* ───────── Booking, with an offer and a gift card ───────── */
/** `price` is what the person was shown. If an offer started or ended meanwhile, they see the new price before anything is booked. */
create function public.book_visit(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); p_barber uuid := (p ->> 'barber')::uuid; p_services uuid[] := array(select x::uuid from jsonb_array_elements_text(p -> 'services') x); p_starts timestamptz := (p ->> 'starts')::timestamptz; p_address text := p ->> 'address'; p_city text := p ->> 'city'; p_lat double precision := (p ->> 'lat')::double precision; p_lng double precision := (p ->> 'lng')::double precision;
  b public.barbers; k jsonb; a public.appointments; mins int; dep int; st text; far numeric; spot text; near text; deal jsonb; off int; price int; g private.gift_cards; used int := 0; stake int := 0;
begin
  if p_barber is null or p_starts is null then raise exception 'Pick a time'; end if;
  if me = p_barber then raise exception 'You can''t book yourself'; end if;
  select * into b from public.barbers where user_id = p_barber and status = 'live' and taking;
  if not found or public.is_suspended(p_barber) or public.blocked_between(me, p_barber) then raise exception 'This barber isn''t taking bookings right now'; end if;
  if b.demo then
    if not private.hb_tester(p_barber) then raise exception 'This is a demo profile, so it can''t be booked'; end if;
    b.instant := true; b.shop_name := private.hb_real(b.shop_name, true); b.address := private.hb_real(b.address, true); b.directions := '';
  end if;
  if b.place = 'mobile' then
    if coalesce(trim(p_address), '') !~ '\d' or p_lat is null or p_lng is null then raise exception 'Add the address where you want your cut'; end if;
    -- From the rounded spot everyone sees, so trying addresses can't reveal where they live.
    far := private.hb_miles(round(b.lat::numeric, 2)::double precision, round(b.lng::numeric, 2)::double precision, p_lat, p_lng);
    if far > b.travel_miles then raise exception 'That address is outside the area this barber travels to'; end if;
    spot := left(trim(p_address), 200); near := coalesce(nullif(left(trim(p_city), 60), ''), b.city);
  else
    spot := concat_ws(', ', nullif(b.shop_name, ''), nullif(b.address, ''), nullif(b.city, ''), nullif(b.state, ''));
    near := case when b.place = 'shop' then spot else concat_ws(', ', nullif(b.shop_name, ''), nullif(b.city, ''), nullif(b.state, '')) end;
  end if;
  k := private.hb_pick(p_barber, p_services); mins := (k ->> 'minutes')::int;
  perform private.hb_lock(p_barber);
  if (select count(*) from public.appointments where client_id = me and barber_id = p_barber and starts_at > now() and status in ('requested', 'held', 'confirmed')) >= 3 then
    raise exception 'You already have 3 appointments coming up with this barber'; end if;
  if not exists (select 1 from private.hb_slots(p_barber, mins, (p_starts at time zone b.timezone)::date, 1) s where s = p_starts) then raise exception 'That time was just taken. Pick another one.'; end if;
  deal := private.hb_deal(p_barber, me, p_services, (p_starts at time zone b.timezone)::date); off := coalesce((deal ->> 'off')::int, 0); price := (k ->> 'price')::int - off;
  if p ? 'price' and (p ->> 'price')::int <> price then raise exception 'The price just changed. Check it, then book again.'; end if;
  dep := least(price, case when public.partner_can_be_paid(p_barber) or b.demo then (k ->> 'deposit')::int else 0 end);
  if nullif(p ->> 'gift', '') is not null then
    select * into g from private.gift_cards where id = (p ->> 'gift')::uuid and holder_id = me and barber_id = p_barber for update;
    if not found then raise exception 'That gift card isn''t for this barber'; end if;
    if g.status <> 'active' or g.balance_cents = 0 then raise exception 'There''s nothing left on this gift card'; end if;
    used := least(g.balance_cents, price); stake := least(used, dep); dep := dep - stake;
  end if;
  if dep < 50 then dep := 0; end if; -- a card can't be charged less than 50 cents
  st := case when not b.instant then 'requested' when dep > 0 then 'held' else 'confirmed' end;
  insert into public.appointments (barber_id, client_id, barber_name, client_name, starts_at, ends_at, timezone, status, services, price_cents, deposit_cents, deposit, hold_until, place, shop, area, miles, directions, note, photo_url, cancel_hours, move_hours, late_min, no_show, offer, off_cents, gift_id, gift_cents, gift_stake)
  values (p_barber, me, private.hb_name(p_barber), private.hb_name(me), p_starts, p_starts + make_interval(mins => mins), b.timezone, st, k -> 'list', price, dep,
    case when dep > 0 then 'due' else 'none' end, case when st = 'held' then now() + interval '15 minutes' end, b.place, spot, near, far, case when b.place = 'mobile' then '' else b.directions end,
    left(trim(coalesce(p ->> 'note', '')), 500), private.hb_photo(me, p ->> 'photo'), b.cancel_hours, b.move_hours, b.late_min, b.no_show, deal ->> 'name', off, case when used > 0 then g.id end, used, stake)
  returning * into a;
  if used > 0 then
    insert into private.gift_uses (gift_id, appointment_id, cents) values (g.id, a.id, used);
    update private.gift_cards set balance_cents = balance_cents - used where id = g.id;
  end if;
  if st = 'requested' then perform private.hb_tell(p_barber, me, 'requested', a); elsif st = 'confirmed' then perform private.hb_tell(p_barber, me, 'booked', a); end if;
  return private.hb_appointment(a, me);
end $$;
-- Phones with an older app still call this one.
create or replace function public.book_barber(p_barber uuid, p_services uuid[], p_starts timestamptz, p_note text default ''::text, p_photo text default null::text, p_address text default null::text, p_city text default null::text, p_lat double precision default null::double precision, p_lng double precision default null::double precision)
 returns jsonb language sql security definer set search_path to '' as $$
  select public.book_visit(jsonb_build_object('barber', p_barber, 'services', to_jsonb(p_services), 'starts', p_starts, 'note', p_note, 'photo', p_photo, 'address', p_address, 'city', p_city, 'lat', p_lat, 'lng', p_lng)) $$;
select pg_temp.patch('private.hb_appointment(public.appointments,uuid)', '''deposit_cents'', a.deposit_cents,', '''deposit_cents'', a.deposit_cents, ''offer'', a.offer, ''off_cents'', a.off_cents, ''gift_cents'', a.gift_cents, ''gift_left'', coalesce((select u.cents - u.back_cents from private.gift_uses u where u.appointment_id = a.id), 0), ''gift_stake'', a.gift_stake,');
-- A deposit that arrives after the hold ran out can't bring back a visit whose gift card money already went back.
select pg_temp.patch('public.server_deposit_paid(text,uuid,text,boolean)', '(a.status = ''cancelled'' and a.cancelled_by is null)', '(a.status = ''cancelled'' and a.cancelled_by is null and a.gift_cents = 0)');
select pg_temp.patch('public.barber_detail(text)', '''no_show'', b.no_show,', '''no_show'', b.no_show, ''gifts'', private.gift_open(b.user_id), ''first_visit'', auth.uid() is null or not private.hb_seen(b.user_id, auth.uid()),
    ''deals'', coalesce((select jsonb_agg(jsonb_build_object(''id'', o.id, ''name'', o.name, ''kind'', o.kind, ''value'', o.value, ''service_ids'', o.service_ids, ''starts_on'', o.starts_on, ''ends_on'', o.ends_on, ''first_visit'', o.first_visit) order by o.created_at) from private.barber_offers o where o.user_id = b.user_id and o.active and (o.ends_on is null or o.ends_on >= (now() at time zone b.timezone)::date)), ''[]''),');
select pg_temp.patch('public.my_data()', '''saved_barbers'',', '''gift_cards'', public.my_gifts(), ''saved_barbers'',');
select pg_temp.patch('public.delete_my_account()', 'perform private.snapshot_member_bookings(me);', 'if exists (select 1 from private.gift_cards g where g.barber_id = me and g.status in (''active'', ''refund_due'') and g.balance_cents > 0) then
    raise exception ''Clients still have gift cards for you. Refund them first in Gift cards, then delete your account.'';
  end if;
  perform private.snapshot_member_bookings(me);');

/* ───────── For our server only: paying for a gift card, sending it, giving it back ───────── */
create function private.gift_full(g private.gift_cards) returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(g) || jsonb_build_object('account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = g.barber_id)) $$;
create function public.server_gift_start(p_secret text, p_user uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare g private.gift_cards; barber uuid := (p ->> 'barber')::uuid; cents int := (p ->> 'cents')::int; mail text := lower(trim(coalesce(p ->> 'email', '')));
begin
  perform private.check_secret(p_secret);
  if public.is_suspended(p_user) then raise exception 'This account is suspended'; end if;
  if barber = p_user then raise exception 'You can''t buy a gift card for yourself to your own shop'; end if;
  if not private.gift_open(barber) or public.blocked_between(p_user, barber) then raise exception 'This barber isn''t selling gift cards right now'; end if;
  if cents is null or cents not between 1000 and 50000 or cents % 100 <> 0 then raise exception 'Pick a whole amount from $10 to $500'; end if;
  if mail <> '' and mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Check the email address'; end if;
  if (select count(*) from private.gift_cards where buyer_id = p_user and created_at > now() - interval '1 day') >= 20 then raise exception 'That''s a lot of gift cards today. Try again tomorrow.'; end if;
  insert into private.gift_cards (code, barber_id, buyer_id, barber_name, buyer_name, to_name, to_email, message, lang, amount_cents)
  values (private.gift_code(), barber, p_user, private.hb_name(barber), private.hb_name(p_user), left(trim(coalesce(p ->> 'name', '')), 60), left(mail, 200), left(trim(coalesce(p ->> 'message', '')), 300), (select x.lang from public.profiles x where x.id = p_user), cents) returning * into g;
  return private.gift_full(g);
end $$;
create function public.server_gift(p_secret text, p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); return (select private.gift_full(g) from private.gift_cards g where g.id = p_id); end $$;
create function public.server_gift_paid(p_secret text, p_id uuid, p_intent text, p_live boolean) returns text language plpgsql security definer set search_path to '' as $$
declare g private.gift_cards;
begin
  perform private.check_secret(p_secret);
  select * into g from private.gift_cards where id = p_id for update;
  if not found or g.barber_id is null then return 'return'; end if;
  if g.payment_intent = p_intent then return 'again'; end if;
  if g.status <> 'pending' then return 'return'; end if;
  update private.gift_cards set status = 'active', balance_cents = amount_cents, payment_intent = p_intent, payment_live = p_live, paid_at = now() where id = g.id returning * into g;
  perform private.gift_tell(g.barber_id, g.buyer_id, 'gift_sold', g, g.amount_cents);
  return 'active';
end $$;
/** Hands out the email to send, once. */
create function public.server_gift_email(p_secret text, p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare g private.gift_cards;
begin
  perform private.check_secret(p_secret);
  update private.gift_cards set emailed_at = now() where id = p_id and status = 'active' and to_email <> '' and emailed_at is null returning * into g;
  return case when found then to_jsonb(g) end;
end $$;
/** The barber gives back what's left. From here the card can't be used, and the refund is retried daily until Stripe has it. */
create function public.server_gift_return(p_secret text, p_id uuid, p_user uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare g private.gift_cards;
begin
  perform private.check_secret(p_secret);
  select * into g from private.gift_cards where id = p_id and barber_id = p_user for update;
  if not found then raise exception 'We couldn''t find that gift card. Check the code.'; end if;
  if g.status = 'active' then
    if g.balance_cents = 0 then raise exception 'There''s nothing left on this gift card'; end if;
    if exists (select 1 from public.appointments a where a.gift_id = g.id and a.status in ('requested', 'held', 'confirmed') and a.ends_at > now()) then raise exception 'This card is paying for a visit that''s coming up. Cancel that visit first.'; end if;
    update private.gift_cards set status = 'refund_due' where id = g.id returning * into g;
  end if;
  return private.gift_full(g);
end $$;
create function public.server_gift_refunded(p_secret text, p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare g private.gift_cards; back int;
begin
  perform private.check_secret(p_secret);
  select balance_cents into back from private.gift_cards where id = p_id and status in ('active', 'refund_due') for update;
  if not found then return; end if;
  update private.gift_cards set status = 'refunded', refunded_cents = refunded_cents + back, balance_cents = 0, refunded_at = now() where id = p_id returning * into g;
  perform private.gift_tell(g.buyer_id, null, 'gift_refunded', g, back);
end $$;
create function public.server_gifts_due(p_secret text) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  delete from private.gift_cards where status = 'pending' and created_at < now() - interval '3 days';
  return jsonb_build_object('refund', coalesce((select jsonb_agg(id) from private.gift_cards where status = 'refund_due'), '[]'), 'email', coalesce((select jsonb_agg(id) from private.gift_cards where status = 'active' and to_email <> '' and emailed_at is null), '[]'));
end $$;

/* ───────── For our server only: saved cards and barbers' own addresses ───────── */
create function public.server_card_customer(p_secret text, p_user uuid, p_live boolean, p_customer text default null) returns text language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  if p_customer is not null and exists (select 1 from public.profiles where id = p_user) then insert into private.card_customers (user_id, live, customer) values (p_user, p_live, p_customer) on conflict (user_id, live) do nothing; end if;
  return (select customer from private.card_customers where user_id = p_user and live = p_live);
end $$;
/** What an account that's gone leaves behind: saved cards at Stripe and an address at Vercel. */
create function public.server_leftovers(p_secret text, p_live boolean, p_customer text default null, p_domain text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  delete from private.card_customers c where c.customer = p_customer and not exists (select 1 from public.profiles p where p.id = c.user_id);
  delete from private.site_domains d where d.domain = p_domain and not exists (select 1 from public.barbers b where b.user_id = d.user_id);
  return jsonb_build_object('customers', coalesce((select jsonb_agg(c.customer) from private.card_customers c where c.live = p_live and not exists (select 1 from public.profiles p where p.id = c.user_id)), '[]'),
    'domains', coalesce((select jsonb_agg(d.domain) from private.site_domains d where not exists (select 1 from public.barbers b where b.user_id = d.user_id)), '[]'));
end $$;
create function public.server_domain(p_secret text, p_user uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('username', p.username, 'domain', d.domain, 'live', coalesce(d.live, false)) from public.barbers b join public.profiles p on p.id = b.user_id left join private.site_domains d on d.user_id = b.user_id where b.user_id = p_user and b.status <> 'removed' and not public.is_suspended(p_user));
end $$;
/** One address each. Null takes it away. */
create function public.server_domain_set(p_secret text, p_user uuid, p_domain text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_secret(p_secret);
  if p_domain is null then delete from private.site_domains where user_id = p_user; return; end if;
  -- Someone who only typed an address, without connecting it, can't keep it from its owner.
  delete from private.site_domains where domain = p_domain and user_id <> p_user and not live;
  if exists (select 1 from private.site_domains where domain = p_domain and user_id <> p_user) then raise exception 'Another barber already uses that address'; end if;
  insert into private.site_domains (domain, user_id) values (p_domain, p_user) on conflict (user_id) do update set domain = excluded.domain, live = false, checked_at = null, created_at = now();
end $$;
create function public.server_domain_state(p_secret text, p_domain text, p_live boolean) returns void language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); update private.site_domains set live = p_live, checked_at = now() where domain = p_domain; end $$;
/** Whose website answers at an address. */
create function public.site_at(p_domain text) returns text language sql stable security definer set search_path to '' as $$
  select p.username from private.site_domains d join public.barbers b on b.user_id = d.user_id join public.profiles p on p.id = d.user_id where d.domain = lower(p_domain) and b.status = 'live' and not public.is_suspended(b.user_id) $$;
select pg_temp.patch('private.hb_site(uuid)', '''show_phone'', coalesce(s.show_phone, false)', '''show_phone'', coalesce(s.show_phone, false), ''domain'', (select d.domain from private.site_domains d where d.user_id = p_user and d.live)');

-- Pages of ours can't be someone's address.
alter table public.profiles add constraint profiles_username_not_a_page check (username is null or username not in ('gift', 'gifts', 'offers'));

/* ───────── Who may call what ───────── */
revoke all on function private.hb_seen(uuid, uuid), private.hb_deal(uuid, uuid, uuid[], date), private.hb_reach(uuid), private.gift_open(uuid), private.gift_code(), private.gift_clean(text), private.gift_tell(uuid, uuid, text, private.gift_cards, int), private.gift_row(private.gift_cards, uuid), private.gift_full(private.gift_cards), private.gift_back() from public, anon, authenticated;
revoke all on function public.my_offers(), public.save_offer(jsonb), public.remove_offer(uuid), public.send_offer(uuid), public.my_gifts(), public.sold_gifts(), public.sell_gifts(boolean), public.see_gift(text), public.claim_gift(text), public.redeem_gift(text, int), public.undo_gift_use(uuid), public.book_visit(jsonb), public.site_at(text) from public, anon, authenticated;
grant execute on function public.my_offers(), public.save_offer(jsonb), public.remove_offer(uuid), public.send_offer(uuid), public.my_gifts(), public.sold_gifts(), public.sell_gifts(boolean), public.see_gift(text), public.claim_gift(text), public.redeem_gift(text, int), public.undo_gift_use(uuid), public.book_visit(jsonb), public.site_at(text) to authenticated;
grant execute on function public.see_gift(text), public.site_at(text) to anon;
revoke all on function public.server_gift_start(text, uuid, jsonb), public.server_gift(text, uuid), public.server_gift_paid(text, uuid, text, boolean), public.server_gift_email(text, uuid), public.server_gift_return(text, uuid, uuid), public.server_gift_refunded(text, uuid), public.server_gifts_due(text), public.server_card_customer(text, uuid, boolean, text), public.server_leftovers(text, boolean, text, text), public.server_domain(text, uuid), public.server_domain_set(text, uuid, text), public.server_domain_state(text, text, boolean) from public, anon, authenticated;
grant execute on function public.server_gift_start(text, uuid, jsonb), public.server_gift(text, uuid), public.server_gift_paid(text, uuid, text, boolean), public.server_gift_email(text, uuid), public.server_gift_return(text, uuid, uuid), public.server_gift_refunded(text, uuid), public.server_gifts_due(text), public.server_card_customer(text, uuid, boolean, text), public.server_leftovers(text, boolean, text, text), public.server_domain(text, uuid), public.server_domain_set(text, uuid, text), public.server_domain_state(text, text, boolean) to service_role;

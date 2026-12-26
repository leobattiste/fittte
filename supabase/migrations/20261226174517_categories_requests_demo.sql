-- 1. Eight kinds of service, each with its own list in the app; a barber's own names still fit under them.
-- 2. Everyone can be written to. A setting sends messages from new people to Requests instead of the inbox.
-- 3. Demo barbers say "(Demo)" and take no bookings for the public. An admin sees them as finished pages and can book them, to try the platform.

-- Changes one fragment of a function that exists, and stops if the fragment isn't there.
create function pg_temp.patch(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(a in d) = 0 then raise exception 'Nothing to change in %: %', f, a; end if;
  execute replace(d, a, b);
end $$;

-- 1. Services
alter table public.barber_services drop constraint barber_services_category_check;
-- Apps from before this still send the old names.
create function private.hb_category(c text) returns text language sql immutable set search_path to '' as
$$ select case c when 'designs' then 'lineups' when 'kids' then 'haircuts' when 'locs' then 'braids' else coalesce(c, 'haircuts') end $$;
update public.barber_services set category = private.hb_category(category) where category in ('designs', 'kids', 'locs');
alter table public.barber_services add constraint barber_services_category_check check (category in ('haircuts', 'beard', 'lineups', 'color', 'braids', 'treatments', 'packages', 'other'));
select pg_temp.patch('public.save_barber_service(jsonb)', 'coalesce(p ->> ''category'', ''haircuts'')', 'private.hb_category(p ->> ''category'')');
select pg_temp.patch('public.save_barber_service(jsonb)', 'category = coalesce(p ->> ''category'', category)', 'category = private.hb_category(coalesce(p ->> ''category'', category))');

-- 3. Demo barbers
alter table public.barbers add column demo boolean not null default false;
update public.barbers b set demo = true from public.profiles p, auth.users u where p.id = b.user_id and u.id = b.user_id and p.username like 'demo\_barber\_%' and u.email like '%.invalid';
-- True when an admin looks at a demo barber.
create function private.hb_tester(p_barber uuid) returns boolean language sql stable security definer set search_path to '' as
$$ select exists (select 1 from public.barbers b where b.user_id = p_barber and b.demo) and public.is_admin(auth.uid()) $$;
-- A demo text without its labels, for an admin only.
create function private.hb_real(v text, clean boolean) returns text language sql immutable set search_path to '' as
$$ select case when clean then trim(replace(replace(replace(replace(replace(replace(v, ' (Demo)', ''), ' (fictional)', ''), 'Demo Lane', 'Palm Lane'), '[Simulated review] ', ''), 'Fictional Haitian', 'Haitian'), 'Stock photos for illustration only. No appointments.', '')) else v end $$;
create or replace function private.hb_name(p uuid) returns text language sql stable security definer set search_path to '' as
$$ select private.hb_real(coalesce(nullif(x.display_name, ''), nullif(x.first_name, ''), 'Member'), private.hb_tester(x.id)) from public.profiles x where x.id = p $$;
revoke all on function private.hb_category(text), private.hb_tester(uuid), private.hb_real(text, boolean) from public, anon, authenticated;

select pg_temp.patch('private.hb_busy(uuid,timestamptz,timestamptz,uuid,integer)', 'where o.user_id = p_barber and o.starts_at < p_to', 'where o.user_id = p_barber and not (o.ends_at = ''infinity'' and private.hb_tester(p_barber)) and o.starts_at < p_to');
select pg_temp.patch('private.hb_card(public.barbers,double precision,double precision)', 'and o.ends_at > now()),', 'and o.ends_at > now() and not (o.ends_at = ''infinity'' and private.hb_tester(b.user_id))), ''demo'', b.demo,
    ''offers'', coalesce((select jsonb_agg(s.name order by s.sort, s.created_at) from public.barber_services s where s.user_id = b.user_id and s.active), ''[]''),');
select pg_temp.patch('private.hb_card(public.barbers,double precision,double precision)', 'nullif(b.shop_name, '''')', 'private.hb_real(nullif(b.shop_name, ''''), private.hb_tester(b.user_id))');
select pg_temp.patch('private.hb_card(public.barbers,double precision,double precision)', 'then b.address end', 'then private.hb_real(b.address, private.hb_tester(b.user_id)) end');
select pg_temp.patch('public.barber_detail(text)', '''bio'', p.bio', '''bio'', private.hb_real(p.bio, private.hb_tester(p.id))');
select pg_temp.patch('public.barber_detail(text)', 'then b.directions else', 'then case when private.hb_tester(b.user_id) then '''' else b.directions end else');
select pg_temp.patch('public.barber_detail(text)', 'when public.partner_can_be_paid(b.user_id) then', 'when public.partner_can_be_paid(b.user_id) or private.hb_tester(b.user_id) then');
select pg_temp.patch('public.barber_detail(text)', '''body'', r.body', '''body'', private.hb_real(r.body, private.hb_tester(b.user_id))');
-- A demo barber accepts an admin's booking by itself, and asks for the deposit so the pay screen can be seen. Nothing can be charged: there's no payout account behind it.
select pg_temp.patch('public.book_barber(uuid,uuid[],timestamptz,text,text,text,text,double precision,double precision)', '  if b.place = ''mobile'' then', '  if b.demo then
    if not private.hb_tester(p_barber) then raise exception ''This is a demo profile, so it can''''t be booked''; end if;
    b.instant := true; b.shop_name := private.hb_real(b.shop_name, true); b.address := private.hb_real(b.address, true); b.directions := '''';
  end if;
  if b.place = ''mobile'' then');
select pg_temp.patch('public.book_barber(uuid,uuid[],timestamptz,text,text,text,text,double precision,double precision)', 'case when public.partner_can_be_paid(p_barber) then', 'case when public.partner_can_be_paid(p_barber) or b.demo then');
select pg_temp.patch('private.hb_appointment(public.appointments,uuid)', '''walk_in'', a.walk_in,', '''walk_in'', a.walk_in, ''demo'', exists (select 1 from public.barbers x where x.user_id = a.barber_id and x.demo),');
-- Shops and studios ask $10, so the pay screen shows; mobile ones ask nothing, so a booking can be finished.
update public.barber_services s set deposit_cents = 1000 from public.barbers b where b.user_id = s.user_id and b.demo and b.place <> 'mobile';
update public.barber_services s set category = case when s.name like '% and beard' then 'packages' else s.category end,
  name = case s.name when 'Beard trim' then 'Beard trim and shaping' when 'Lineup' then 'Hairline line-up' else s.name end from public.barbers b where b.user_id = s.user_id and b.demo;
-- Addresses that can't receive mail get none.
select pg_temp.patch('private.email_notification()', '  perform net.http_post(', '  if exists (select 1 from auth.users u where u.id = new.user_id and u.email like ''%.invalid'') then return new; end if;
  perform net.http_post(');

-- 2. Messages
alter table public.profiles add column new_to_requests boolean not null default false;
grant update (new_to_requests) on public.profiles to authenticated;
select pg_temp.patch('public.hb_account()', '''lang'', p.lang,', '''lang'', p.lang, ''new_to_requests'', p.new_to_requests,');
select pg_temp.patch('public.my_threads()', 'coalesce(nullif(p.display_name, ''''), p.first_name)', 'private.hb_name(p.id)');
select pg_temp.patch('public.send_dm(uuid,text)', '    if not coalesce((select allow_requests from profiles where id = p_peer), true) then
      raise exception ''This person isn''''t accepting new message requests'';
    end if;
    insert into threads (user_a, user_b, requested_by) values (a, b, me) returning * into t;', '    if exists (select 1 from barbers x where x.user_id = p_peer and x.demo) and not private.hb_tester(p_peer) then raise exception ''This is a demo profile, so it can''''t get messages''; end if;
    if (select count(*) from threads x where x.requested_by = me and x.created_at > now() - interval ''1 day'') >= 20 then raise exception ''You started a lot of conversations today. Try again tomorrow.''; end if;
    insert into threads (user_a, user_b, requested_by, status) values (a, b, me, case when (select new_to_requests from profiles where id = p_peer) then ''request'' else ''accepted'' end) returning * into t;');
-- A conversation that starts in the inbox is announced by its first message, not as a request.
select pg_temp.patch('public.on_thread_notify()', 'begin perform', 'begin if new.status <> ''request'' then return new; end if; perform');
drop function pg_temp.patch(regprocedure, text, text);

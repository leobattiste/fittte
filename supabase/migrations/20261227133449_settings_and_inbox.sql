create function pg_temp.patch(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(a in d) = 0 then raise notice '% has changed', f; raise exception 'patch'; end if;
  execute replace(d, a, b);
end $$;

/* ───────── Account ───────── */
alter table public.profiles add column phone text not null default '' check (char_length(phone) <= 24);
grant update (phone) on public.profiles to authenticated;
select pg_temp.patch('public.hb_account()', '''lang'', p.lang,', '''lang'', p.lang, ''phone'', p.phone,');
-- A client's own page can be kept to the people they booked or talked with. A barber's page has its own switches.
select pg_temp.patch('public.public_profile(text)', 'and (not public.is_suspended(p.id)', 'and (v.ok or public.is_admin(auth.uid())) and (not public.is_suspended(p.id)');
-- The barber can call a client whose appointment is confirmed.
select pg_temp.patch('private.hb_appointment(public.appointments,uuid)', '''visits'', case', '''phone'', case when a.barber_id = p_me and a.status = ''confirmed'' and a.ends_at > now() - interval ''1 day'' then (select nullif(c.phone, '''') from public.profiles c where c.id = a.client_id) end,
    ''visits'', case');

/* ───────── Pause bookings: the page stays, nobody new can book. Moving an appointment that exists still works. ───────── */
alter table public.barbers add column taking boolean not null default true;
create function public.take_bookings(p_on boolean) returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.barbers set taking = p_on, updated_at = now() where user_id = private.hb_me() and status in ('live', 'paused');
  if not found then raise exception 'Your barber page isn''t live yet'; end if;
end $$;
select pg_temp.patch('private.hb_slots(uuid,integer,date,integer,uuid,integer)', 'if not found or coalesce(p_minutes, 0) < 5 then return; end if;', 'if not found or coalesce(p_minutes, 0) < 5 or (not b.taking and p_except is null) then return; end if;');
select pg_temp.patch('private.hb_card(public.barbers,double precision,double precision)', '''instant'', b.instant,', '''instant'', b.instant, ''taking'', b.taking,');
select pg_temp.patch('public.book_barber(uuid,uuid[],timestamptz,text,text,text,text,double precision,double precision)', 'user_id = p_barber and status = ''live'';', 'user_id = p_barber and status = ''live'' and taking;');

/* ───────── Notifications: clear, read and unread, and what goes out by push and email ───────── */
create function public.clear_notifications(p_ids uuid[]) returns void language sql security definer set search_path to '' as $$ delete from public.notifications where user_id = auth.uid() and id = any (p_ids) $$;
create function public.set_notifications_read(p_ids uuid[], p_read boolean) returns void language sql security definer set search_path to '' as $$ update public.notifications set read_at = case when p_read then coalesce(read_at, now()) end where user_id = auth.uid() and id = any (p_ids) $$;
create function private.wants(p_user uuid, p_kind text, p_body text, p_by text) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((p.notification_prefs ->> p_by)::boolean, true) and coalesce((p.notification_prefs ->> case p_kind when 'message' then 'messages' when 'request' then 'requests' when 'review' then 'reviews'
    when 'booking' then case when split_part(p_body, '|', 1) = 'reminder' then 'reminders' when split_part(p_body, '|', 1) like 'plan_%' then '' else 'bookings' end else '' end)::boolean, true)
  from public.profiles p where p.id = p_user $$;
select pg_temp.patch('public.server_claim_notification_push(text,uuid)', '  return jsonb_build_object(', '  if not private.wants(n.user_id, n.kind, n.body, ''push'') then return jsonb_build_object(''id'', n.id, ''kind'', n.kind, ''body'', n.body, ''user_id'', n.user_id, ''web'', ''[]''::jsonb, ''devices'', ''[]''::jsonb); end if;
  return jsonb_build_object(');
select pg_temp.patch('public.server_claim_notification_email(text,uuid)', 'and coalesce(((select p.notification_prefs from public.profiles p where p.id = x.user_id) ->> ''email'')::boolean, true)', 'and private.wants(x.user_id, x.kind, x.body, ''email'')');

/* ───────── Messages: clearing hides the conversation for one side only, until someone writes again ───────── */
alter table public.threads add column cleared_a timestamptz, add column cleared_b timestamptz, add column unread_a boolean not null default false, add column unread_b boolean not null default false;
create function public.thread_cleared(p_thread uuid) returns timestamptz language sql stable security definer set search_path to '' as $$ select coalesce(case when t.user_a = auth.uid() then t.cleared_a when t.user_b = auth.uid() then t.cleared_b end, '-infinity') from public.threads t where t.id = p_thread $$;
create function public.clear_threads(p_ids uuid[]) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to continue.'; end if;
  update public.threads set cleared_a = case when user_a = me then now() else cleared_a end, cleared_b = case when user_b = me then now() else cleared_b end,
    unread_a = unread_a and user_a <> me, unread_b = unread_b and user_b <> me where id = any (p_ids) and me in (user_a, user_b);
  update public.notifications set read_at = now() where user_id = me and thread_id = any (p_ids) and read_at is null;
end $$;
create function public.set_thread_unread(p_thread uuid, p_unread boolean) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := auth.uid();
begin
  if not p_unread then perform public.mark_thread_read(p_thread); return; end if;
  update public.threads set unread_a = unread_a or user_a = me, unread_b = unread_b or user_b = me where id = p_thread and me in (user_a, user_b);
end $$;
select pg_temp.patch('public.mark_thread_read(uuid)', '  update notifications set read_at', '  update threads set unread_a = unread_a and user_a <> auth.uid(), unread_b = unread_b and user_b <> auth.uid() where id = p_thread and ((user_a = auth.uid() and unread_a) or (user_b = auth.uid() and unread_b));
  update notifications set read_at');
select pg_temp.patch('public.my_threads()', 'm.read_at is null),', 'm.read_at is null and m.created_at > public.thread_cleared(t.id)) + case when (t.user_a = auth.uid() and t.unread_a) or (t.user_b = auth.uid() and t.unread_b) then 1 else 0 end,');
select pg_temp.patch('public.my_threads()', '    and not (t.status = ''declined''', '    and t.last_at > public.thread_cleared(t.id)
    and not (t.status = ''declined''');
create policy "nothing from before I cleared it" on public.thread_messages as restrictive for select to authenticated using (created_at > (select public.thread_cleared(thread_id)));

/* ───────── Calendar feed: a private address other calendars can follow ───────── */
create table private.calendar_feeds (user_id uuid primary key references auth.users (id) on delete cascade, key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), created_at timestamptz not null default now());
create function public.calendar_feed(p_reset boolean default false) returns text language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); k text;
begin
  if p_reset then delete from private.calendar_feeds where user_id = me; end if;
  insert into private.calendar_feeds (user_id) values (me) on conflict do nothing;
  select key into k from private.calendar_feeds where user_id = me; return k;
end $$;
create function public.server_calendar(p_secret text, p_key text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare u uuid;
begin
  perform private.check_secret(p_secret);
  select f.user_id into u from private.calendar_feeds f where f.key = p_key;
  if u is null or public.is_suspended(u) then return null; end if;
  return jsonb_build_object('lang', (select lang from public.profiles where id = u), 'list', coalesce((select jsonb_agg(private.hb_appointment(a, u) order by a.starts_at) from public.appointments a
    where u in (a.client_id, a.barber_id) and a.status in ('confirmed', 'completed') and a.starts_at > now() - interval '60 days'), '[]'));
end $$;

/* ───────── Report a problem, request a feature ───────── */
create table private.feedback (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles (id) on delete cascade, kind text not null check (kind in ('problem', 'idea')), body text not null check (char_length(body) between 1 and 2000), done boolean not null default false, created_at timestamptz not null default now());
create index feedback_user on private.feedback (user_id);
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in ('donation', 'approved', 'rejected', 'request', 'follow', 'update', 'booking', 'review', 'service_approved', 'service_rejected', 'message', 'report', 'feedback'));
create function public.send_feedback(p_kind text, p_body text) returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me(); said text := left(trim(coalesce(p_body, '')), 2000);
begin
  if p_kind not in ('problem', 'idea') or char_length(said) < 5 then raise exception 'Tell us a little more'; end if;
  if (select count(*) from private.feedback where user_id = me and created_at > now() - interval '1 day') >= 10 then raise exception 'You sent a lot today. Try again tomorrow.'; end if;
  insert into private.feedback (user_id, kind, body) values (me, p_kind, said);
  insert into public.notifications (user_id, kind, actor_id, body) select a.id, 'feedback', me, p_kind || '|' || replace(left(said, 200), '|', ' ') from public.profiles a where a.is_admin and a.id <> me;
end $$;
create function public.admin_feedback() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'body', f.body, 'created_at', f.created_at, 'name', private.hb_name(f.user_id), 'user_id', f.user_id) order by f.created_at desc) from private.feedback f where not f.done), '[]');
end $$;
create function public.admin_close_feedback(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin if not public.is_admin(auth.uid()) then raise exception 'Admins only'; end if; update private.feedback set done = true where id = p_id; end $$;
select pg_temp.patch('private.email_notification()', '''report'')', '''report'', ''feedback'')');

/* ───────── Download my data ───────── */
create function public.my_data() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin
  return jsonb_build_object('account', public.hb_account() - 'test_billing' - 'application', 'email', (select email from auth.users where id = me), 'barber_page', public.my_barber(),
    'appointments', coalesce((select jsonb_agg(private.hb_appointment(a, me) order by a.starts_at) from public.appointments a where me in (a.client_id, a.barber_id)), '[]'),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'created_at', r.created_at)) from public.barber_reviews r where r.author_id = me), '[]'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('with', private.hb_name(case when t.user_a = me then t.user_b else t.user_a end), 'from_me', m.sender_id = me, 'body', m.body, 'created_at', m.created_at) order by m.created_at)
      from public.thread_messages m join public.threads t on t.id = m.thread_id where me in (t.user_a, t.user_b) and m.created_at > public.thread_cleared(t.id)), '[]'),
    'saved_barbers', coalesce((select jsonb_agg(private.hb_name(s.barber_id)) from public.saved_barbers s where s.user_id = me), '[]'));
end $$;

alter table private.calendar_feeds enable row level security; alter table private.feedback enable row level security;
revoke all on private.calendar_feeds, private.feedback from public, anon, authenticated;
revoke all on function private.wants(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.thread_cleared(uuid) from public, anon; grant execute on function public.thread_cleared(uuid) to authenticated;
revoke all on function public.take_bookings(boolean), public.clear_notifications(uuid[]), public.set_notifications_read(uuid[], boolean), public.clear_threads(uuid[]), public.set_thread_unread(uuid, boolean), public.calendar_feed(boolean), public.send_feedback(text, text), public.admin_feedback(), public.admin_close_feedback(uuid), public.my_data(), public.server_calendar(text, text) from public, anon;
grant execute on function public.take_bookings(boolean), public.clear_notifications(uuid[]), public.set_notifications_read(uuid[], boolean), public.clear_threads(uuid[]), public.set_thread_unread(uuid, boolean), public.calendar_feed(boolean), public.send_feedback(text, text), public.admin_feedback(), public.admin_close_feedback(uuid), public.my_data() to authenticated;
revoke all on function public.server_calendar(text, text) from authenticated; grant execute on function public.server_calendar(text, text) to service_role;
drop function pg_temp.patch(regprocedure, text, text);

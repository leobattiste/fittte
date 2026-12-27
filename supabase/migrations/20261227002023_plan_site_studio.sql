-- Barbers pay a plan ($14 a month or $140 a year, first 7 days free) instead of the one-time $50 fee, which nobody ever paid.
-- Each barber also gets a website of their own and a design kit for Studio.
create function pg_temp.patch(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if position(a in d) = 0 then raise notice '% has changed', f; raise exception 'patch'; end if;
  execute replace(d, a, b);
end $$;

/* ───────── The plan ───────── */
-- No link to the account: when an account is deleted, the row stays until the daily job has stopped the subscription.
create table private.barber_plans (
  user_id uuid primary key, customer text, subscription text unique, status text not null default 'none', every text check (every in ('month', 'year')),
  renews_at timestamptz, trial_end timestamptz, cancels boolean not null default false, late_since timestamptz, live boolean,
  trial_used boolean not null default false, told_trial timestamptz, paused_page boolean not null default false,
  attempt uuid not null default gen_random_uuid(), session text, updated_at timestamptz not null default now());

-- May this barber's page be public? A late card gets two weeks to be fixed. "Free plan" is given by an admin; demo pages have none.
create function private.hb_plan_ok(p_user uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.barbers b where b.user_id = p_user and b.demo) or exists (select 1 from private.barber_private x where x.user_id = p_user and x.fee_waived)
    or exists (select 1 from private.barber_plans s where s.user_id = p_user and (s.status in ('trialing', 'active') or (s.status = 'past_due' and coalesce(s.late_since, now()) > now() - interval '14 days')))
$$;
select pg_temp.patch('private.hb_go_live(uuid)', '(x.fee_waived or x.fee_paid_at is not null)', 'private.hb_plan_ok(p_user)');
select pg_temp.patch('public.pause_barber(boolean)', 'begin
', 'begin
  if not p_paused and not private.hb_plan_ok(private.hb_me()) then raise exception ''Your plan has ended. Start it again to show your page.''; end if;
');

-- Hides the page when the plan is over and shows it again when it's back. A page its barber paused stays paused.
create function private.hb_plan_page(p_user uuid) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if private.hb_plan_ok(p_user) then
    update public.barbers b set status = 'live', updated_at = now() from private.barber_plans s where b.user_id = p_user and s.user_id = p_user and s.paused_page and b.status = 'paused';
    update private.barber_plans set paused_page = false where user_id = p_user and paused_page;
    perform private.hb_go_live(p_user);
  else
    update public.barbers set status = 'paused', updated_at = now() where user_id = p_user and status = 'live';
    if found then
      update private.barber_plans set paused_page = true where user_id = p_user;
      insert into public.notifications (user_id, kind, body) values (p_user, 'booking', 'plan_ended|||');
    end if;
  end if;
  return (select status = 'live' from public.barbers where user_id = p_user);
end $$;

-- What the server needs before it opens checkout, and the checkout it opened.
create function public.server_barber_plan(p_secret text, p_user uuid, p_attempt uuid default null, p_session text default null, p_expired boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x private.barber_private; s private.barber_plans; st text; miss text[];
begin
  perform private.check_secret(p_secret);
  select status into st from public.barbers where user_id = p_user;
  select * into x from private.barber_private where user_id = p_user;
  if st is null then return null; end if;
  insert into private.barber_plans (user_id) values (p_user) on conflict do nothing;
  select * into s from private.barber_plans where user_id = p_user for update;
  if p_attempt = s.attempt then
    if p_expired then update private.barber_plans set attempt = gen_random_uuid(), session = null where user_id = p_user returning * into s;
    elsif p_session is not null then update private.barber_plans set session = p_session where user_id = p_user returning * into s; end if;
  end if;
  miss := private.hb_missing(p_user);
  return jsonb_build_object('page', st, 'ready', x.ready_at is not null and cardinality(miss) = 0, 'waived', coalesce(x.fee_waived, false), 'attempt', s.attempt, 'session', s.session,
    'customer', s.customer, 'subscription', s.subscription, 'status', s.status, 'every', s.every, 'cancels', s.cancels, 'trial_used', s.trial_used);
end $$;

-- Keeps what Stripe says about a subscription. An old one that ends never replaces a newer one that runs.
create function public.server_barber_plan_set(p_secret text, p_user uuid, p_customer text, p_subscription text, p_status text, p_every text, p_renews timestamptz, p_trial_end timestamptz, p_cancels boolean, p_live boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s private.barber_plans;
begin
  perform private.check_secret(p_secret);
  insert into private.barber_plans (user_id) values (p_user) on conflict do nothing;
  select * into s from private.barber_plans where user_id = p_user for update;
  if s.subscription is distinct from p_subscription and s.status in ('trialing', 'active', 'past_due') and p_status not in ('trialing', 'active', 'past_due') then return jsonb_build_object('kept', false); end if;
  update private.barber_plans set customer = p_customer, subscription = p_subscription, status = p_status, every = p_every, renews_at = p_renews, trial_end = p_trial_end, cancels = p_cancels, live = p_live,
    trial_used = trial_used or p_trial_end is not null, late_since = case when p_status in ('trialing', 'active') then null else coalesce(late_since, now()) end,
    session = null, attempt = gen_random_uuid(), updated_at = now() where user_id = p_user;
  return jsonb_build_object('kept', true, 'live', private.hb_plan_page(p_user));
end $$;

-- What the daily job looks at: renewals that are due, late cards, and subscriptions whose barber is gone or taken down.
create function public.server_plans_due(p_secret text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  perform private.check_secret(p_secret);
  for r in update private.barber_plans s set told_trial = now() from public.barbers b where b.user_id = s.user_id and s.status = 'trialing' and not s.cancels and s.told_trial is null and s.trial_end between now() and now() + interval '3 days' returning s.user_id, s.trial_end, b.timezone loop
    insert into public.notifications (user_id, kind, body) values (r.user_id, 'booking', 'plan_trial|||' || to_char(r.trial_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || r.timezone);
  end loop;
  for r in select s.user_id from private.barber_plans s join public.barbers b on b.user_id = s.user_id where b.status = 'live' and not b.demo and not private.hb_plan_ok(s.user_id) loop perform private.hb_plan_page(r.user_id); end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('user', s.user_id, 'subscription', s.subscription, 'gone', b.user_id is null, 'removed', b.status = 'removed' and not s.cancels))
    from private.barber_plans s left join public.barbers b on b.user_id = s.user_id
    where s.subscription is not null and s.status in ('trialing', 'active', 'past_due', 'incomplete', 'unpaid', 'paused') and (b.user_id is null or (b.status = 'removed' and not s.cancels) or s.status <> 'trialing' and s.status <> 'active' or s.renews_at < now() + interval '1 hour')), '[]');
end $$;
create function public.server_plan_forget(p_secret text, p_user uuid) returns void language plpgsql security definer set search_path to '' as $$
begin perform private.check_secret(p_secret); delete from private.barber_plans s where s.user_id = p_user and not exists (select 1 from public.barbers b where b.user_id = p_user); end $$;

create function private.hb_plan(p_user uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('ok', private.hb_plan_ok(p_user), 'free', coalesce((select x.fee_waived from private.barber_private x where x.user_id = p_user), false), 'status', coalesce(s.status, 'none'), 'every', s.every, 'renews_at', s.renews_at, 'trial_end', s.trial_end, 'cancels', coalesce(s.cancels, false), 'trial_used', coalesce(s.trial_used, false), 'live', s.live)
  from (select 1) one left join private.barber_plans s on s.user_id = p_user
$$;
select pg_temp.patch('public.my_barber()', '''fee_paid'', x.fee_paid_at is not null, ''fee_waived'', x.fee_waived,', '''plan'', private.hb_plan(b.user_id),');
select pg_temp.patch('public.admin_barbers()', '''fee_paid'', x.fee_paid_at is not null, ''fee_live'', x.fee_live, ''fee_waived'', x.fee_waived,', '''plan'', private.hb_plan(b.user_id),');
select pg_temp.patch('public.admin_manage_barber(uuid,text)', 'perform private.hb_go_live(p_user);
  elsif p_action = ''unlist''', 'insert into private.barber_plans (user_id) values (p_user) on conflict do nothing; perform private.hb_plan_page(p_user);
  elsif p_action = ''unlist''');

-- The one-time fee is over.
drop function public.server_barber_fee(text, uuid, uuid, text, boolean);
drop function public.server_barber_fee_paid(text, uuid, text, boolean, integer);
drop function public.server_barber_fee_reversed(text, uuid, text);

/* ───────── A website of their own, and Studio ───────── */
create table public.barber_sites (
  user_id uuid primary key references public.barbers (user_id) on delete cascade, is_on boolean not null default false,
  headline text not null default '' check (char_length(headline) <= 90), layout text not null default 'photo' check (layout in ('photo', 'classic', 'simple')), dark boolean not null default false,
  accent text not null default 'ink' check (accent in ('ink', 'red', 'blue', 'green', 'gold', 'orange', 'purple', 'pink')),
  sections text[] not null default '{about,services,photos,reviews,visit}' check (sections <@ '{about,services,photos,reviews,visit}'::text[]),
  phone text not null default '' check (char_length(phone) <= 24), show_phone boolean not null default false,
  -- What Studio fills its designs with: business name, a line under it, phone, colors, and the last words typed on each design.
  kit jsonb not null default '{}' check (jsonb_typeof(kit) = 'object' and pg_column_size(kit) < 16000), updated_at timestamptz not null default now());
alter table public.barber_sites enable row level security;
revoke all on public.barber_sites from anon, authenticated;

create function private.hb_site(p_user uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('on', coalesce(s.is_on, false), 'headline', coalesce(s.headline, ''), 'layout', coalesce(s.layout, 'photo'), 'dark', coalesce(s.dark, false), 'accent', coalesce(s.accent, 'ink'),
    'sections', to_jsonb(coalesce(s.sections, '{about,services,photos,reviews,visit}')), 'phone', coalesce(s.phone, ''), 'show_phone', coalesce(s.show_phone, false))
  from (select 1) one left join public.barber_sites s on s.user_id = p_user
$$;
create function public.my_site() returns jsonb language sql stable security definer set search_path to '' as $$
  select private.hb_site(b.user_id) || jsonb_build_object('kit', coalesce((select s.kit from public.barber_sites s where s.user_id = b.user_id), '{}')) from public.barbers b where b.user_id = auth.uid()
$$;
create function public.save_site(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.hb_me();
begin
  if not exists (select 1 from public.barbers where user_id = me) then raise exception 'Start your application first'; end if;
  insert into public.barber_sites (user_id) values (me) on conflict do nothing;
  update public.barber_sites set is_on = coalesce((p ->> 'on')::boolean, is_on), headline = coalesce(trim(p ->> 'headline'), headline), layout = coalesce(p ->> 'layout', layout), dark = coalesce((p ->> 'dark')::boolean, dark),
    accent = coalesce(p ->> 'accent', accent), sections = case when p ? 'sections' then array(select jsonb_array_elements_text(p -> 'sections')) else sections end,
    phone = coalesce(trim(p ->> 'phone'), phone), show_phone = coalesce((p ->> 'show_phone')::boolean, show_phone), kit = coalesce(p -> 'kit', kit), updated_at = now() where user_id = me;
  return public.my_site();
end $$;
-- The public website: only while it's turned on and the barber's page is live. Its owner sees it before that.
create function public.barber_site(p_who text) returns jsonb language sql stable security definer set search_path to '' as $$
  select public.barber_detail(p.username) || jsonb_build_object('site', private.hb_site(b.user_id) - 'phone' || jsonb_build_object('phone', (select case when s.show_phone then s.phone else '' end from public.barber_sites s where s.user_id = b.user_id)))
  from public.profiles p join public.barbers b on b.user_id = p.id left join public.barber_sites s on s.user_id = p.id
  where p.username = lower(p_who) and ((b.status = 'live' and coalesce(s.is_on, false)) or b.user_id = auth.uid())
$$;

-- A website lives at /username, so no username may be one of our own addresses.
alter table public.profiles drop constraint profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username <> all (array['admin','api','bookings','categories','dashboard','explore','feed','help','legal','messages','notifications','p','partners','posts','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search','barbers','appointments','apply','book','pay','for-barbers','pricing','support','haitianbarbers','barber','site','sites','studio','app','plan','plans','koupe','frechcut','fonts','monitoring'])) not valid;

-- Spanish is the fourth language.
alter table public.profiles drop constraint profiles_lang_check;
alter table public.profiles add constraint profiles_lang_check check (lang in ('en', 'ht', 'fr', 'es'));
create or replace function public.set_language(p_lang text) returns void language sql security definer set search_path to '' as $$ update public.profiles set lang = p_lang where id = auth.uid() and p_lang in ('en', 'ht', 'fr', 'es') $$;

revoke all on function private.hb_plan_ok(uuid), private.hb_plan_page(uuid), private.hb_plan(uuid), private.hb_site(uuid) from public, anon, authenticated;
revoke all on function public.server_barber_plan(text, uuid, uuid, text, boolean), public.server_barber_plan_set(text, uuid, text, text, text, text, timestamptz, timestamptz, boolean, boolean), public.server_plans_due(text), public.server_plan_forget(text, uuid) from public, anon, authenticated;
grant execute on function public.server_barber_plan(text, uuid, uuid, text, boolean), public.server_barber_plan_set(text, uuid, text, text, text, text, timestamptz, timestamptz, boolean, boolean), public.server_plans_due(text), public.server_plan_forget(text, uuid) to service_role;
revoke all on function public.my_site(), public.save_site(jsonb) from public, anon;
grant execute on function public.my_site(), public.save_site(jsonb) to authenticated;
revoke all on function public.barber_site(text) from public;
grant execute on function public.barber_site(text) to anon, authenticated;
drop function pg_temp.patch(regprocedure, text, text);

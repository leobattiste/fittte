-- Applied to production as migration 20261209191735 "stripe_payments_and_payouts" (exported from supabase_migrations.schema_migrations).
-- Stripe-backed donations and student payouts. All financial mutations are server-only,
-- guarded by the existing shared secret. Public functions are invoker wrappers;
-- definer functions and immutable financial snapshots remain in the unexposed schema.
-- No Stripe objects are created and no live billing mode is enabled by this migration.
begin;

create table private.payout_account_modes (
  user_id uuid not null,
  livemode boolean not null,
  stripe_account_id text not null check (stripe_account_id ~ '^acct_'),
  charges_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, livemode),
  unique (stripe_account_id, livemode)
);

-- No foreign keys: deleting a public profile/campaign must not destroy the
-- information needed to reconcile refunds, disputes and already-sent payouts.
create table private.checkout_intents (
  request_id uuid primary key,
  campaign_id uuid not null,
  student_id uuid not null,
  stripe_account_id text not null,
  title text not null,
  donor_id uuid,
  amount_cents integer not null check (amount_cents between 100 and 1000000),
  tip_cents integer not null check (tip_cents between 0 and amount_cents),
  anonymous boolean not null,
  message text check (char_length(message) <= 500),
  livemode boolean not null,
  stripe_session_id text unique,
  payment_intent_id text unique,
  status text not null default 'pending' check (status in ('pending','paid','failed','partially_refunded','refunded','disputed')),
  refunded_total_cents integer not null default 0 check (refunded_total_cents >= 0),
  disputed_total_cents integer not null default 0 check (disputed_total_cents >= 0),
  dispute_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checkout_intents_account_idx on private.checkout_intents (stripe_account_id, livemode);
create index checkout_intents_student_idx on private.checkout_intents (student_id, created_at desc);
create table private.payment_events (
  stripe_account_id text not null,
  event_id text not null,
  request_id uuid not null,
  kind text not null,
  object_id text not null,
  object_status text not null,
  amount_cents integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (stripe_account_id, event_id)
);
alter table private.payout_account_modes enable row level security;
alter table private.checkout_intents enable row level security;
alter table private.payment_events enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

alter table public.donations add column refunded_cents integer not null default 0 check (refunded_cents >= 0 and refunded_cents <= amount_cents);
alter table public.donations add column disputed_cents integer not null default 0 check (disputed_cents >= 0 and disputed_cents <= amount_cents);
alter table public.donations add column payment_status text not null default 'paid';
alter table public.donations add column net_amount_cents integer generated always as (greatest(amount_cents - refunded_cents - disputed_cents, 0)) stored;

-- A recipient may view the masked supporters RPC, never an anonymous donor's raw ID.
drop policy if exists "donations donor or owner read" on public.donations;
create policy "donations own receipts or admin" on public.donations for select to authenticated
  using (donor_id = (select auth.uid()) or public.is_admin((select auth.uid())));
revoke execute on function public.test_donate(uuid,integer,integer,boolean,text),
  public.record_donation(text,text,uuid,uuid,integer,integer,boolean,text) from public, anon, authenticated;

create function private.stripe_payout_account(p_secret text,p_user uuid,p_livemode boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.check_secret(p_secret);
  if p_user is null or p_livemode is null then raise exception 'Invalid payout lookup' using errcode='22023'; end if;
  select jsonb_build_object('account',stripe_account_id,'enabled',charges_enabled,'legacy',false)
    into r from private.payout_account_modes where user_id=p_user and livemode=p_livemode;
  if r is not null then return r; end if;
  return (select jsonb_build_object('account',stripe_account_id,'enabled',charges_enabled,'legacy',true)
    from private.payout_accounts where user_id=p_user);
end $$;
create function private.stripe_set_payout_account(p_secret text,p_user uuid,p_account text,p_enabled boolean,p_livemode boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare existing text;
begin
  perform private.check_secret(p_secret);
  if p_user is null or p_account is null or p_account !~ '^acct_' or p_livemode is null or p_enabled is null then
    raise exception 'Invalid payout account' using errcode='22023';
  end if;
  if not exists (select 1 from public.profiles where id=p_user and student_verified_at is not null) then
    raise exception 'Verify your student email first';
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
create function private.stripe_update_account_status(p_secret text,p_account text,p_livemode boolean,p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform private.check_secret(p_secret);
  update private.payout_account_modes set charges_enabled=p_enabled,updated_at=now()
    where stripe_account_id=p_account and livemode=p_livemode returning user_id into u;
  if p_livemode and u is not null then
    update private.payout_accounts set charges_enabled=p_enabled,updated_at=now() where user_id=u and stripe_account_id=p_account;
  end if;
end $$;

create function private.stripe_prepare_checkout(p_secret text,p_request uuid,p_campaign uuid,p_donor uuid,p_amount_cents integer,p_tip_cents integer,p_anonymous boolean,p_message text,p_livemode boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.campaigns; a private.payout_account_modes; r private.checkout_intents; clean_message text := nullif(btrim(p_message),''); hidden boolean := coalesce(p_anonymous,false) or p_donor is null;
begin
  perform private.check_secret(p_secret);
  if p_request is null or p_campaign is null or p_livemode is null or p_amount_cents is null or p_amount_cents not between 100 and 1000000
    or p_tip_cents is null or p_tip_cents<0 or p_tip_cents>p_amount_cents or char_length(clean_message)>500 then
    raise exception 'Invalid checkout details' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request::text, 0));
  select * into r from private.checkout_intents where request_id=p_request;
  if found then
    if r.campaign_id<>p_campaign or r.donor_id is distinct from p_donor or r.amount_cents<>p_amount_cents or r.tip_cents<>p_tip_cents
      or r.anonymous<>hidden or r.message is distinct from clean_message or r.livemode<>p_livemode then
      raise exception 'This checkout request was already used for different details' using errcode='23505';
    end if;
    -- An idempotency key preserves payment details, not authorization. A retry
    -- must not reopen a closed campaign or bypass revoked student/payout access.
    -- Settled receipts remain readable and settlement itself stays independent
    -- of current campaign eligibility, so late paid webhooks are never lost.
    if r.status in ('pending','failed') then
      select * into c from public.campaigns where id=r.campaign_id;
      if not found or c.status<>'active' or c.student_id<>r.student_id then raise exception 'This campaign is not accepting donations'; end if;
      if not exists(select 1 from public.profiles where id=r.student_id and student_verified_at is not null) then raise exception 'Student verification is required'; end if;
      if r.donor_id is not null and not exists(select 1 from public.profiles where id=r.donor_id) then raise exception 'Donor account not found'; end if;
      select * into a from private.payout_account_modes where user_id=r.student_id and livemode=r.livemode;
      if not found or not a.charges_enabled or a.stripe_account_id<>r.stripe_account_id then raise exception 'This student must finish payout setup'; end if;
    end if;
    return to_jsonb(r);
  end if;
  select * into c from public.campaigns where id=p_campaign;
  if not found or c.status<>'active' then raise exception 'This campaign is not accepting donations'; end if;
  if c.student_id=p_donor then raise exception 'You cannot donate to your own campaign'; end if;
  if not exists(select 1 from public.profiles where id=c.student_id and student_verified_at is not null) then raise exception 'Student verification is required'; end if;
  if p_donor is not null and not exists(select 1 from public.profiles where id=p_donor) then raise exception 'Donor account not found'; end if;
  select * into a from private.payout_account_modes where user_id=c.student_id and livemode=p_livemode;
  if not found or not a.charges_enabled then raise exception 'This student must finish payout setup'; end if;
  insert into private.checkout_intents(request_id,campaign_id,student_id,stripe_account_id,title,donor_id,amount_cents,tip_cents,anonymous,message,livemode)
    values(p_request,p_campaign,c.student_id,a.stripe_account_id,c.title,p_donor,p_amount_cents,p_tip_cents,hidden,clean_message,p_livemode) returning * into r;
  return to_jsonb(r);
end $$;

create function private.stripe_get_checkout(p_secret text,p_request uuid,p_session text,p_payment_intent text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(p_secret);
  if num_nonnulls(p_request,p_session,p_payment_intent)<>1 then raise exception 'Exactly one checkout identifier is required' using errcode='22023'; end if;
  return (select to_jsonb(r) from private.checkout_intents r where
    (p_request is not null and request_id=p_request) or (p_session is not null and stripe_session_id=p_session) or
    (p_payment_intent is not null and payment_intent_id=p_payment_intent));
end $$;
create function private.stripe_link_checkout(p_secret text,p_request uuid,p_session text,p_payment_intent text)
returns void language plpgsql security definer set search_path = '' as $$
declare r private.checkout_intents;
begin
  perform private.check_secret(p_secret);
  if p_request is null or p_session is null or p_session !~ '^cs_' or (p_payment_intent is not null and p_payment_intent !~ '^pi_') then raise exception 'Invalid Stripe checkout identifiers' using errcode='22023'; end if;
  select * into r from private.checkout_intents where request_id=p_request for update;
  if not found then raise exception 'Checkout not found'; end if;
  if (r.stripe_session_id is not null and r.stripe_session_id<>p_session) or (r.payment_intent_id is not null and p_payment_intent is not null and r.payment_intent_id<>p_payment_intent) then
    raise exception 'Checkout identifiers cannot be replaced' using errcode='23505';
  end if;
  update private.checkout_intents set stripe_session_id=p_session,payment_intent_id=coalesce(payment_intent_id,p_payment_intent),updated_at=now() where request_id=p_request;
end $$;

create function private.stripe_record_checkout(p_secret text,p_request uuid,p_session text,p_payment_intent text,p_event text)
returns void language plpgsql security definer set search_path = '' as $$
declare r private.checkout_intents;
begin
  perform private.check_secret(p_secret);
  if p_payment_intent is null or p_payment_intent !~ '^pi_' then raise exception 'A paid payment intent is required' using errcode='22023'; end if;
  perform private.stripe_link_checkout(p_secret,p_request,p_session,p_payment_intent);
  select * into r from private.checkout_intents where request_id=p_request for update;
  if p_event is not null then
    if exists(select 1 from private.payment_events where stripe_account_id=r.stripe_account_id and event_id=p_event and request_id<>r.request_id) then
      raise exception 'Stripe event belongs to another checkout' using errcode='23505';
    end if;
    insert into private.payment_events(stripe_account_id,event_id,request_id,kind,object_id,object_status,amount_cents)
    values(r.stripe_account_id,p_event,r.request_id,'settlement',p_payment_intent,'paid',r.amount_cents+r.tip_cents)
    on conflict(stripe_account_id,event_id) do nothing;
  end if;
  -- Canonical successful settlement wins over earlier asynchronous failure, but
  -- must never resurrect proceeds already removed by refunds/disputes.
  update private.checkout_intents set status=case
    when refunded_total_cents>=amount_cents+tip_cents then 'refunded'
    when disputed_total_cents>0 then 'disputed'
    when refunded_total_cents>0 then 'partially_refunded' else 'paid' end,updated_at=now()
    where request_id=p_request returning * into r;
  if exists(select 1 from public.campaigns where id=r.campaign_id) then
    insert into public.donations(campaign_id,donor_id,amount_cents,tip_cents,anonymous,message,stripe_session_id,test,refunded_cents,disputed_cents,payment_status)
    values(r.campaign_id,case when exists(select 1 from public.profiles where id=r.donor_id) then r.donor_id else null end,
      r.amount_cents,r.tip_cents,r.anonymous,r.message,p_session,not r.livemode,
      least(r.amount_cents,r.refunded_total_cents),least(r.amount_cents,r.disputed_total_cents),r.status)
    on conflict(stripe_session_id) do update set refunded_cents=excluded.refunded_cents,disputed_cents=excluded.disputed_cents,payment_status=excluded.payment_status;
  end if;
end $$;

create function private.stripe_payment_lifecycle(p_secret text,p_account text,p_payment_intent text,p_event text,p_kind text,p_object_id text,p_status text,p_amount_cents integer)
returns void language plpgsql security definer set search_path = '' as $$
declare r private.checkout_intents; changed integer;
begin
  perform private.check_secret(p_secret);
  if p_event is null or p_object_id is null or p_amount_cents is null or p_amount_cents<0 or p_kind not in ('refund','dispute','failed') then raise exception 'Invalid payment event' using errcode='22023'; end if;
  select * into r from private.checkout_intents where payment_intent_id=p_payment_intent and stripe_account_id=p_account for update;
  if not found then raise exception 'Payment intent has not been recorded yet'; end if;
  if exists(select 1 from private.payment_events where stripe_account_id=p_account and event_id=p_event and request_id<>r.request_id) then
    raise exception 'Stripe event belongs to another checkout' using errcode='23505';
  end if;
  insert into private.payment_events(stripe_account_id,event_id,request_id,kind,object_id,object_status,amount_cents)
  values(p_account,p_event,r.request_id,p_kind,p_object_id,p_status,p_amount_cents) on conflict(stripe_account_id,event_id) do nothing;
  get diagnostics changed = row_count;
  if changed=0 then return; end if;
  if p_amount_cents>r.amount_cents+r.tip_cents then raise exception 'Event amount exceeds the payment' using errcode='22023'; end if;
  if p_kind='refund' then
    -- Stripe amount_refunded is cumulative. Never reduce it on out-of-order delivery.
    update private.checkout_intents set refunded_total_cents=greatest(refunded_total_cents,p_amount_cents) where request_id=r.request_id;
  elsif p_kind='dispute' then
    update private.checkout_intents set disputed_total_cents=case when p_status in ('needs_response','under_review','lost') then p_amount_cents else 0 end,
      dispute_status=p_status where request_id=r.request_id;
  elsif r.status in ('pending','failed') then
    update private.checkout_intents set status='failed' where request_id=r.request_id;
  end if;
  update private.checkout_intents set status=case
    when refunded_total_cents>=amount_cents+tip_cents then 'refunded'
    when disputed_total_cents>0 then 'disputed'
    when refunded_total_cents>0 then 'partially_refunded'
    when status in ('pending','failed') then status else 'paid' end,updated_at=now() where request_id=r.request_id returning * into r;
  update public.donations set refunded_cents=least(r.amount_cents,r.refunded_total_cents),
    disputed_cents=least(r.amount_cents,r.disputed_total_cents),payment_status=r.status where stripe_session_id=r.stripe_session_id;
end $$;

-- Public entrypoints remain callable with the existing anon server client; every
-- mutation validates the server secret before reading private data. No keys or
-- financial snapshots are exposed to Data API clients by table grants.
grant usage on schema private to anon, authenticated;
create function private.stripe_payout_owner(p_secret text,p_account text,p_livemode boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.check_secret(p_secret);
  return (select jsonb_build_object('user_id',user_id) from private.payout_account_modes where stripe_account_id=p_account and livemode=p_livemode);
end $$;

create function public.server_payout_account(p_secret text,p_user uuid,p_livemode boolean)
returns jsonb language sql security invoker set search_path='' as $$ select private.stripe_payout_account(p_secret,p_user,p_livemode); $$;
create function public.server_set_payout_account(p_secret text,p_user uuid,p_account text,p_enabled boolean,p_livemode boolean)
returns void language sql security invoker set search_path='' as $$ select private.stripe_set_payout_account(p_secret,p_user,p_account,p_enabled,p_livemode); $$;
create function public.server_update_account_status(p_secret text,p_account text,p_livemode boolean,p_enabled boolean)
returns void language sql security invoker set search_path='' as $$ select private.stripe_update_account_status(p_secret,p_account,p_livemode,p_enabled); $$;
create function public.server_payout_owner(p_secret text,p_account text,p_livemode boolean)
returns jsonb language sql security invoker set search_path='' as $$ select private.stripe_payout_owner(p_secret,p_account,p_livemode); $$;
create function public.server_prepare_checkout(p_secret text,p_request uuid,p_campaign uuid,p_donor uuid,p_amount_cents integer,p_tip_cents integer,p_anonymous boolean,p_message text,p_livemode boolean)
returns jsonb language sql security invoker set search_path='' as $$ select private.stripe_prepare_checkout(p_secret,p_request,p_campaign,p_donor,p_amount_cents,p_tip_cents,p_anonymous,p_message,p_livemode); $$;
create function public.server_get_checkout(p_secret text,p_request uuid,p_session text,p_payment_intent text)
returns jsonb language sql security invoker set search_path='' as $$ select private.stripe_get_checkout(p_secret,p_request,p_session,p_payment_intent); $$;
create function public.server_link_checkout(p_secret text,p_request uuid,p_session text,p_payment_intent text)
returns void language sql security invoker set search_path='' as $$ select private.stripe_link_checkout(p_secret,p_request,p_session,p_payment_intent); $$;
create function public.server_record_checkout(p_secret text,p_request uuid,p_session text,p_payment_intent text,p_event text)
returns void language sql security invoker set search_path='' as $$ select private.stripe_record_checkout(p_secret,p_request,p_session,p_payment_intent,p_event); $$;
create function public.server_payment_lifecycle(p_secret text,p_account text,p_payment_intent text,p_event text,p_kind text,p_object_id text,p_status text,p_amount_cents integer)
returns void language sql security invoker set search_path='' as $$ select private.stripe_payment_lifecycle(p_secret,p_account,p_payment_intent,p_event,p_kind,p_object_id,p_status,p_amount_cents); $$;

-- Grant only explicitly guarded entrypoints; PostgreSQL grants new functions to
-- PUBLIC by default, so both private implementations and wrappers are revoked.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='private' and p.proname like 'stripe_%') or
      (n.nspname='public' and p.proname in ('server_payout_account','server_set_payout_account','server_update_account_status','server_payout_owner','server_prepare_checkout','server_get_checkout','server_link_checkout','server_record_checkout','server_payment_lifecycle'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to anon, authenticated', f.signature);
  end loop;
end $$;

-- These projections contain only live, unreversed gifts. Sandbox funds never
-- inflate public fundraising totals. Donors retain their own original receipts.
create or replace function public.campaign_card(c public.campaigns)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',c.id,'title',c.title,'category',c.category,'description',c.description,'goal_cents',c.goal_cents,
    'cover_url',c.cover_url,'photos',c.photos,'college',c.college,'location',c.location,'status',c.status,'review_note',c.review_note,
    'created_at',c.created_at,'closed_at',c.closed_at,
    'raised_cents',coalesce((select sum(d.net_amount_cents) from public.donations d where d.campaign_id=c.id and not d.test),0),
    'supporters',(select count(distinct coalesce(d.donor_id::text,d.id::text)) from public.donations d where d.campaign_id=c.id and not d.test and d.net_amount_cents>0),
    'student',jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'avatar_url',p.avatar_url,'verified',p.student_verified_at is not null))
  from public.profiles p where p.id=c.student_id;
$$;
create or replace function public.campaign_detail(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.campaign_card(c)||jsonb_build_object(
    'updates',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'body',u.body,'photo_url',u.photo_url,'created_at',u.created_at) order by u.created_at desc) from public.campaign_updates u where u.campaign_id=c.id),'[]'),
    'recent',coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id',d.id,'name',case when d.anonymous or dp.id is null then null else coalesce(nullif(dp.display_name,''),dp.first_name) end,
        'username',case when d.anonymous then null else dp.username end,'amount_cents',d.net_amount_cents,'message',d.message,'created_at',d.created_at) x
      from public.donations d left join public.profiles dp on dp.id=d.donor_id
      where d.campaign_id=c.id and not d.test and d.net_amount_cents>0 order by d.created_at desc limit 20) s),'[]'),
    'student_college',p.college,'student_bio',p.bio)
  from public.campaigns c join public.profiles p on p.id=c.student_id
  where c.id=p_id and (c.status in ('active','closed') or c.student_id=auth.uid() or public.is_admin(auth.uid()));
$$;
create or replace function public.my_supporters()
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',coalesce(x.donor_id::text,'anonymous'),
    'name',case when x.donor_id is null then null else coalesce(nullif(p.display_name,''),p.first_name) end,
    'username',p.username,'avatar_url',p.avatar_url,'verified',coalesce(p.student_verified_at is not null,false),
    'total_cents',x.total,'count',x.n,'last_at',x.last,'last_message',x.msg)
  from (
    select case when d.anonymous then null else d.donor_id end donor_id,sum(d.net_amount_cents) total,count(*) n,max(d.created_at) last,
      (array_agg(d.message order by d.created_at desc) filter (where d.message is not null))[1] msg
    from public.donations d join public.campaigns c on c.id=d.campaign_id
    where c.student_id=auth.uid() and not d.test and d.net_amount_cents>0 group by 1
  ) x left join public.profiles p on p.id=x.donor_id order by x.last desc;
$$;
create or replace function public.my_donations()
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',d.id,'amount_cents',d.amount_cents,'tip_cents',d.tip_cents,'anonymous',d.anonymous,
    'message',d.message,'test',d.test,'created_at',d.created_at,'refunded_cents',d.refunded_cents,'net_amount_cents',d.net_amount_cents,'payment_status',d.payment_status,
    'campaign',jsonb_build_object('id',c.id,'title',c.title,'category',c.category,'cover_url',c.cover_url,'status',c.status),
    'student',jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'avatar_url',p.avatar_url,'verified',p.student_verified_at is not null))
  from public.donations d join public.campaigns c on c.id=d.campaign_id join public.profiles p on p.id=c.student_id
  where d.donor_id=auth.uid() order by d.created_at desc limit 500;
$$;
create or replace function public.public_profile(p_username text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'bio',p.bio,
    'avatar_url',p.avatar_url,'college',p.college,'verified',p.student_verified_at is not null,'joined',p.created_at,'allow_requests',p.allow_requests,
    'followers',(select count(*) from public.follows f where f.followee_id=p.id),
    'following',(select count(*) from public.follows f where f.follower_id=p.id),
    'i_follow',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=p.id),
    'supported',(select count(distinct d.campaign_id) from public.donations d where d.donor_id=p.id and not d.anonymous and not d.test and d.net_amount_cents>0),
    'campaigns',coalesce((select jsonb_agg(public.campaign_card(c) order by c.created_at desc) from public.campaigns c where c.student_id=p.id and (c.status in ('active','closed') or c.student_id=auth.uid())),'[]'))
  from public.profiles p where (p.username=lower(p_username) or p.id::text=p_username) and (auth.uid() is null or not public.blocked_between(auth.uid(),p.id));
$$;
create or replace function public.on_donation_notify()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not new.test then
    perform public.notify((select student_id from public.campaigns where id=new.campaign_id),'donation','donations',
      case when new.anonymous then null else new.donor_id end,new.campaign_id,null,new.amount_cents,new.message);
  end if;
  return new;
end $$;
revoke execute on function public.on_donation_notify() from public,anon,authenticated;
revoke execute on function public.my_donations(),public.my_supporters() from public,anon;
grant execute on function public.my_donations(),public.my_supporters() to authenticated;

commit;

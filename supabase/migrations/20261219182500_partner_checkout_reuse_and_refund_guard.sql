create table private.fittte_checkouts (
  member uuid references auth.users(id) on delete cascade,
  live boolean not null,
  attempt uuid not null default gen_random_uuid(),
  session_id text unique,
  primary key(member,live)
);
alter table private.fittte_checkouts enable row level security;
revoke all on private.fittte_checkouts from public, anon, authenticated;

create function public.server_fee_checkout(p_secret text,p_user uuid,p_live boolean,p_attempt uuid default null,p_session text default null,p_expired boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a private.partner_applications; c private.fittte_checkouts;
begin
  perform private.check_secret(p_secret);
  select * into strict a from private.partner_applications where user_id=p_user for update;
  if a.fee_paid_at is not null and (a.fee_livemode is true or a.fee_livemode=p_live or a.fee_waived) then
    return jsonb_build_object('paid',true,'submitted',a.submitted_at is not null);
  end if;
  insert into private.fittte_checkouts(member,live) values(p_user,p_live) on conflict do nothing;
  select * into strict c from private.fittte_checkouts where member=p_user and live=p_live for update;
  if p_attempt=c.attempt then
    if p_expired and c.session_id=p_session then
      update private.fittte_checkouts set attempt=gen_random_uuid(),session_id=null where member=p_user and live=p_live returning * into c;
    elsif p_session is not null and c.session_id is null and not p_expired then
      update private.fittte_checkouts set session_id=p_session where member=p_user and live=p_live returning * into c;
    end if;
  end if;
  return jsonb_build_object('attempt',c.attempt,'session',c.session_id);
end $$;

create table private.fittte_reversed_fees(session_id text primary key);
alter table private.fittte_reversed_fees enable row level security;
revoke all on private.fittte_reversed_fees from public,anon,authenticated;
create function public.server_reverse_fee_session(p_secret text,p_user uuid,p_live boolean,p_session text)
returns void language plpgsql security definer set search_path='' as $$
declare a private.partner_applications;
begin
  perform private.check_secret(p_secret);
  select * into a from private.partner_applications where user_id=p_user for update;
  insert into private.fittte_reversed_fees values(p_session) on conflict do nothing;
  delete from private.fittte_checkouts where member=p_user and live=p_live and session_id=p_session;
  if a.fee_session=p_session and a.fee_livemode=p_live and not a.fee_waived then
    perform private.unlist_partner(p_user);
  end if;
end $$;
CREATE OR REPLACE FUNCTION public.server_mark_partner_fee(p_secret text, p_user uuid, p_session text, p_livemode boolean, p_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare done boolean;
begin
  perform private.check_secret(p_secret);
  perform 1 from private.partner_applications where user_id=p_user for update;
  if exists(select 1 from private.fittte_reversed_fees where session_id=p_session) or
     exists(select 1 from private.partner_applications where user_id=p_user and fee_paid_at is not null and (fee_livemode is true or fee_livemode=p_livemode)) then
    return jsonb_build_object('duplicate',true);
  end if;
  insert into private.partner_applications (user_id, fee_session, fee_paid_at, fee_livemode, fee_amount) values (p_user, p_session, now(), p_livemode, p_amount)
  on conflict (user_id) do update set
    fee_session = case when partner_applications.fee_livemode is true then partner_applications.fee_session else excluded.fee_session end,
    fee_paid_at = case when partner_applications.fee_livemode is true then partner_applications.fee_paid_at else now() end,
    fee_livemode = coalesce(partner_applications.fee_livemode, false) or excluded.fee_livemode,
    fee_amount = case when partner_applications.fee_livemode is true then partner_applications.fee_amount else excluded.fee_amount end,
    updated_at = now();
  done := private.finalize_partner_application(p_user);
  return jsonb_build_object('submitted', done);
end $function$
;
revoke all on function public.server_fee_checkout(text,uuid,boolean,uuid,text,boolean),public.server_reverse_fee_session(text,uuid,boolean,text) from public,authenticated;
grant execute on function public.server_fee_checkout(text,uuid,boolean,uuid,text,boolean),public.server_reverse_fee_session(text,uuid,boolean,text) to anon;

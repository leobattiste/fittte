-- Applied to production as migration 20261219152324 "keep_email_and_reports_on_delete" (exported from supabase_migrations.schema_migrations).
-- Reports survive the reporter deleting their account.
alter table public.reports alter column reporter_id drop not null;
alter table public.reports drop constraint reports_reporter_id_fkey;
alter table public.reports add constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles(id) on delete set null;

-- Snapshot who the member was (including email, which is gone once the login is deleted) before deleting the account.
CREATE OR REPLACE FUNCTION private.snapshot_member_bookings(p_user uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare who jsonb;
begin
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.first_name), 'username', p.username,
    'email', (select u.email from auth.users u where u.id = p.id),
    'stripe_account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = p.id))
  into who from public.profiles p where p.id = p_user;
  if who is null then return; end if;
  insert into private.deleted_member_bookings (booking_id, role, member)
  select b.id, case when b.client_id = p_user then 'client' else 'partner' end, who
  from public.bookings b where p_user in (b.client_id, b.student_id)
  on conflict do nothing;
end $function$;
revoke execute on function private.snapshot_member_bookings(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.keep_member_on_bookings()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$ begin perform private.snapshot_member_bookings(old.id); return old; end $function$;

CREATE OR REPLACE FUNCTION public.delete_my_account()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $function$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.bookings b where me in (b.client_id, b.student_id)
             and (b.status in ('requested', 'accepted', 'disputed')
                  or (b.status = 'paid' and b.starts_at + make_interval(mins => round(b.hours * 60)::int) + interval '48 hours' > now()))) then
    raise exception 'You have bookings that are still open. Cancel or finish them first, then delete your account.';
  end if;
  if exists (select 1 from public.booking_series s where me in (s.client_id, s.student_id) and s.status in ('requested', 'active')) then
    raise exception 'Stop your weekly bookings first, then delete your account.';
  end if;
  perform private.snapshot_member_bookings(me);
  delete from auth.users where id = me;
end $function$;

-- Applied to production as migration 20261219152249 "keep_records_on_account_delete" (exported from supabase_migrations.schema_migrations).
-- 1) Reports pointed at archived v1 tables; point them at today's bookings and messages.
alter table public.reports drop constraint if exists reports_booking_id_fkey;
alter table public.reports drop constraint if exists reports_message_id_fkey;
update public.reports set booking_id = null where booking_id is not null and booking_id not in (select id from public.bookings);
update public.reports set message_id = null where message_id is not null and message_id not in (select id from public.thread_messages);
alter table public.reports add constraint reports_booking_id_fkey foreign key (booking_id) references public.bookings(id) on delete set null;
alter table public.reports add constraint reports_message_id_fkey foreign key (message_id) references public.thread_messages(id) on delete set null;

-- 2) Bookings, weekly series and reviews stay when one side deletes their account; that side becomes empty ("Former member").
alter table public.bookings alter column client_id drop not null, alter column student_id drop not null;
alter table public.bookings drop constraint bookings_client_id_fkey, drop constraint bookings_student_id_fkey;
alter table public.bookings add constraint bookings_client_id_fkey foreign key (client_id) references public.profiles(id) on delete set null;
alter table public.bookings add constraint bookings_student_id_fkey foreign key (student_id) references public.profiles(id) on delete set null;
alter table public.booking_series alter column client_id drop not null, alter column student_id drop not null;
alter table public.booking_series drop constraint booking_series_client_id_fkey, drop constraint booking_series_student_id_fkey;
alter table public.booking_series add constraint booking_series_client_id_fkey foreign key (client_id) references public.profiles(id) on delete set null;
alter table public.booking_series add constraint booking_series_student_id_fkey foreign key (student_id) references public.profiles(id) on delete set null;
alter table public.reviews alter column author_id drop not null;
alter table public.reviews drop constraint reviews_author_id_fkey;
alter table public.reviews add constraint reviews_author_id_fkey foreign key (author_id) references public.profiles(id) on delete set null;

-- 3) When someone deletes their account, keep who they were on each of their bookings (name, email, Stripe account)
--    so payments, refunds and disputes can still be traced.
create table if not exists private.deleted_member_bookings (
  booking_id uuid not null, role text not null check (role in ('client', 'partner')), member jsonb not null,
  deleted_at timestamptz not null default now(), primary key (booking_id, role)
);
alter table private.deleted_member_bookings enable row level security;

CREATE OR REPLACE FUNCTION private.keep_member_on_bookings()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare who jsonb;
begin
  who := jsonb_build_object('id', old.id, 'name', coalesce(nullif(old.display_name, ''), old.first_name), 'username', old.username,
    'email', (select u.email from auth.users u where u.id = old.id),
    'stripe_account', (select pa.stripe_account_id from private.payout_accounts pa where pa.user_id = old.id));
  insert into private.deleted_member_bookings (booking_id, role, member)
  select b.id, case when b.client_id = old.id then 'client' else 'partner' end, who
  from public.bookings b where old.id in (b.client_id, b.student_id)
  on conflict do nothing;
  return old;
end $function$;
revoke execute on function private.keep_member_on_bookings() from public, anon, authenticated;
drop trigger if exists profiles_keep_member_on_bookings on public.profiles;
create trigger profiles_keep_member_on_bookings before delete on public.profiles for each row execute function private.keep_member_on_bookings();

-- 4) Deleting an account is refused while sessions are still open.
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
  delete from auth.users where id = me;
end $function$;

-- Reviews from deleted accounts show as "Former member".
CREATE OR REPLACE FUNCTION public.companion_detail(p_user uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select public.companion_card(c) || jsonb_build_object('review_list', coalesce((select jsonb_agg(jsonb_build_object('rating', r.rating, 'body', r.body, 'created_at', r.created_at,
      'author', coalesce((select coalesce(nullif(p2.display_name,''), p2.first_name) from public.profiles p2 where p2.id = r.author_id), 'Former member')) order by r.created_at desc)
      from (select * from public.reviews r2 where r2.student_id = c.user_id order by r2.created_at desc limit 20) r), '[]'::jsonb),
      'can_be_paid', public.partner_can_be_paid(c.user_id))
  from public.companions c join public.profiles p on p.id = c.user_id
  where c.user_id = p_user and ((c.status = 'active' and p.student_verified_at is not null and public.partner_can_be_paid(c.user_id)) or c.user_id = auth.uid())
    and (auth.uid() is null or not public.blocked_between(auth.uid(), c.user_id));
$function$;

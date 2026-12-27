-- The owner tests booking from his own ordinary accounts too: leobaptistea@gmail.com, its "+" addresses (the same inbox) and
-- leoincompris@gmail.com. On demo barbers they see open times and clean pages, like an admin. They get no admin rights.
create or replace function private.hb_tester(p_barber uuid) returns boolean language sql stable security definer set search_path to '' as
$$ select exists (select 1 from public.barbers b where b.user_id = p_barber and b.demo) and (public.is_admin(auth.uid())
  or exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null and (u.email ~* '^leobaptistea(\+[a-z0-9._-]+)?@gmail\.com$' or lower(u.email) = 'leoincompris@gmail.com'))) $$;

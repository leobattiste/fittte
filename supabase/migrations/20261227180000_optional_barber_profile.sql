-- A bookable page can add biography, experience and specialties after publishing.
create or replace function private.hb_missing(p_user uuid) returns text[] language sql stable security definer set search_path to '' as $$
  select array_remove(array[
    case when coalesce(trim(x.full_name), '') !~ '\S+\s+\S+' then 'full_name' end,
    case when x.birthdate is null or x.birthdate > (now() - interval '18 years')::date then 'birthdate' end,
    case when regexp_replace(coalesce(x.phone, ''), '\D', '', 'g') !~ '^1?\d{10}$' then 'phone' end,
    case when coalesce(x.home_city, '') = '' then 'home' end,
    case when cardinality(p.languages) = 0 then 'languages' end,
    case when p.avatar_url is null then 'avatar' end,
    case when p.username is null then 'username' end,
    case when b.place is null then 'place' end,
    case when b.place = 'shop' and coalesce(trim(b.shop_name), '') = '' then 'shop_name' end,
    case when b.place in ('shop', 'studio') and (coalesce(trim(b.address), '') = '' or b.lat is null or coalesce(b.city, '') = '') then 'address' end,
    case when b.place = 'mobile' and (b.lat is null or coalesce(b.city, '') = '') then 'city' end,
    case when b.place = 'mobile' and b.travel_miles is null then 'travel' end,
    case when (select count(*) from public.barber_photos f where f.user_id = p_user) < 3 then 'photos' end,
    case when not exists (select 1 from public.barber_services s where s.user_id = p_user and s.active) then 'services' end,
    case when b.hours = '{}'::jsonb then 'hours' end,
    case when cardinality(b.pay_methods) = 0 then 'pay_methods' end], null)
  from public.barbers b join public.profiles p on p.id = b.user_id left join private.barber_private x on x.user_id = b.user_id where b.user_id = p_user;
$$;

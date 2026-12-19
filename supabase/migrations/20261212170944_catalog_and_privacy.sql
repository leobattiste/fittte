-- Applied to production as migration 20261212170944 "catalog_and_privacy" (exported from supabase_migrations.schema_migrations).
alter table public.services drop constraint if exists services_category_check;
alter table public.services add constraint services_category_check check (category = any (array[
  'automotive','beauty','business','companionship','design','education','errands','events','fashion','home',
  'marketing','moving','music','pets','photo','sports','tech','dev','writing','yard']));
update public.services set subcategory = 'Language instruction' where category = 'education' and subcategory = 'Language practice';

create table if not exists public.service_subcategories (category text not null, name text not null, primary key (category, name));
alter table public.service_subcategories enable row level security;
drop policy if exists "subcategories readable" on public.service_subcategories;
create policy "subcategories readable" on public.service_subcategories for select to anon, authenticated using (true);
grant select on public.service_subcategories to anon, authenticated;
truncate public.service_subcategories;
insert into public.service_subcategories (category, name) values ('automotive', 'Car washing'), ('automotive', 'Car detailing'), ('automotive', 'Basic vehicle maintenance'), ('automotive', 'Vehicle selling assistance'), ('beauty', 'Barbering'), ('beauty', 'Hair care & styling'), ('beauty', 'Braiding'), ('beauty', 'Makeup'), ('beauty', 'Nail care'), ('beauty', 'Skincare'), ('beauty', 'Eyebrow & eyelash services'), ('beauty', 'Massage therapy'), ('beauty', 'Meditation'), ('business', 'Virtual assistance'), ('business', 'Administrative assistance'), ('business', 'Data entry'), ('business', 'Research'), ('business', 'Customer support'), ('business', 'Bookkeeping'), ('business', 'Inventory management'), ('business', 'Project management'), ('companionship', 'Casual conversations'), ('companionship', 'Dining companionship'), ('companionship', 'Entertainment companionship'), ('companionship', 'Event companionship'), ('companionship', 'Gaming companionship'), ('companionship', 'Shopping companionship'), ('companionship', 'Sightseeing & exploration'), ('companionship', 'Senior companionship'), ('companionship', 'Virtual companionship'), ('companionship', 'Shared hobbies & activities'), ('design', 'Graphic design'), ('design', 'Brand identity'), ('design', 'Product design'), ('design', 'Web design'), ('design', 'UI/UX design'), ('design', 'Illustration'), ('design', 'Interior design'), ('design', 'Animation & motion design'), ('design', '3D design'), ('design', 'Arts & crafts'), ('education', 'Academic tutoring'), ('education', 'Language instruction'), ('education', 'Music instruction'), ('education', 'Art instruction'), ('education', 'Computer instruction'), ('education', 'Test preparation'), ('education', 'Public speaking'), ('education', 'College application guidance'), ('education', 'Career guidance'), ('errands', 'Grocery shopping'), ('errands', 'Personal shopping'), ('errands', 'Pickup & delivery'), ('errands', 'Personal assistance'), ('errands', 'Gift wrapping'), ('errands', 'Travel planning'), ('errands', 'General errands'), ('events', 'Event planning'), ('events', 'Event setup & cleanup'), ('events', 'Event decoration'), ('events', 'Event staffing'), ('events', 'Event hosting'), ('events', 'Food & beverage service'), ('fashion', 'Personal styling'), ('fashion', 'Wardrobe organization'), ('fashion', 'Clothing alterations'), ('fashion', 'Clothing customization'), ('fashion', 'Fashion modeling'), ('fashion', 'Clothing resale assistance'), ('home', 'House cleaning'), ('home', 'Home organization'), ('home', 'Laundry & ironing'), ('home', 'Furniture assembly'), ('home', 'House sitting'), ('home', 'Cooking & meal preparation'), ('home', 'Household maintenance'), ('marketing', 'Social media management'), ('marketing', 'Content creation'), ('marketing', 'Digital marketing'), ('marketing', 'Email marketing'), ('marketing', 'Digital advertising'), ('marketing', 'Search engine optimization'), ('marketing', 'Community management'), ('marketing', 'Marketing strategy'), ('moving', 'Moving assistance'), ('moving', 'Packing & unpacking'), ('moving', 'Loading & unloading'), ('moving', 'Furniture moving'), ('moving', 'Storage organization'), ('music', 'DJ services'), ('music', 'Musical performances'), ('music', 'Music production'), ('music', 'Songwriting'), ('music', 'Audio production & editing'), ('music', 'Voice acting'), ('music', 'Acting'), ('music', 'Dance performances'), ('pets', 'Dog walking'), ('pets', 'Pet sitting'), ('pets', 'Pet grooming'), ('pets', 'Pet training'), ('pets', 'Pet transportation'), ('photo', 'Portrait photography'), ('photo', 'Event photography'), ('photo', 'Product photography'), ('photo', 'Commercial photography'), ('photo', 'Photo editing'), ('photo', 'Videography'), ('photo', 'Video editing'), ('sports', 'Personal training'), ('sports', 'Sports coaching'), ('sports', 'Workout companionship'), ('sports', 'Yoga'), ('sports', 'Pilates'), ('sports', 'Swimming instruction'), ('sports', 'Dance instruction'), ('tech', 'Computer support'), ('tech', 'Mobile device support'), ('tech', 'Network & Wi-Fi setup'), ('tech', 'Smart home setup'), ('tech', 'Software support'), ('tech', 'Data backup & recovery'), ('dev', 'Website development'), ('dev', 'App development'), ('dev', 'Software development'), ('dev', 'No-code development'), ('dev', 'E-commerce development'), ('dev', 'Website maintenance'), ('dev', 'Software testing'), ('dev', 'Automation'), ('dev', 'Data analysis'), ('writing', 'Content writing'), ('writing', 'Copywriting'), ('writing', 'Creative writing'), ('writing', 'Technical writing'), ('writing', 'Editing & proofreading'), ('writing', 'Resume & cover letter writing'), ('writing', 'Translation'), ('writing', 'Interpretation'), ('writing', 'Transcription'), ('yard', 'Lawn care'), ('yard', 'Gardening'), ('yard', 'Landscaping'), ('yard', 'Yard cleanup'), ('yard', 'Pressure washing'), ('yard', 'Outdoor maintenance');

create or replace function public.is_listed_sub(p_category text, p_sub text) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.service_subcategories s where s.category = p_category and s.name = p_sub);
$$;

drop policy if exists services_insert on public.services;
drop policy if exists services_update on public.services;
create policy services_insert on public.services for insert to authenticated with check (
  student_id = auth.uid() and public.is_student(auth.uid()) and status = any (array['draft','review','active','paused'])
  and (status <> 'active' or public.is_listed_sub(category, subcategory)));
create policy services_update on public.services for update to authenticated using (student_id = auth.uid()) with check (
  student_id = auth.uid() and status = any (array['draft','review','active','paused'])
  and (status <> 'active' or public.is_listed_sub(category, subcategory)));

alter table public.services add column if not exists certified boolean;
alter table public.services add column if not exists credential text check (char_length(credential) <= 100);

alter table public.profiles add column if not exists is_private boolean not null default false;
grant update (is_private) on public.profiles to authenticated;

create or replace function public.can_see_private(p_viewer uuid, p_owner uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select p_viewer = p_owner
    or not coalesce((select is_private from public.profiles where id = p_owner), false)
    or (p_viewer is not null and (
      exists (select 1 from public.threads t where (t.user_a = p_viewer and t.user_b = p_owner) or (t.user_a = p_owner and t.user_b = p_viewer))
      or exists (select 1 from public.service_bookings b where (b.client_id = p_viewer and b.student_id = p_owner) or (b.client_id = p_owner and b.student_id = p_viewer))));
$$;

create or replace function public.service_card(s public.services) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'student_id', s.student_id, 'slug', s.slug, 'category', s.category, 'subcategory', s.subcategory, 'title', s.title,
    'description', s.description, 'delivery', to_jsonb(s.delivery), 'pricing', s.pricing, 'price_cents', s.price_cents, 'city', s.city, 'state', s.state,
    'radius_miles', s.radius_miles, 'lat', s.lat, 'lng', s.lng, 'availability', s.availability, 'status', s.status, 'created_at', s.created_at,
    'certified', s.certified, 'credential', s.credential,
    'student', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.first_name), 'username', p.username, 'avatar_url', p.avatar_url,
        'college', case when public.can_see_private(auth.uid(), p.id) then p.college end, 'major', case when public.can_see_private(auth.uid(), p.id) then p.major end,
        'languages', case when public.can_see_private(auth.uid(), p.id) then to_jsonb(p.languages) else '[]'::jsonb end, 'joined', p.created_at) from public.profiles p where p.id = s.student_id),
    'rating', (select round(avg(r.rating)::numeric, 1) from public.service_reviews r where r.student_id = s.student_id),
    'reviews', (select count(*) from public.service_reviews r where r.student_id = s.student_id),
    'jobs', (select count(*) from public.service_bookings b where b.student_id = s.student_id and b.status = 'completed'));
$$;

create or replace function public.public_profile(p_username text) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id',p.id,'name',coalesce(nullif(p.display_name,''),p.first_name),'username',p.username,'bio',p.bio,
    'avatar_url',p.avatar_url,'verified',p.student_verified_at is not null,'joined',p.created_at,'allow_requests',p.allow_requests,
    'private', p.is_private, 'limited', not v.ok,
    'college', case when v.ok then p.college end, 'major', case when v.ok then p.major end, 'degree', case when v.ok then p.degree end,
    'academic_year', case when v.ok then p.academic_year end, 'grad_year', case when v.ok then p.grad_year end,
    'city', case when v.ok then p.city end, 'state', case when v.ok then p.state end, 'career', case when v.ok then p.career end,
    'interests', '[]'::jsonb, 'languages', case when v.ok then to_jsonb(p.languages) else '[]'::jsonb end, 'links', case when v.ok then p.links else '{}'::jsonb end,
    'followers',(select count(*) from public.follows f where f.followee_id=p.id),
    'following',(select count(*) from public.follows f where f.follower_id=p.id),
    'i_follow',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=p.id))
  from public.profiles p, lateral (select public.can_see_private(auth.uid(), p.id) ok) v
  where (p.username=lower(p_username) or p.id::text=p_username) and (auth.uid() is null or not public.blocked_between(auth.uid(),p.id));
$$;

drop policy if exists "gallery visible" on public.profile_photos;
create policy "gallery visible" on public.profile_photos for select to anon, authenticated
  using ((auth.uid() is null or not public.blocked_between(auth.uid(), user_id)) and public.can_see_private(auth.uid(), user_id));

create or replace function public.my_account() returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), trim(p.first_name || ' ' || p.last_initial)), 'username', p.username,
    'bio', p.bio, 'avatar_url', p.avatar_url, 'college', p.college, 'school_email', p.school_email,
    'major', p.major, 'degree', p.degree, 'academic_year', p.academic_year, 'grad_year', p.grad_year, 'city', p.city, 'state', p.state,
    'career', p.career, 'interests', to_jsonb(p.interests), 'languages', to_jsonb(p.languages), 'links', p.links,
    'student', p.student_verified_at is not null, 'allow_requests', p.allow_requests, 'is_private', p.is_private, 'is_admin', p.is_admin,
    'notification_prefs', p.notification_prefs,
    'unread_notifications', (select count(*) from notifications n where n.user_id = p.id and n.read_at is null),
    'following_ids', coalesce((select jsonb_agg(f.followee_id) from follows f where f.follower_id = p.id), '[]'),
    'blocked', coalesce((select jsonb_agg(b.blocked_id) from blocks b where b.blocker_id = p.id), '[]'),
    'payouts', (select jsonb_build_object('connected', true, 'enabled', pa.charges_enabled) from private.payout_accounts pa where pa.user_id = p.id),
    'pending_code_email', (select sc.email from private.school_codes sc where sc.user_id = p.id and sc.expires_at > now()),
    'test_billing', (select test_billing from app_settings))
  from profiles p where p.id = auth.uid();
$$;

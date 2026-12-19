-- Applied to production as migration 20261218193216 "harden_functions_and_speed_up_policies" (exported from supabase_migrations.schema_migrations).

-- 1) Signed-out visitors can't call signed-in-only functions
revoke execute on function public.my_bookings() from anon, public;
revoke execute on function public.request_companion_booking(uuid,text,text,timestamptz,numeric,text,text,boolean) from anon, public;
revoke execute on function public.respond_companion_booking(uuid,text) from anon, public;
revoke execute on function public.leave_review(uuid,integer,text) from anon, public;
revoke execute on function public.save_companion(jsonb,text[]) from anon, public;
revoke execute on function public.set_companion_status(text) from anon, public;
revoke execute on function public.stop_series(uuid) from anon, public;
grant execute on function public.my_bookings() to authenticated;
grant execute on function public.request_companion_booking(uuid,text,text,timestamptz,numeric,text,text,boolean) to authenticated;
grant execute on function public.respond_companion_booking(uuid,text) to authenticated;
grant execute on function public.leave_review(uuid,integer,text) to authenticated;
grant execute on function public.save_companion(jsonb,text[]) to authenticated;
grant execute on function public.set_companion_status(text) to authenticated;
grant execute on function public.stop_series(uuid) to authenticated;

-- 2) Faster RLS: evaluate auth.uid() once per query
alter policy "own series" on public.booking_series using (((select auth.uid()) = client_id) or ((select auth.uid()) = student_id));
alter policy "own bookings" on public.bookings using (((select auth.uid()) = client_id) or ((select auth.uid()) = student_id));
alter policy "own activities" on public.companion_activities using (user_id = (select auth.uid()));
alter policy "own companion" on public.companions using (user_id = (select auth.uid()));
alter policy "bookmarks own" on public.post_bookmarks using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "likes own" on public.post_likes using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "comment add" on public.post_comments with check ((user_id = (select auth.uid())) and not exists (select 1 from public.posts p where p.id = post_comments.post_id and public.blocked_between((select auth.uid()), p.author_id)));
alter policy "comment delete" on public.post_comments using ((user_id = (select auth.uid())) or exists (select 1 from public.posts p where p.id = post_comments.post_id and p.author_id = (select auth.uid())));
alter policy "comments visible" on public.post_comments using (((select auth.uid()) is null) or not public.blocked_between((select auth.uid()), user_id));
alter policy "own post delete" on public.posts using (author_id = (select auth.uid()));
alter policy "own post edit" on public.posts using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
alter policy "partners post" on public.posts with check ((author_id = (select auth.uid())) and public.is_student((select auth.uid())) and (array_to_string(photos, ' ') ~ '^https://\S+( https://\S+)*$'));
alter policy "posts visible" on public.posts using (((select auth.uid()) is null) or not public.blocked_between((select auth.uid()), author_id));
alter policy "gallery own add" on public.profile_photos with check ((user_id = (select auth.uid())) and ((select count(*) from public.profile_photos x where x.user_id = (select auth.uid())) < 60));
alter policy "gallery own edit" on public.profile_photos using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "gallery own remove" on public.profile_photos using (user_id = (select auth.uid()));
alter policy "gallery visible" on public.profile_photos using ((((select auth.uid()) is null) or not public.blocked_between((select auth.uid()), user_id)) and public.can_see_private((select auth.uid()), user_id));

-- 3) Indexes for live tables' foreign keys
create index if not exists blocks_blocked_id_idx on public.blocks(blocked_id);
create index if not exists booking_series_activity_idx on public.booking_series(activity);
create index if not exists booking_series_client_id_idx on public.booking_series(client_id);
create index if not exists booking_series_student_id_idx on public.booking_series(student_id);
create index if not exists bookings_activity_idx on public.bookings(activity);
create index if not exists companion_activities_activity_idx on public.companion_activities(activity);
create index if not exists notifications_actor_id_idx on public.notifications(actor_id);
create index if not exists notifications_thread_id_idx on public.notifications(thread_id);
create index if not exists post_comments_user_id_idx on public.post_comments(user_id);
create index if not exists post_likes_user_id_idx on public.post_likes(user_id);
create index if not exists reports_booking_id_idx on public.reports(booking_id);
create index if not exists reports_message_id_idx on public.reports(message_id);
create index if not exists reports_reporter_id_idx on public.reports(reporter_id);
create index if not exists reports_subject_id_idx on public.reports(subject_id);
create index if not exists reviews_author_id_idx on public.reviews(author_id);
create index if not exists reviews_student_id_idx on public.reviews(student_id);
create index if not exists thread_message_reactions_user_id_idx on public.thread_message_reactions(user_id);
create index if not exists thread_messages_sender_id_idx on public.thread_messages(sender_id);
create index if not exists threads_requested_by_idx on public.threads(requested_by);
create index if not exists threads_user_b_idx on public.threads(user_b);

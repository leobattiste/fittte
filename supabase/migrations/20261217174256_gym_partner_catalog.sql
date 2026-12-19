-- Applied to production as migration 20261217174256 "gym_partner_catalog" (exported from supabase_migrations.schema_migrations).
insert into public.activities (category, name, flagged) values ('cardio', 'Cardio machines', false), ('cardio', 'Cycling & spin', false), ('cardio', 'Rowing', false), ('cardio', 'Running & jogging', false), ('cardio', 'Walking', false), ('classes', 'Group fitness classes', false), ('classes', 'Pilates', false), ('classes', 'Stretching & mobility', false), ('classes', 'Yoga', false), ('gym', 'Bodybuilding', false), ('gym', 'Calisthenics', false), ('gym', 'Full-body workouts', false), ('gym', 'HIIT & circuits', false), ('gym', 'Leg day', false), ('gym', 'Olympic lifting', true), ('gym', 'Powerlifting', true), ('gym', 'Spotting', true), ('gym', 'Strength training', false), ('gym', 'Upper-body workouts', false), ('accountability', 'Accountability check-ins', false), ('accountability', 'First-time gym buddy', false), ('accountability', 'Workout planning', false), ('sports', 'Basketball', false), ('sports', 'Boxing & kickboxing', true), ('sports', 'Climbing & bouldering', true), ('sports', 'Hiking', false), ('sports', 'Pickleball', false), ('sports', 'Soccer', false), ('sports', 'Swimming laps', true), ('sports', 'Tennis', false), ('sports', 'Volleyball', false)
on conflict (name) do update set category = excluded.category, flagged = excluded.flagged;

insert into public.companion_activities (user_id, activity)
select ca.user_id, m.new from public.companion_activities ca
join (values ('Gym workouts','Full-body workouts'), ('Fitness accountability','Accountability check-ins'), ('Group fitness classes','Group fitness classes'),
  ('Yoga & stretching','Yoga'), ('Running & jogging','Running & jogging'), ('Dancing','Group fitness classes'), ('Recreational sports','Basketball'),
  ('Hiking & nature walks','Hiking'), ('Cycling','Cycling & spin')) m(old, new) on m.old = ca.activity
on conflict do nothing;

create temp table keep_activities (name text primary key);
insert into keep_activities (name) values ('Cardio machines'), ('Cycling & spin'), ('Rowing'), ('Running & jogging'), ('Walking'), ('Group fitness classes'), ('Pilates'), ('Stretching & mobility'), ('Yoga'), ('Bodybuilding'), ('Calisthenics'), ('Full-body workouts'), ('HIIT & circuits'), ('Leg day'), ('Olympic lifting'), ('Powerlifting'), ('Spotting'), ('Strength training'), ('Upper-body workouts'), ('Accountability check-ins'), ('First-time gym buddy'), ('Workout planning'), ('Basketball'), ('Boxing & kickboxing'), ('Climbing & bouldering'), ('Hiking'), ('Pickleball'), ('Soccer'), ('Swimming laps'), ('Tennis'), ('Volleyball');

delete from public.companion_activities where activity not in (select name from keep_activities);
update public.profiles set interests = coalesce((select array_agg(i) from unnest(interests) i where i in (select name from keep_activities)), '{}')
where interests is not null and cardinality(interests) > 0;
delete from public.activities where name not in (select name from keep_activities);

alter table public.profiles drop constraint if exists profiles_username_not_reserved;
alter table public.profiles add constraint profiles_username_not_reserved check (username is null or username not in
  ('admin','api','bookings','dashboard','explore','help','legal','messages','notifications','partners','profile','reset-password','sentry-tunnel','service','sign-in','students','u','welcome','settings','about','s','search')) not valid;

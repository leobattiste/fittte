-- Applied to production as migration 20261217183756 "fitness_catalog" (exported from supabase_migrations.schema_migrations).
insert into public.activities (category, name, flagged) values
('strength','Weightlifting',true),('strength','Bodybuilding',false),('strength','Powerlifting',true),('strength','Calisthenics',false),('strength','Resistance training',false),('strength','Kettlebell training',false),
('cardio','Running',false),('cardio','Jogging',false),('cardio','Walking',false),('cardio','Cycling',false),('cardio','Indoor cycling',false),('cardio','Jump rope',false),('cardio','Rowing',false),('cardio','Stair climbing',false),
('functional','CrossFit-style workouts',true),('functional','Circuit training',false),('functional','High-intensity interval training (HIIT)',false),('functional','Boot camp workouts',false),('functional','Bodyweight training',false),('functional','Athletic conditioning',false),
('yoga-pilates','Yoga',false),('yoga-pilates','Pilates',false),('yoga-pilates','Barre',false),('yoga-pilates','Mat exercises',false),('yoga-pilates','Balance exercises',false),
('mobility','Stretching',false),('mobility','Mobility exercises',false),('mobility','Foam rolling',false),('mobility','Active recovery',false),
('outdoor','Hiking',false),('outdoor','Trail running',true),('outdoor','Outdoor workouts',false),('outdoor','Rucking',false),('outdoor','Mountain biking',true),('outdoor','Outdoor calisthenics',false),
('aquatic','Swimming',true),('aquatic','Water aerobics',false),('aquatic','Aqua jogging',true),('aquatic','Paddleboarding',true),('aquatic','Kayaking',true),
('combat','Boxing',true),('combat','Kickboxing',true),('combat','Martial arts',true),('combat','Muay Thai',true),('combat','Shadowboxing',false),('combat','Non-contact drills',false),
('sports','Basketball',false),('sports','Soccer',false),('sports','Tennis',false),('sports','Pickleball',false),('sports','Volleyball',false),('sports','Racquetball',false),('sports','Badminton',false),('sports','Golf',false),('sports','Rock climbing',true),
('dance','Zumba',false),('dance','Dance workouts',false),('dance','Aerobic dance',false),('dance','Step aerobics',false),
('general','Gym workouts',false),('general','Beginner workouts',false),('general','Full-body workouts',false),('general','Low-impact workouts',false),('general','Home workouts',false)
on conflict (name) do update set category = excluded.category, flagged = excluded.flagged;

create temp table act_map (old text primary key, new text);
insert into act_map values
('Cardio machines','Stair climbing'),('Cycling & spin','Indoor cycling'),('Rowing','Rowing'),('Running & jogging','Running'),('Walking','Walking'),
('Group fitness classes','Boot camp workouts'),('Pilates','Pilates'),('Stretching & mobility','Stretching'),('Yoga','Yoga'),('Bodybuilding','Bodybuilding'),
('Calisthenics','Calisthenics'),('Full-body workouts','Full-body workouts'),('HIIT & circuits','High-intensity interval training (HIIT)'),('Leg day','Weightlifting'),
('Olympic lifting','Weightlifting'),('Powerlifting','Powerlifting'),('Spotting','Weightlifting'),('Strength training','Resistance training'),('Upper-body workouts','Weightlifting'),
('Accountability check-ins','Gym workouts'),('First-time gym buddy','Beginner workouts'),('Workout planning','Gym workouts'),('Basketball','Basketball'),
('Boxing & kickboxing','Boxing'),('Climbing & bouldering','Rock climbing'),('Hiking','Hiking'),('Pickleball','Pickleball'),('Soccer','Soccer'),
('Swimming laps','Swimming'),('Tennis','Tennis'),('Volleyball','Volleyball');
insert into public.companion_activities (user_id, activity) select ca.user_id, m.new from public.companion_activities ca join act_map m on m.old = ca.activity on conflict do nothing;
update public.profiles set interests = coalesce((select array_agg(distinct coalesce(m.new, i)) from unnest(interests) i left join act_map m on m.old = i), '{}') where interests is not null and cardinality(interests) > 0;
delete from public.companion_activities where activity in (select old from act_map where old <> new);
delete from public.activities where name in (select old from act_map where old <> new);

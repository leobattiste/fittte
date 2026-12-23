/**
 * fittte catalog: 12 categories and their activities, all predefined (no custom ones).
 * Partners pick activities from up to 3 categories; everyone picks favorite activities from the same list.
 * Partners exercise alongside you. They aren't trainers, coaches or caregivers and give no instruction, rehab or medical advice.
 */
export interface ActivityCategory { slug: string; name: string; activities: string[] }

export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  { slug: "adaptive", name: "Adaptive training", activities: ["Adaptive sports", "Assisted exercise", "Low-impact training", "Seated exercise", "Wheelchair exercise"] },
  { slug: "aquatic", name: "Aquatics", activities: ["Aquatic resistance training", "Paddleboarding", "Surfing", "Swimming", "Water aerobics"] },
  { slug: "athletic", name: "Athletic performance", activities: ["Agility training", "Endurance training", "Explosive training", "Plyometrics", "Speed training", "Sports conditioning"] },
  { slug: "cardio", name: "Cardio", activities: ["Cycling", "Jogging", "Jump rope", "Rowing", "Running", "Stair climbing", "Walking"] },
  { slug: "combat", name: "Combat sports", activities: ["Boxing", "Brazilian jiu-jitsu", "Karate", "Kickboxing", "Mixed martial arts", "Muay Thai", "Taekwondo", "Wrestling"] },
  { slug: "dance", name: "Dance", activities: ["Aerobic dance", "Hip-hop dance", "Pole dancing", "Step aerobics", "Zumba"] },
  { slug: "mobility", name: "Flexibility & mobility", activities: ["Balance training", "Barre", "Mobility training", "Pilates", "Stretching", "Yoga"] },
  { slug: "functional", name: "Functional training", activities: ["Boot camp", "Circuit training", "CrossFit", "HIIT", "HYROX", "Kettlebell training", "Suspension training"] },
  { slug: "outdoor", name: "Outdoor activities", activities: ["Hiking", "Mountain biking", "Obstacle course training", "Rock climbing", "Rucking", "Trail running"] },
  { slug: "recovery", name: "Recovery & wellness", activities: ["Active recovery", "Breathwork", "Foam rolling", "Meditation", "Restorative yoga"] },
  { slug: "sports", name: "Recreational sports", activities: ["Badminton", "Basketball", "Flag football", "Golf", "Pickleball", "Racquetball", "Soccer", "Tennis", "Volleyball"] },
  { slug: "strength", name: "Strength training", activities: ["Bodybuilding", "Calisthenics", "Olympic weightlifting", "Powerlifting", "Resistance training", "Strongman training", "Weightlifting"] },
];

/** Partners can offer activities from at most this many categories. */
export const MAX_CATEGORIES = 3;

/** Higher-injury-risk activities. Clients and partners see a safety note before booking or offering them. */
export const FLAGGED_ACTIVITIES = new Set<string>(["Surfing", "Swimming", "Paddleboarding", "Plyometrics", "Explosive training", "Boxing", "Brazilian jiu-jitsu", "Karate", "Kickboxing", "Mixed martial arts", "Muay Thai", "Taekwondo", "Wrestling", "Pole dancing", "CrossFit", "HYROX", "Mountain biking", "Obstacle course training", "Rock climbing", "Trail running", "Olympic weightlifting", "Powerlifting", "Strongman training", "Assisted exercise", "Wheelchair exercise"]);

export const LANGUAGES: string[] = ["American Sign Language", "Amharic", "Arabic", "Bengali", "Cantonese", "Dutch", "English", "French", "German", "Greek", "Gujarati", "Haitian Creole", "Hebrew", "Hindi", "Igbo", "Indonesian", "Italian", "Jamaican Patois", "Japanese", "Korean", "Mandarin", "Nepali", "Persian", "Polish", "Portuguese", "Punjabi", "Russian", "Somali", "Spanish", "Swahili", "Tagalog", "Tamil", "Telugu", "Thai", "Turkish", "Ukrainian", "Urdu", "Vietnamese", "Yoruba"];

export type Method = "in_person" | "video" | "audio";
/** Sessions are in person only. Video and audio stay in the type for old data but are never offered. */
export const METHODS: { value: Method; label: string }[] = [{ value: "in_person", label: "In person" }];
export const METHOD_LABEL: Record<Method, string> = { in_person: "In person", video: "Video call", audio: "Audio call" };

export const categoryOf = (slug: string) => ACTIVITY_CATEGORIES.find((c) => c.slug === slug);
export const ALL_ACTIVITIES = ACTIVITY_CATEGORIES.flatMap((c) => c.activities);

export const RULES = [
  "Partners exercise alongside you. They aren't trainers or coaches and don't give instruction, rehab, medical or diet advice.",
  "Train within your limits. Warm up, use safety bars and collars, and stop if anything hurts.",
  "Strictly platonic. No romantic or sexual activity of any kind.",
  "Meet at a gym, studio, park or other public place.",
  "Book and pay in the app. Gym, class, court and rental fees are each person's own.",
];
export const SAFETY_WARNING = "This activity carries a higher risk of injury. Warm up first, go at your own pace, use protective gear and life jackets where needed, and stop if anything hurts. Your partner is a training buddy, not a certified trainer, coach or lifeguard.";

/* Partner traits: they describe the partner, not the activity, and power the Partners filters. */
export type Experience = "beginner" | "intermediate" | "advanced";
export type Goal = "muscle" | "weight_loss" | "endurance" | "health" | "strength";
export type Intensity = "low" | "moderate" | "high";
export type Environment = "gym" | "outdoors" | "home" | "studio";
export type Gender = "male" | "female";
export type TimeOfDay = "morning" | "afternoon" | "evening";
export const EXPERIENCE: { value: Experience; label: string }[] = [{ value: "beginner", label: "Beginner" }, { value: "intermediate", label: "Intermediate" }, { value: "advanced", label: "Advanced" }];
export const GOALS: { value: Goal; label: string }[] = [{ value: "muscle", label: "Muscle building" }, { value: "weight_loss", label: "Weight loss" }, { value: "endurance", label: "Endurance" }, { value: "health", label: "General health" }, { value: "strength", label: "Strength" }];
export const INTENSITY: { value: Intensity; label: string }[] = [{ value: "low", label: "Low" }, { value: "moderate", label: "Moderate" }, { value: "high", label: "High" }];
export const ENVIRONMENTS: { value: Environment; label: string }[] = [{ value: "gym", label: "Gym" }, { value: "outdoors", label: "Outdoors" }, { value: "home", label: "Home" }, { value: "studio", label: "Fitness studio" }];
export const GENDERS: { value: Gender; label: string }[] = [{ value: "male", label: "Male" }, { value: "female", label: "Female" }];
export const TIMES: { value: TimeOfDay; label: string; from: number; to: number }[] = [
  { value: "morning", label: "Morning", from: 5, to: 12 }, { value: "afternoon", label: "Afternoon", from: 12, to: 17 }, { value: "evening", label: "Evening", from: 17, to: 24 },
];
export const labelOf = <T extends string>(list: { value: T; label: string }[], v: T | null | undefined) => list.find((x) => x.value === v)?.label ?? null;

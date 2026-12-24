import Link from "next/link";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  WheelchairIcon, SwimmingIcon, WorkoutBattleRopesIcon, WorkoutRunIcon, BoxingGloveIcon, MusicNote01Icon,
  WorkoutStretchingIcon, WorkoutSquatsIcon, HikingIcon, Leaf01Icon, BasketballIcon, Dumbbell01Icon,
} from "@hugeicons/core-free-icons";
import { NavBar } from "@/components/ui";
import { ACTIVITY_CATEGORIES } from "@/lib/companions-catalog";

export const metadata = { title: "Categories | fittte", description: "Every kind of workout you can book a fitness partner for, from adaptive training to strength." };

const INFO: Record<string, { icon: IconSvgElement; text: string }> = {
  adaptive: { icon: WheelchairIcon, text: "Seated, wheelchair and low-impact workouts with a patient, supportive partner." },
  aquatic: { icon: SwimmingIcon, text: "Laps, water aerobics, surfing and paddleboarding with a buddy." },
  athletic: { icon: WorkoutBattleRopesIcon, text: "Speed, agility, plyometrics and conditioning to train like an athlete." },
  cardio: { icon: WorkoutRunIcon, text: "Runs, walks, rides and rowing with someone who matches your pace." },
  combat: { icon: BoxingGloveIcon, text: "Boxing, jiu-jitsu, karate and more. Drills and sparring only if you both agree." },
  dance: { icon: MusicNote01Icon, text: "Zumba, hip-hop, pole and step sessions that don't feel like a workout." },
  mobility: { icon: WorkoutStretchingIcon, text: "Yoga, Pilates, barre and stretching to move better together." },
  functional: { icon: WorkoutSquatsIcon, text: "HIIT, CrossFit, HYROX, circuits and boot camps for all-round fitness." },
  outdoor: { icon: HikingIcon, text: "Hikes, trail runs, climbing and obstacle courses in the fresh air." },
  recovery: { icon: Leaf01Icon, text: "Easy days: breathwork, meditation, foam rolling and restorative yoga." },
  sports: { icon: BasketballIcon, text: "Find someone to play: basketball, tennis, pickleball, golf and more." },
  strength: { icon: Dumbbell01Icon, text: "Lift with someone: bodybuilding, powerlifting, Olympic lifts and strongman." },
};

/** Every category, A–Z, with an icon, a short description and a link to matching partners. */
export default function Categories() {
  const list = [...ACTIVITY_CATEGORIES].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto w-full max-w-[680px] pb-10">
      <NavBar title="Categories" />
      <p className="px-4 text-body text-muted">Pick a category to find partners for it.</p>
      <ul className="mx-4 mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
        {list.map((c) => {
          const info = INFO[c.slug];
          return (
            <li key={c.slug}>
              <Link href={`/partners?c=${c.slug}`} className="pressable flex h-full flex-col card p-4">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-chip">
                  {info && <HugeiconsIcon icon={info.icon} size={24} strokeWidth={1.6} />}
                </span>
                <span className="mt-3 block text-body font-semibold">{c.name}</span>
                <span className="mt-1 block text-subhead text-muted">{info?.text}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

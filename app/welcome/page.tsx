"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Compass, HandHelping, MessageCircle } from "@/components/hi";
import { useApp } from "@/lib/store";
import { Button } from "@/components/ui";

export default function Welcome() {
  const { finishOnboarding } = useApp();
  const router = useRouter();
  const go = (to: string) => { finishOnboarding(); router.replace(to); };

  return (
    <div className="flex min-h-[100dvh] flex-col px-7 pb-[calc(24px+var(--safe-bottom))] pt-[calc(40px+var(--safe-top))]">
      <div className="text-[20px] leading-none" style={{ fontFamily: "'Vampiro One', system-ui" }}>fittte</div>

      <h1 className="mt-16 text-largetitle font-bold">Rent a fitness partner.</h1>
      <p className="mt-4 text-body text-charcoal-60">
        Work out with a fitness partner: strength, cardio, yoga, sports, dance, combat, outdoor, recovery and adaptive training. Partners earn money on their own schedule.
      </p>

      <ul className="mt-9 flex flex-col gap-2.5">
        {[
          { Icon: Compass, t: "Hire", d: "Find a fitness partner and book in the app." },
          { Icon: HandHelping, t: "Work", d: "Set up your profile, pick your activities and get paid." },
          { Icon: MessageCircle, t: "Talk", d: "Message before and after a booking to agree on the details." },
        ].map(({ Icon, t, d }) => (
          <li key={t} className="flex gap-4 rounded-[20px] border border-line p-4">
            <Icon className="mt-0.5 h-6 w-6 shrink-0 text-forest" />
            <div>
              <div className="text-headline font-semibold">{t}</div>
              <div className="text-subhead text-charcoal-60">{d}</div>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex-1 lg:hidden" />
      <p className="mt-8 text-center lg:mt-10 lg:text-left text-footnote text-charcoal-60">
        Partners train with you; they aren&apos;t personal trainers. <Link href="/legal/guidelines" className="text-forest underline underline-offset-2">Community rules</Link>
      </p>
      <div className="mt-4 grid gap-2.5 lg:max-w-[380px]">
        <Button onClick={() => go("/partners")}>I want to hire</Button>
        <Button variant="tinted" onClick={() => go("/dashboard?tab=companion")}>I want to work</Button>
        <button onClick={() => go("/sign-in")} className="h-[46px] text-body font-normal text-forest">I already have an account</button>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useApp } from "@/lib/store";
import { partnerCta } from "@/lib/links";
import { Hero04 } from "@/components/ui/hero-04";
import { ScrollCarousel } from "@/components/ui/scroll-carousel";
import { FeatureUIRow, ServicesVisual, MessagesVisual, PostsVisual, VisualPanel, PartnerJourneyVisual, ClientJourneyVisual } from "@/components/ui/feature-ui-row";
import { Plus } from "@/components/hi";
import { linkButton } from "@/components/ui";
import { ACTIVITY_CATEGORIES } from "@/lib/companions-catalog";

const photo = "https://images.pexels.com/photos/6456303/pexels-photo-6456303.jpeg?auto=compress&cs=tinysrgb&w=1600";
const wrap = "mx-auto w-full max-w-[1200px] lg:max-w-none px-5 sm:px-8 lg:px-12";
const button = "pressable inline-flex min-h-[50px] items-center justify-center rounded-full bg-ink px-6 text-body font-normal text-paper disabled:opacity-60";
const heading = "text-[35px] md:text-[45px] font-semibold leading-[1.1] tracking-[-0.04em]";
const features = [
  { name: "Partners", visual: <ServicesVisual />, description: "Browse partners across 12 categories, from strength and cardio to dance, combat sports and recovery. Compare rates, availability and reviews, then book by the hour." },
  { name: "Posts", visual: <PostsVisual />, description: "See partners in action. Partners share workout photos you can like, comment on and save, so you get a feel for someone before you book." },
  { name: "Messages", visual: <MessagesVisual />, description: "Talk with your partner before and after you book: agree on the place, the time and the plan, and keep everything in one place." },
];
const useCases = ACTIVITY_CATEGORIES.map((c) => [c.name, c.activities.slice(0, 4).join(", ") + (c.activities.length > 4 ? " and more." : ".")]);
const journeys = [
  { name: "For partners", steps: [
    ["Apply and join", "Fill in your partner profile and pay a one-time $39 fee, then connect payouts. Add an optional ID check for a verified badge."],
    ["Set up your profile", "Pick up to 3 categories, your activities, your hourly rate and when you're free."],
    ["Get booked and paid", "Accept requests, meet in person and get paid to your bank. No booking fees."],
  ] },
  { name: "For clients", steps: [
    ["Find a partner", "Browse by category, location, experience, intensity, availability and reviews."],
    ["Book and pay", "Pick an activity, a time and how many hours. You pay in the app when your partner accepts."],
    ["Review", "Mark the session complete and leave a review to help others."],
  ] },
];
const faqs = [
  ["What is fittte?", "A marketplace for fitness partners. Book a partner to lift, run, play, dance or recover with you, always in person."],
  ["Who can be a partner?", "Anyone 18 or older who completes the partner application and pays a one-time $39 fee. The ID check is optional and earns a verified badge."],
  ["What can I book a partner for?", "76 activities across 12 categories, from adaptive training and aquatics to recreational sports and strength training."],
  ["Are partners personal trainers?", "No. Partners exercise alongside you and keep you going. They don't coach, give instruction or rehab, or give medical or diet advice."],
  ["What isn't allowed?", "Anything romantic, sexual or illegal, coaching or medical advice presented as professional, and meeting anywhere other than a gym, studio, park or other public place."],
  ["How does payment work?", "Partners charge by the hour, paid in the app through Stripe when your partner accepts. The payment goes straight to your partner. No booking fees."],
  ["Can I cancel?", "Yes, before it starts. If you've already paid, you're refunded in full. After it starts, report any problem from the booking."],
  ["When does it launch?", "We haven't announced a launch date. Join the launch list and we'll email you when booking opens."],
];

export function Landing({ launched = false, appStore = null }: { launched?: boolean; appStore?: string | null }) {
  const { signedIn, finishOnboarding, me } = useApp();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [feedback, setFeedback] = useState("");
  const [invalid, setInvalid] = useState(false);
  const start = signedIn ? "/dashboard" : "/sign-in?mode=up";
  const enter = () => finishOnboarding();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "loading") return;
    setInvalid(false);
    setFeedback("");
    setState("loading");
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        setInvalid(response.status === 400);
        setFeedback(result?.error || "We couldn't save your email. Please try again.");
        setState("error");
        return;
      }
      setState("success");
      setFeedback("You're on the list. We'll email you when booking opens.");
    } catch {
      setState("error");
      setFeedback("We couldn't save your email. Please check your connection and try again.");
    }
  }

  const footerLinks: { title: string; links: [string, string][] }[] = [
    { title: "fittte", links: [["How it works", "/#how-it-works"], ["Find a partner", "/partners"], [signedIn && !me.partner ? partnerCta(me) : "Become a partner", start], [signedIn ? "Open app" : "Sign in", signedIn ? "/partners" : "/sign-in"]] },
    { title: "Support", links: [["Help", "/help"], ["Guidelines", "/legal/guidelines"]] },
    { title: "Legal", links: [["Terms", "/legal/terms"], ["Privacy", "/legal/privacy"]] },
  ];
  return (
    <div className="min-h-[100dvh] bg-paper text-ink">
      
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-paper focus:p-3">Skip to content</a>
      <header className="sticky top-0 z-40 pt-[var(--safe-top)]"><div className="header-fade" aria-hidden />
        <div className={wrap + " relative flex min-h-[72px] items-center justify-between gap-3"}>
          <Link href="/" aria-label="fittte home" className="-my-3 shrink-0 py-3 text-[20px] leading-none" style={{ fontFamily: "'Vampiro One', system-ui" }}>fittte</Link>
          <nav aria-label="Main navigation" className="flex items-center gap-5 sm:gap-8">
            <a href="#how-it-works" className="hidden text-body hover:underline sm:inline">How it works</a>
            <Link href={signedIn ? "/partners" : "/sign-in"} onClick={enter} className="glass pressable inline-flex h-11 items-center whitespace-nowrap rounded-full px-5 text-body">{signedIn ? "Open app" : "Sign in"}</Link>
          </nav>
        </div>
      </header>
      <main id="main-content">
        <Hero04
          title="Rent a fitness partner."
          description="Work out with a fitness partner: strength, cardio, yoga, sports, dance, combat, outdoor, recovery and adaptive training, always in person. Partners earn on their own schedule."
          primaryImage={photo}
          secondaryImage="https://images.pexels.com/photos/6551076/pexels-photo-6551076.jpeg?auto=compress&cs=tinysrgb&w=1000"
          primaryAlt="Two people training together in a gym"
          secondaryAlt="Two people working out on rowing machines"
          animation="subtle"
          primaryCTA={launched ? { ctaEnabled: true, text: "Find a partner", link: "/partners", variant: "default" } : { ctaEnabled: true, text: "Get early access", link: "#launch-signup", variant: "default" }}
        />

        <section id="why" className={wrap + " scroll-mt-6 py-12 sm:py-16 lg:py-20"}>
          <div className="grid w-full gap-7">
            <div>
              <p className="mb-2 text-body text-muted">Why fittte?</p>
              <h2 className={heading}>A fitness partner who shows up.</h2>
            </div>
            <div className="space-y-4 text-[17px] leading-[1.65] text-ink">
              <p>Exercise is easier with someone next to you: a pace partner for runs, a buddy for a hike or a swim, someone who expects you at 6 AM. Pick from 76 activities across 12 categories, and filter by experience, intensity, goals and where you like to work out. Look for the ID-verified badge on partners who passed Stripe&apos;s ID check.</p>
            </div>
          </div>
        </section>

        <section id="features" className={wrap + " scroll-mt-6 py-12 sm:py-16 lg:py-20"}>
          <div className="flex flex-col gap-16 md:gap-24">
            {features.map(({ name, description, visual }, i) => (
              <FeatureUIRow key={name} title={name} body={description} visual={visual} reverse={i % 2 === 1} />
            ))}
          </div>
        </section>

        <section id="use-cases" className={wrap + " scroll-mt-6 py-12 sm:py-16 lg:py-20"}>
          <ScrollCarousel items={useCases as [string, string][]} header={<div><h2 className={heading}>What you can train together.</h2><p className="mt-4 max-w-[640px] text-[17px] leading-[1.6] text-muted">76 activities across 12 categories. Partners offer up to 3 categories.</p></div>} />
        </section>

        <section id="how-it-works" className={wrap + " scroll-mt-6 py-12 sm:py-16 lg:py-20"}>
          <div><p className="text-body text-muted">How it works</p><h2 className={heading + " mt-2"}>Book a partner, or become one.</h2><p className="mt-4 max-w-[640px] text-[17px] leading-[1.6] text-muted">Partners set up their profile, activities and rate. Clients book by the hour, pay in the app and leave a review after the session.</p></div>
          <div className="mt-10 flex flex-col gap-16 md:mt-14 md:gap-24">
            <div className="grid gap-16 md:grid-cols-2 md:gap-10 lg:gap-14">
            {journeys.map(({ name, steps }, i) => (
              <div key={name}>
                <h3 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.03em]">{name}</h3>
                <VisualPanel className="mt-5">{i === 0 ? <PartnerJourneyVisual /> : <ClientJourneyVisual />}</VisualPanel>
                <ol className="mt-6 flex max-w-[460px] flex-col gap-4">{steps.map(([step, description], n) => (
                  <li key={step} className="flex gap-3">
                    <span className="w-7 shrink-0 text-[17px] leading-[1.6] tabular-nums text-muted">{String(n + 1).padStart(2, "0")}</span>
                    <div><p className="text-headline">{step}</p><p className="text-[17px] leading-[1.6] text-muted">{description}</p></div>
                  </li>))}</ol>
              </div>
            ))}
            </div>
          </div>
        </section>

        <section id="faqs" className={wrap + " py-12 sm:py-16"}>
          <div className="grid w-full gap-7">
            <h2 className={heading}>Frequently asked questions.</h2>
            <div className="group-list w-full">{(launched ? faqs.filter(([q]) => q !== "When does it launch?") : faqs).map(([question, answer]) => <details key={question} className="group"><summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-body [&::-webkit-details-marker]:hidden">{question}<Plus aria-hidden="true" className="h-5 w-5 shrink-0 text-faint transition-transform group-open:rotate-45" /></summary><p className="px-4 pb-5 text-body leading-[1.5] text-muted">{answer}</p></details>)}</div>
          </div>
        </section>

      </main>
      <footer className="mt-12 bg-card sm:mt-16">
        <div className={wrap + " grid gap-12 py-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-16"}>
          <div className="max-w-[480px]">
            <Link href="/" aria-label="fittte home" className="-my-3 inline-block py-3 text-[20px] leading-none" style={{ fontFamily: "'Vampiro One', system-ui" }}>fittte</Link>
            <p className="mt-3 text-[17px] leading-[1.6] text-muted">fittte: work out with a partner.</p>
            {launched ? <div className="mt-8 flex flex-wrap gap-2"><Link href="/partners" onClick={enter} className={button}>Find a partner</Link>{appStore && <a href={appStore} className={linkButton.tinted}>Get the iPhone app</a>}</div> : <>
            <h2 className="mt-8 text-[20px] font-semibold tracking-[-0.02em]">Get launch updates</h2>
            <p className="mt-1 text-[17px] leading-[1.6] text-muted">Hear when booking opens. No spam.</p>
            <div className="mt-4">
                        <form id="launch-signup" onSubmit={submit} className="mt-4 w-full scroll-mt-6" aria-busy={state === "loading"}>
              <label htmlFor="launch-email" className="sr-only">Email address</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input id="launch-email" name="email" type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} disabled={state === "loading" || state === "success"} onChange={event => { setEmail(event.target.value); if (state === "error") { setState("idle"); setFeedback(""); setInvalid(false); } }} placeholder="you@example.com" aria-invalid={invalid} aria-describedby="launch-feedback" className="field sm:flex-1 disabled:opacity-70" />
                <button type="submit" disabled={state === "loading" || state === "success"} className={button + " shrink-0"}>{state === "loading" ? "Joining…" : state === "success" ? "You're on the list" : "Get launch updates"}</button>
              </div>
              <p id="launch-feedback" role={state === "error" ? "alert" : "status"} aria-live={state === "error" ? "assertive" : "polite"} className={state === "error" ? "mt-3 text-[17px] text-ink" : state === "success" ? "mt-3 text-[17px] font-medium text-ink" : "sr-only"}>{feedback}</p>
            </form>
            </div>
            </>}
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {footerLinks.map(({ title, links }) => (
              <div key={title}>
                <h2 className="text-subhead text-muted">{title}</h2>
                <ul className="mt-3 flex flex-col">
                  {links.map(([label, href]) => (
                    <li key={label}><Link href={href} onClick={enter} className="inline-flex min-h-[44px] items-center text-[17px] text-ink hover:underline">{label}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="border-t border-line">
          <div className={wrap + " flex flex-col gap-2 pb-[calc(24px+var(--safe-bottom))] pt-6 text-body text-muted sm:flex-row sm:justify-between"}>
            <p>© 2026 fittte</p>
            <p>Train together</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

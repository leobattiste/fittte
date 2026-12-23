"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Search, X, SlidersHorizontal, ChevronDown } from "@/components/hi";
import { Button } from "@/components/ui";

type Topic = "Getting started" | "Being a partner" | "Booking" | "Payments" | "Safety" | "Account";
const TOPICS: Topic[] = ["Getting started", "Being a partner", "Booking", "Payments", "Safety", "Account"];

const FAQS: { topic: Topic; q: string; a: string }[] = [
  { topic: "Getting started", q: "What is fittte?", a: "A marketplace for fitness partners. Book a partner to lift, run, take a class or play a sport with you, always in person. Partners earn money on their own schedule." },
  { topic: "Getting started", q: "Do I need an account?", a: "You can browse partners without one. You need an account to book, message or become a partner." },
  { topic: "Getting started", q: "Is there a separate account for partners and clients?", a: "No. Everyone signs up the same way. Anyone can become a partner from Become a partner in the menu, and partners can book other partners too." },
  { topic: "Being a partner", q: "Who can be a partner?", a: "Anyone 18 or older. Fill in the partner application and pay a one-time $39 fee, then set up payouts in Dashboard › Earnings to be listed. An ID check (government ID plus a selfie, run by Stripe) is optional and adds an \"ID verified\" badge." },
  { topic: "Being a partner", q: "How do I set up my partner profile?", a: "Open Dashboard, then Partner. Pick the workouts and sports you do, your hourly rate, set your days and times, and go live." },
  { topic: "Being a partner", q: "Can I add my own activity?", a: "Not yet. Activities come from a fixed list of 76 workouts and sports across 12 categories, so clients know what to expect. Tell us what's missing." },
  { topic: "Being a partner", q: "Do I need to be a certified trainer?", a: "No. Partners train alongside clients; they aren't personal trainers. Don't write programs as a coach, give medical, injury or diet advice, or promise results." },
  { topic: "Being a partner", q: "What isn't allowed?", a: "Anything romantic, sexual or illegal, coaching or medical advice presented as professional, and meeting anywhere other than a gym, park or other public place." },
  { topic: "Booking", q: "How do I book a partner?", a: "Open a partner's profile and tap Book. Pick a workout, a date and time, how long, where to meet, and one time or every week. You'll pay once the partner accepts." },
  { topic: "Booking", q: "Can I cancel?", a: "Yes, before it starts, from Bookings. If you've already paid, you're refunded in full. Once a session has started it can't be cancelled for a refund; if something went wrong, use Report a problem on the booking within 48 hours. Weekly bookings can be stopped anytime; unpaid upcoming sessions are cancelled." },
  { topic: "Booking", q: "How do reviews work?", a: "After you mark a booking complete, you can leave a 1 to 5 star review. Reviews show on the partner's profile." },
  { topic: "Payments", q: "When do I pay?", a: "When the partner accepts your request. The payment goes straight to your partner through Stripe." },
  { topic: "Payments", q: "How do weekly bookings work?", a: "You pay the first session when the partner accepts. Your card is saved for that series and charged 1 to 2 days before each next session. If a charge fails, you'll get a notice to pay by hand. Either of you can stop the series anytime." },
  { topic: "Payments", q: "How do partners get paid?", a: "Set up payouts in Dashboard › Earnings after you submit your application. When a client pays, the money goes to your Stripe balance, minus Stripe's processing fee, and then to your bank on your payout schedule. Refunds and disputes come out of your balance." },
  { topic: "Payments", q: "What are the fees?", a: "fittte takes no booking fee. Clients pay the listed price; partners receive it minus Stripe's processing fee. Partners pay a one-time $39 application fee to be listed; if it's refunded or charged back, the profile comes off Partners." },
  { topic: "Safety", q: "How do I stay safe lifting with someone new?", a: "Meet at a public gym, warm up, agree on spotting signals before heavy sets, use safety bars and collars, and stop if anything hurts. Riskier activities like powerlifting, spotting, boxing, climbing and swimming show a safety note before booking." },
  { topic: "Safety", q: "Is it really platonic?", a: "Yes. Everything on fittte is strictly platonic. Anything romantic or sexual breaks our rules and gets the account removed." },
  { topic: "Safety", q: "How do I report something?", a: "Use Report on any profile, post or conversation. If a booking went wrong, use Report a problem on it within 48 hours of the end time." },
  { topic: "Safety", q: "Someone asked me to pay outside the app", a: "Don't. Payments outside the app aren't protected. Report the message and we'll look into it." },
  { topic: "Account", q: "How do I delete my account?", a: "On fittte.com, open the menu, then Settings, then the Settings tab, and choose Delete account. In the iPhone app, open Profile, then Settings, and choose Delete account. Cancel or finish open bookings first." },
];

export default function Help() {
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState<Topic | "All">("All");
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const searching = Boolean(q.trim()) || topic !== "All";

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return FAQS.filter((f) => (topic === "All" || f.topic === topic) && (!n || `${f.q} ${f.a}`.toLowerCase().includes(n)));
  }, [q, topic]);

  return (
    <div className="pb-8">
      <div className="px-4 pb-1 pt-0.5"><h1 className="text-largetitle font-bold">FAQs</h1></div>

      <div className="flex gap-2 px-4 pt-3">
        <label className="flex h-[46px] min-w-0 flex-1 items-center gap-2.5 rounded-full border border-line px-4">
          <Search className="h-6 w-6 shrink-0 text-charcoal-60" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help"
            className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-charcoal-60" aria-label="Search help" />
          {q && <button aria-label="Clear search" onClick={() => setQ("")}><X className="h-6 w-6 text-charcoal-60" /></button>}
        </label>
        <button onClick={() => setOpen((o) => !o)} aria-label="Filter topics" aria-expanded={open}
          className={clsx("grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full border", topic !== "All" ? "border-forest bg-forest text-cream" : "border-line text-forest")}>
          <SlidersHorizontal className="h-6 w-6" />
        </button>
      </div>

      {open && (
        <div className="mx-4 mt-2 rounded-[20px] border border-line p-4">
          <label className="block">
            <span className="mb-1.5 block text-footnote text-charcoal-60">Topic</span>
            <select value={topic} onChange={(e) => setTopic(e.target.value as Topic | "All")} className="h-[46px] w-full rounded-full border border-line bg-cream px-4 text-body text-forest outline-none">
              <option value="All">All topics</option>
              {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        </div>
      )}

      {searching && <p className="mt-4 px-4 text-subhead text-charcoal-60">{list.length} {list.length === 1 ? "result" : "results"}{topic !== "All" ? ` in ${topic}` : ""}</p>}

      <div className="mt-4 flex flex-col gap-2.5 px-4">
        {list.map((f) => {
          const on = expanded === f.q;
          return (
            <div key={f.q} className="rounded-[20px] border border-line">
              <button onClick={() => setExpanded(on ? null : f.q)} aria-expanded={on} className="flex w-full items-center gap-3 p-4 text-left">
                <span className="flex-1 text-body font-semibold">{f.q}</span>
                <ChevronDown className={clsx("h-5 w-5 shrink-0 transition-transform", on && "rotate-180")} />
              </button>
              {on && <p className="px-4 pb-4 text-body text-charcoal/80">{f.a}</p>}
            </div>
          );
        })}
        {!list.length && (
          <div className="pt-2">
            <h3 className="text-title3 font-semibold">No answers found</h3>
            <p className="mt-1.5 text-subhead text-charcoal-60">Try other words, or email us and we&apos;ll help.</p>
          </div>
        )}
      </div>

      <div className="mx-4 mt-6 rounded-[20px] border border-line p-4">
        <p className="text-body font-semibold">Still need help?</p>
        <p className="mt-1 text-subhead text-charcoal-60">Email support@fittte.com and we&apos;ll get back to you within a day.</p>
        <Link href="mailto:support@fittte.com" className="mt-3 block"><Button variant="tinted" className="w-full">Email support</Button></Link>
      </div>

    </div>
  );
}

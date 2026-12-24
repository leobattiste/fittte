import { notFound } from "next/navigation";
import { NavBar } from "@/components/ui";

// DRAFT for legal review. fittte is a marketplace; have a lawyer review before launch.
const DOCS: Record<string, { title: string; body: [string, string][] }> = {
  about: {
    title: "About fittte",
    body: [
      ["What we do", "fittte is a marketplace for fitness partners. People book partners to train or play sports with them, always in person, and partners earn money on their own schedule."],
      ["Who are partners", "Anyone 18 or older who completes the partner application, pays a one-time $39 application fee and connects a payout account with Stripe. The fee isn't refundable once your profile is listed; if it is refunded or charged back, your profile is taken off Partners. Partners can also pass an optional ID check run by Stripe (government ID and a matching selfie) to show an \"ID verified\" badge. Partners choose their workouts and sports from our list, how they meet, their hourly rates and their availability. Partners are training buddies, not personal trainers, coaches or medical professionals."],
      ["How booking works", "A client requests an activity, one time or weekly. When the partner accepts, the client pays through Stripe, straight to the partner. Weekly bookings charge the saved card 1 to 2 days before each session."],
      ["What we check", "Partners can pass an optional ID check run by Stripe; those who do show an \"ID verified\" badge on their profile. Stripe also verifies every partner's identity before paying them out. We review reports from partners and clients. Activities that can happen in a private home or carry extra risk show a safety note before booking. We don't run background checks unless we say so."],
      ["Contact", "Questions or concerns: use Report in the app or the FAQs page."],
    ],
  },
  guidelines: {
    title: "Community guidelines",
    body: [
      ["Strictly platonic", "Every booking is platonic and legal where it happens. No romantic, sexual or intimate activity. Offering, requesting or hinting at it gets the account removed."],
      ["Training safely", "Exercise within your limits, warm up, use protective gear and life jackets where needed, and stop if anything hurts. Partners don't give medical, injury or diet advice or present themselves as certified trainers. You're responsible for your own health and for checking with a doctor before starting a new program."],
      ["No coaching claims", "Partners don't present themselves as certified trainers, coaches, dietitians or medical professionals, and don't give medical, injury or diet advice."],
      ["Pay in the app", "Book and pay through fittte. Payments arranged outside the app aren't protected, and asking for them breaks these rules."],
      ["Respect and safety", "No harassment, discrimination, threats or pressure. Share only what's needed for the job. If anything feels wrong, leave, then report it."],
      ["Reviews", "Reviews must be honest and about the booking. Don't offer anything in exchange for a review."],
      ["Enforcement", "We may hide profiles, cancel bookings, hold payments during a review or remove accounts that break these guidelines."],
    ],
  },
  terms: {
    title: "Terms of service",
    body: [
      ["Agreement", "By using fittte you agree to these terms and our community guidelines. You must be 18 or older."],
      ["Our role", "We provide the marketplace. Partners are independent and are not our employees or agents. Each booking is an agreement between the client and the partner."],
      ["Partners", "Partners must be 18 or older, describe themselves and their activities accurately, set their own prices and availability, show up as agreed and follow the guidelines. Partners are the seller for their sessions and are responsible for their own taxes."],
      ["Clients", "Clients must describe the booking accurately, keep the partner safe, and pay through the app."],
      ["Payments and fees", "Clients pay when the partner accepts a request, and the payment goes straight to the partner's Stripe account. The partner is the seller for each session. Weekly bookings charge the saved card 1 to 2 days before each session. fittte takes no booking fee; Stripe's processing fee comes out of each payment. Partners pay a one-time application fee when they apply. Stripe processes all payments."],
      ["Cancellations and refunds", "Either side can cancel before the session starts. If the booking was paid, the client is refunded in full from the partner's balance. Once a session has started, clients can't cancel for a refund; if a session wasn't done as agreed, report it from the booking within 48 hours of the end time and we'll review it. Paid sessions are marked complete 48 hours after they end unless a problem was reported. Partners can refund a client at any time."],
      ["Disputes", "Card disputes are handled by Stripe and come out of the partner's balance. We review reports using booking details and messages and may ask a partner to refund a client. This doesn't limit any rights you have by law."],
      ["Content", "You own what you post and give us permission to display it to run the service. Don't post anything you don't have the right to share."],
      ["Liability", "We don't guarantee any partner, client or job. To the extent the law allows, we're not liable for injury, loss or damage arising from a booking, and our total liability is limited to the application fee you paid us, if any."],
      ["Ending your account", "You can delete your account at any time in Settings. We may suspend or remove accounts that break these terms."],
      ["Changes", "If we make significant changes, we'll tell you in the app or by email before they take effect."],
    ],
  },
  privacy: {
    title: "Privacy policy",
    body: [
      ["What we collect", "Your account details, the result of your ID check if you take one (Stripe keeps the ID images, not us), profile, partner profile, bookings, messages, reviews and reports, plus basic device and usage information."],
      ["What others see", "Your name, username, photo, bio, activities, rates and reviews are public. Your details, links and photos are public too, unless you make your profile private in Privacy; then only people you've talked or booked with see them. Booking details are shared only with the other person on the booking. Your email address, phone number and exact location are never shown."],
      ["Location", "The iPhone app uses your location only when you tap \"Near me\" or \"Use my location\". It's rounded to about a mile before it leaves your phone and used to find partners near you. Places you search for a session, and the forecast for one, come from Apple."],
      ["Apple Health and Calendar", "If you ask it to, the iPhone app saves a finished session to Apple Health as a workout, or adds a session to your calendar. It never reads your health data or your calendar, and neither is sent to us."],
      ["Payments", "Stripe processes payments and payouts. We never see full card or bank numbers."],
      ["How we use it", "To run the marketplace, verify partners, process bookings and payments, keep people safe, send notifications you've chosen and improve the service. We don't sell your information."],
      ["Who we share it with", "Service providers that help us run the app (hosting, email, payments, error tracking), and authorities when the law requires it or someone's safety is at risk."],
      ["Your choices", "You can edit your profile, change notification settings, block people and delete your account in Settings."],
      ["Age", "fittte is for people 18 and older. We don't knowingly collect information from anyone younger."],
      ["Changes", "If we make significant changes, we'll tell you in the app or by email before they take effect."],
    ],
  },
  safety: {
    title: "Trust & safety",
    body: [
      ["ID-verified partners", "Partners can pass an optional ID check run by Stripe: a government ID and a live selfie that must match. Partners who pass show an \"ID verified\" badge, so look for it if it matters to you. Every partner must be 18 or older, and Stripe verifies each partner's identity before paying them out."],
      ["Partners aren't trainers", "Partners exercise with you. They don't coach, give instruction, do rehab or give medical or diet advice. Check with a doctor before starting something new, and go at your own pace."],
      ["Before a booking", "Read the partner's profile and reviews. Agree on the details in Messages, so there's a record."],
      ["Meeting in person", "Every session is in person. Meet at a gym, studio, park or other public place, and tell a friend where you'll be. Gym, class, court and rental fees are each person's own."],
      ["During the session", "Warm up, use protective gear and life jackets where needed, and stop if anything hurts. Anyone can leave if they feel unsafe. In an emergency, call 911 first."],
      ["Strictly platonic", "fittte is for exercising together. Romantic or sexual requests, and anything that makes someone uncomfortable, break the community guidelines and can get an account removed."],
      ["Money", "Only pay through the app. Never send money by Zelle, Venmo, Cash App or gift cards for a booking."],
      ["Reporting", "Report a profile, post or booking from its ··· menu. Blocking someone hides you from each other everywhere. If a session went wrong, report it from the booking within 48 hours and we'll review it."],
    ],
  },
  contact: {
    title: "Contact us",
    body: [
      ["Email", "Write to support@fittte.com. We usually reply within 1–2 business days."],
      ["Something unsafe", "If you're in danger, call 911 first. Then report the person or booking in the app from its ··· menu, so we can review it quickly."],
      ["Bookings and payments", "Include the booking date and the other person's username. Never share your card number or password, by email or anywhere else."],
      ["Partners", "Questions about the partner application, the ID check, the $39 fee or payouts? Email us from the address on your account."],
    ],
  },

};

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const d = DOCS[doc];
  if (!d) notFound();
  const slug = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return (
    // Desktop: the text column keeps a reading width; a contents list stays in view on the right
    <div className="lg:!max-w-none lg:grid lg:grid-cols-[minmax(0,680px)_240px] lg:items-start lg:gap-x-16">
      <div className="min-w-0">
        <NavBar title={d.title} />
        <article className="space-y-5 px-4 pb-10 pt-2">
          {d.body.map(([h, p]) => (
            <section key={h} id={slug(h)} className="scroll-mt-6">
              <h2 className="text-headline">{h}</h2>
              <p className="mt-1 text-body leading-6 text-ink/85">{p}</p>
            </section>
          ))}
        </article>
      </div>
      <nav aria-label="Contents" className="hidden lg:sticky lg:top-6 lg:block lg:pt-3">
        <p className="text-subhead font-semibold">Contents</p>
        <ul className="mt-2 flex flex-col border-l border-line">
          {d.body.map(([h]) => (
            <li key={h}><a href={`#${slug(h)}`} className="-ml-px block border-l border-transparent py-1.5 pl-4 text-subhead text-muted hover:border-ink hover:text-ink">{h}</a></li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

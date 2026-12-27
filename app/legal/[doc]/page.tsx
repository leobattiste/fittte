import { notFound } from "next/navigation";
import type { Metadata } from "next";

// DRAFT. Have a Florida lawyer review these before launch. English only, so there is one version that counts.
const DOCS: Record<string, { title: string; body: [string, string][] }> = {
  about: { title: "About us", body: [
    ["What we do", "Haircutte helps people find and book licensed barbers, starting in Orlando, Florida."],
    ["Who the barbers are", "Independent barbers who work in a barbershop, in a private studio or at their clients' homes. They set their own prices, hours and rules. Every licensed barber who serves the community is welcome, whatever their background."],
    ["What we check", "Barbers publish their own pages. Each one confirms they hold the license their state requires. We don't check identities or licenses, inspect shops or run background checks. We read every report and take down pages that break the rules."],
    ["How we make money", "Barbers pay for a plan: $14 a month or $140 a year. We take no commission on appointments. Clients pay nothing to book."],
  ] },
  guidelines: { title: "Community guidelines", body: [
    ["Be on time", "Clients: cancel or move early if you can't come. Barbers: honor the times and prices you post."],
    ["Licensed work only", "Barbers work under their own current license, only where their state allows it, and post only photos of their own work. Ask before posting someone's face, and get a parent's OK for a child."],
    ["Respect everyone", "No harassment, threats, hate or sexual messages. Nobody is turned away because of race, color, religion, sex, national origin, disability, sexual orientation or gender identity."],
    ["Honest reviews", "Only people who had an appointment can review it. Tell the truth, and don't offer or ask for anything in exchange."],
    ["Money", "Pay deposits here, so the cancelling rules protect you. Pay the rest in person."],
    ["If someone breaks these rules", "We may remove a review or photo, take down a page, cancel appointments or close an account."],
  ] },
  terms: { title: "Terms of service", body: [
    ["Agreement", "By using Haircutte you agree to these terms and the community rules. You must be 18 or older to have an account. You can book for a child you're responsible for."],
    ["Our role", "We provide the booking service. Barbers are independent businesses, not our employees or agents. The haircut is an agreement between you and the barber, and the barber is responsible for it, for their license, the place they work in and their taxes. We don't check barbers' identities, licenses or shops, and we don't promise that what a barber says is true."],
    ["Barbers", "By publishing a page you confirm that you are 18 or older, that you hold every license your state requires for the services you offer and the place you offer them in, and that what you entered is true. Keep your page accurate: services, prices, length, hours, place and photos. If your license is suspended or expires, pause your page until it's valid again. We may ask you to show it, and we may take your page down if you can't."],
    ["The barber plan", "A public barber page needs a plan: $14 a month or $140 a year. The first 7 days are free, once per person, and need a card. The plan renews by itself at the same price, on the card you gave, until you cancel. We remind you before the free days end. Cancel anytime in Dashboard, Plan: in the free days you pay nothing, and later you keep everything until the time you paid for ends. We don't refund part of a month or year, except where the law says so. If a payment fails we try again, and after two weeks your page is hidden. If we take your page down for breaking these terms, the plan stops renewing. We'll tell you at least 30 days before a price changes. We take no commission."],
    ["Your website and Studio", "Your website shows what is on your page, and it is public while it's turned on and your plan runs. You're responsible for what you put on it and on anything you make in Studio."],
    ["Bookings", "Some barbers confirm right away and others approve each request. A time is yours when the appointment says Confirmed."],
    ["Deposits", "A barber may ask for a deposit. It's paid by card through Stripe straight to the barber, and it comes off your price. We never hold it."],
    ["Gift cards", "A gift card is sold by one barber and is only good with that barber, who gets the money when it's bought. It has no fees and doesn't expire. The barber has to honor it or refund what's left. Where the law gives you more, like cash back for a small balance, that applies. We don't issue gift cards or hold their money."],
    ["Offers", "Barbers set their own offers, dates and limits. The price you see before you book is the one that counts."],
    ["Cancelling", "Clients can cancel for free, and move, until the limits shown on the appointment, 24 hours before the start unless the barber chose another. After that the barber keeps the deposit. If you don't come within the time the barber waits, they can mark the visit as missed, and their rule, shown before you book, says whether they keep the deposit or give it back. If the barber cancels, you get the deposit back in full. Refunds go to the card you used, usually in 5 to 10 days."],
    ["Paying the rest", "You pay the rest in person. We aren't part of that payment and can't refund it."],
    ["Problems with a visit", "Talk to the barber first. If that doesn't settle it, report it from the appointment. We may ask the barber to refund a deposit, but we can't force a refund of money paid in person. This doesn't limit any rights you have by law."],
    ["Your content", "You own what you post. You let us show it to run and promote the service. Post only what you have the right to share."],
    ["Liability", "The service is provided as is. To the extent the law allows, we aren't liable for injury, loss or damage from an appointment, and our total liability is limited to what you paid us in the last 12 months."],
    ["Ending your account", "You can delete your account in Profile. We may suspend or close accounts that break these terms."],
    ["Law and changes", "Florida law applies. If we change these terms in a way that matters, we'll tell you by email or in the app before it takes effect."],
  ] },
  privacy: { title: "Privacy policy", body: [
    ["What we collect", "Your name, email, photo and language. Appointments, messages, reviews and reports. Your phone number, if you add it. For barbers: full name, birth date, phone, city, where they work, services, hours and photos. For clients of barbers who travel: the address they give for the appointment. Basic device and error information."],
    ["What others see", "A barber's page is public: name, photo, specialties, services, prices, hours, cuts, reviews and city. A barbershop's address is public. A private studio's address is shown only to people with a confirmed appointment. A mobile barber's page shows a city and how far they travel. Barbers' full names, birth dates and phones are seen only by our team. A client's name, photo, note and past visits are seen by the barbers they book, and their phone, if they added it, and their address by a mobile barber once the appointment is confirmed. Reviews show a first name."],
    ["Location", "If you allow it, we use your location to show how far barbers are from you. It isn't saved."],
    ["Payments", "Stripe handles cards, deposits, refunds and payouts. We never see full card or bank numbers. If you save a card, Stripe keeps it and we keep only a reference to it; remove it anytime in Payment methods. If you buy a gift card for someone, we use the email you give only to send it to them."],
    ["How we use it", "To run bookings, send reminders and messages, keep people safe and fix problems. We don't sell your information or use it for ads."],
    ["Who we share it with", "Companies that run parts of the service for us (hosting, database, email, payments, error tracking, maps), and authorities when the law requires it."],
    ["Calendar and alerts", "The iPhone app adds an appointment to your calendar only when you tap the button, and never reads your calendar. If you connect a calendar in Integrations, it follows a private address with your appointments, and whoever has that address can read them. You can replace it at any time."],
    ["How long we keep it", "As long as you have an account. If you delete it, your page, photos and messages are removed. Past appointments stay with the other person, with your name and what was booked."],
    ["Your choices", "Change or delete your information in Profile, turn off emails and alerts, or download a copy of what we have in Profile, Privacy, Data and permissions."],
    ["Children", "Accounts are for people 18 and older. If a photo of your child is here without your OK, write to us and we'll remove it."],
    ["Changes", "If we change this in a way that matters, we'll tell you by email or in the app before it takes effect."],
  ] },
  cookies: { title: "Cookie policy", body: [
    ["In short", "We don't use advertising or tracking cookies, so there is no cookie banner to accept."],
    ["What we keep in your browser", "What the site needs to work, in your browser's own storage: that you're signed in, your language, light or dark mode, miles or kilometers, and small choices such as notifications you marked unread. Signing out removes the sign-in."],
    ["Stripe", "When you pay or set up payouts, Stripe, our payment company, sets its own cookies to prevent fraud and remember your card if you ask it to. Stripe's cookie policy covers those."],
    ["Maps and Apple", "The map loads images from our map provider, and Sign in with Apple opens Apple's own window. They may use their own cookies under their own policies."],
    ["Your control", "You can clear or block this storage in your browser's settings. If you do, you'll be signed out and your choices reset."],
  ] },
  safety: { title: "Trust and safety", body: [
    ["Licenses", "Every barber confirms they hold the license their state requires before their page goes live. We don't check it ourselves. You can ask to see it, and in Florida you can look it up at myfloridalicense.com. If you think someone isn't licensed, report them."],
    ["Where appointments happen", "Each page says whether you go to a barbershop or a private studio, or the barber comes to you. Private addresses are shown only once an appointment is confirmed."],
    ["Reviews are real", "Only someone who completed an appointment can review it."],
    ["Deposits stay protected here", "A deposit paid here follows the cancelling rule you saw. Money sent another way before the appointment doesn't."],
    ["If something goes wrong", "In an emergency, call 911. Then report it from the appointment. For a health or cleanliness problem at a Florida shop, you can also tell the Department of Business and Professional Regulation."],
    ["Blocking", "Block someone from the menu on their page. You won't see each other or be able to message or book."],
  ] },
  contact: { title: "Contact us", body: [
    ["Email", "Write to support@fittte.com. We answer within 1 to 2 business days."],
    ["Phone", "(321) 236-2250."],
    ["About an appointment", "Include the date and the reference on the receipt. Never send a card number or password."],
    ["Barbers", "For your page, fee or payouts, write from the email on your account."],
  ] },
};

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> { return { title: DOCS[(await params).doc]?.title }; }

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const d = DOCS[doc];
  if (!d) notFound();
  const slug = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return (
    // Desktop: the text column keeps a reading width; a contents list stays in view on the right
    <div className="lg:!max-w-none lg:grid lg:grid-cols-[minmax(0,680px)_240px] lg:items-start lg:gap-x-16">
      <div className="min-w-0">
        <h1 className="px-4 text-title3 font-semibold">{d.title}</h1>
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

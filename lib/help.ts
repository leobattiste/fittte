/** Questions and answers, for the site and the iPhone app (expo/lib/help.ts is the same file). */
export const HELP: [string, [string, string][]][] = [
  ["Booking", [
    ["How do I book?", "Open a barber, pick one or more services, then a time. You'll see the price, the length and the cancelling rule before you confirm."],
    ["Do I need an account?", "Not to look around. You need one to book, so your barber knows who's coming."],
    ["My barber hasn't answered my request", "Some barbers approve each booking. The time is held for you meanwhile. If they don't answer before the start, the request ends by itself and nothing is charged."],
    ["Can I move my appointment?", "Yes, from Appointments, until the barber's limit, usually 24 hours before. After that, message your barber."],
    ["Can I cancel?", "Yes. It's free until the barber's limit, usually 24 hours before. After that the barber keeps the deposit, if there was one."],
    ["Can I book for my child or a friend?", "Yes. Say who it's for in the note."],
  ]],
  ["Deposits and refunds", [
    ["Why is there a deposit?", "Each barber decides. It holds your time and comes off your price: a $10 deposit on a $35 cut leaves $25 at the shop."],
    ["When do I get my deposit back?", "If you cancel in time, or the barber cancels at any time. It goes back to the card you used, and banks take 5 to 10 days."],
    ["I paid but the time was gone", "If a payment arrives after your held time ran out and someone else took it, we send the money back right away."],
    ["Do I pay the rest here?", "No. You pay the rest at the shop, the way your barber prefers. Tips too."],
  ]],
  ["For barbers", [
    ["Who can join?", "Licensed barbers, 18 or older, who work in a licensed shop: your own, a chair you rent or a shop you work for. Every licensed barber who serves the community is welcome."],
    ["What does it cost?", "A one-time $50 fee, due only after we approve you. No commission on your appointments, and no monthly fee today."],
    ["How long does approval take?", "Usually within 2 business days. If something needs fixing, we tell you what, and you can send it again."],
    ["Is the $50 refundable?", "If we don't approve you, you never pay it. After your page goes live it isn't refundable, and a refund or chargeback takes the page down."],
    ["How do I get deposits?", "Set up payouts in Dashboard, then choose a deposit for each service: none, $10 or the full price. Stripe's card fee, 2.9% + 30¢, comes out of each deposit and the rest goes to your bank."],
    ["Can two people book the same time?", "No. Each time can only be taken once, including walk-ins you add and time you block."],
    ["Someone didn't show up", "Open the appointment after its start time and choose They didn't show up. You keep the deposit if there was one."],
    ["Can I go on vacation?", "Yes. Block those days in Dashboard, or pause your page to hide it for a while."],
  ]],
  ["Account and safety", [
    ["Are the barbers licensed?", "Yes. We check every barber's license before their page goes live."],
    ["How do I report a problem?", "Open the appointment, tap More, then Report a problem. For a person, use the menu on their page. We read every report."],
    ["Can I change the language?", "Yes, in Settings: English, Kreyòl ayisyen or Français. Emails and alerts follow it."],
    ["How do I delete my account?", "In Settings, choose Delete account. Cancel appointments that are still ahead first."],
  ]],
];

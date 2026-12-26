/** Questions and answers, for the site and the iPhone app (expo/lib/help.ts is the same file). */
export const HELP: [string, [string, string][]][] = [
  ["Booking", [
    ["How do I book?", "Open a barber, pick one or more services, then a time. You'll see the price, the length and the cancelling rule before you confirm."],
    ["Do I need an account?", "Not to look around. You need one to book, so your barber knows who's coming."],
    ["My barber hasn't answered my request", "Some barbers approve each booking. The time is held for you meanwhile. If they don't answer before the start, the request ends by itself and nothing is charged."],
    ["Can I move my appointment?", "Yes, from Appointments, until the barber's limit, usually 24 hours before. After that, message your barber."],
    ["What if I'm running late?", "Message your barber. Each barber says how long they wait. After that they can mark the visit as missed, and their rule says what happens to the deposit."],
    ["Can a barber come to me?", "Yes, if their page says Comes to you. You give your address when you book, and the barber sees it once the appointment is confirmed."],
    ["Can I cancel?", "Yes. It's free until the barber's limit, usually 24 hours before. After that the barber keeps the deposit, if there was one."],
    ["Can I book for my child or a friend?", "Yes. Say who it's for in the note."],
  ]],
  ["Deposits and refunds", [
    ["Why is there a deposit?", "Each barber decides. It holds your time and comes off your price: a $10 deposit on a $35 cut leaves $25 to pay in person."],
    ["When do I get my deposit back?", "If you cancel in time, or the barber cancels at any time. It goes back to the card you used, and banks take 5 to 10 days."],
    ["I paid but the time was gone", "If a payment arrives after your held time ran out and someone else took it, we send the money back right away."],
    ["Do I pay the rest here?", "No. You pay the rest in person, the way your barber prefers. Their page says what they take. Tips too."],
  ]],
  ["For barbers", [
    ["Who can join?", "Barbers 18 or older who hold the license their state requires, in a barbershop, a private studio or going to clients. Every licensed barber who serves the community is welcome."],
    ["What does it cost?", "A one-time $50 fee when you publish your page. No commission on your appointments, and no monthly fee today."],
    ["How long until I'm live?", "Right after you pay and publish. Nobody reviews your page first. Filling it in takes about 15 minutes, and it saves as you go."],
    ["Is the $50 refundable?", "No, not once your page is live. A refund or chargeback takes the page down."],
    ["How do I get deposits?", "Set up payouts in Dashboard, then choose a deposit in Booking preferences: none, $10 or the full price. Stripe's card fee, 2.9% + 30¢, comes out of each deposit and the rest goes to your bank."],
    ["Can two people book the same time?", "No. Each time can only be taken once, including walk-ins you add and time you block."],
    ["Someone didn't show up", "Open the appointment after its start time and choose They didn't show up, once your waiting time has passed. The deposit follows your missed visit rule."],
    ["Can I go on vacation?", "Yes. Block those days in Dashboard, or pause your page to hide it for a while."],
  ]],
  ["Account and safety", [
    ["Are the barbers licensed?", "Every barber confirms they hold the license their state requires. We don't check it ourselves, so feel free to ask to see it, and report anyone who isn't licensed."],
    ["How do I report a problem?", "Open the appointment, tap More, then Report a problem. For a person, use the menu on their page. We read every report."],
    ["Can I change the language?", "Yes, in Settings: English, Kreyòl ayisyen or Français. Emails and alerts follow it."],
    ["How do I delete my account?", "In Settings, choose Delete account. Cancel appointments that are still ahead first."],
  ]],
];

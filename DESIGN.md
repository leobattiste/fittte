# Haircutte design guide

The reference for anyone (person or AI) changing the UI. Follow it unless the product owner asks for something different, and update this file when a rule changes.

Haircutte (written "Haircutte" in the logo; an "H" on the icon; at www.haircutte.com) is where people find a barber and book an open time, starting in Orlando. Clients book free. Barbers fill in nine steps, start a plan ($14.99 a month or $140.99 a year, 14 days free) and publish their own page, with no approval and no license or identity check; there is no commission. A barber may ask for a deposit ($10 or the full price); the rest is paid at the shop. It grew out of an earlier product and keeps its look: the Claude iPhone app's (the owner's reference, Dec 2026), built with Apple's Human Interface Guidelines: near-black page, cards a step lighter, glass only on what floats. The iPhone app (`leobattiste/fittte-on-ios`) uses the same values; change a token in both places.

---

## Public homepage (route `/` only)

The same tokens, cards and buttons as the rest of the site, in `components/landing.tsx`. The header stays at the top with the page fading under it.

- Sections in order: headline with a search box and an example booking card (marked "Example"), Next open times (real barbers, hidden while there are none), How booking works (three numbered steps), the card for barbers, Questions, footer with the language choice.
- No stock photos. Pictures are real barbers' own cuts. The one exception is the photo on the first screen (`WELCOME_PHOTO` in `lib/site.ts`), chosen by the owner.

The app and website share user-facing changes. Profile settings navigation rows describe their contents beneath the label, using the existing Row subtitle. Verify website deployment and iPhone build publication separately.

Chat conversations each have their own rounded, outlined card with a 12px gap. Keep read/unread and delete swipe actions. App icon choices are black, blue and red backgrounds with the customized white H. The website choice updates browser icons and new Home Screen installs.

## 1. Principles

1. **Three steps of gray.** Page, card, fill, each a little lighter. Depth comes from the step, not from shadows or outlines.
2. **Flat, with one piece of glass** (the owner's rule, December 27 2026; it replaces "controls are liquid glass"): secondary buttons, filters, dropdowns and text fields use the solid card color in both light and dark mode. `.glass-ctl` and `.glass` both use `rgb(var(--card))`, matching the app’s `ControlBackground`. These controls have a hairline border in the divider color (`--line` on the website and `border` in the app) that stays the same on focus. Only the menu bar is Liquid Glass (`.glass-bar`). The one main button is solid ink.
3. **Light first.** Light is the default for everyone. Dark, or following the device, is in Settings, Preferences, Appearance, kept on the device (`lib/theme.ts`). Never follow the device unless they chose System. Every color comes from the tokens in `app/globals.css`.
4. **Rows, not boxes.** Settings, forms and facts are rows on one card under a quiet heading. Secondary surfaces and images use the divider-colored hairline border.
5. **Color means something.** Blue: on or unread. Green: money. Red: removes something. Orange: a safety or attention note. Everything else is gray.
6. **Plain words.** Sentence case, active voice. Buttons say what happens ("Book", "Mark complete").
7. **Calm motion.** 150–400ms, ease-out, one moment at a time, off with reduced motion.
8. **Signed-out people never see private features** (Notifications, Dashboard, Report and Block). Appointments, Messages and Profile open and say what's there once you sign in.

---

## 2. Tokens

Values are in `app/globals.css`, names in `tailwind.config.ts`. Never write a hex color in a page.

| Token | Value | Use |
|---|---|---|
| `paper` | #191919 | The page, sheets |
| `card` | #202020 | Cards, groups of rows, received messages, placeholders |
| `fill` | #2A2A2A | Photo placeholders |
| `chip` | white 8% | Quiet tags, the page you're on in the menu bar. Controls use `.glass-ctl` |
| `ink` / `muted` / `faint` | #EFEFEF / #A2A2A2 / 36% | Words and the main button; second lines and hints; chevrons |
| `line` | #4D4D4D (dark), #C8C8C8 (light) | Separators between rows |
| `blue`, `money`, `alert`, `danger`, `warn` | | Only for the meanings above |

`text-paper` is the word color on `bg-ink`.

### Type

The system font: SF Pro on Apple devices, the device's own font elsewhere (SF can't be served from a website). Logo only: Rochester, rendered from shared outlines in `lib/logo.ts` and `components/logo.tsx`. Sizes are Apple's text styles at the default size.

| Class | Size / line | Use |
|---|---|---|
| `text-largetitle` | 34/41 semibold | Not used: pages have no titles |
| `text-title1`, `title2`, `title3` | 28/34, 22/28, 20/25 | Big numbers, names, empty states |
| `text-headline` | 17/22 semibold | Names and titles inside cards, sheet titles |
| `text-body` | 17/22 | Default text, rows, buttons, fields |
| `text-subhead` | 15/20 | Group headings, second lines |
| `text-footnote` | 13/18 | Notes under a group, times |
| `text-caption` | 12/16 | Smallest: counters, receipts |

Semibold is the strongest weight. No all-caps, no eyebrows. `tabular-nums` on numbers that change.

### Shape and size

| Thing | Value |
|---|---|
| Page side padding / between groups | 16px / 28px |
| Card radius | `--r-card`: 26px, or 34px drawn as a squircle where the browser can |
| Sheets and menus | 36px / 34px |
| Photos inside cards | 16–18px |
| Main and second buttons, fields | 50px tall, fully round |
| Buttons inside cards, choices, round buttons | 44px (Apple's smallest target) |
| Rows | at least 52px |
| Icons | Phosphor, 24px, regular weight, filled for chosen or where you are (`components/icons.tsx`). The iPhone app uses the same ones. |

### Layout

**Phones and tablets (under 1024px):** the app column, 430px wide (760px from 768px). Phone layouts must not change when desktop work is done.

**No header with the name.** Phones: pages show no title (the `h1` is `sr-only`, for screen readers and search): the main pages start with their search box, tabs or content, and every other page has only a round back button (`components/back.tsx`) at the top left that scrolls away with the page: nothing is pinned at the top. A conversation puts it in one row with the person and ···. Desktop: back button left, the same five pages in a glass capsule in the middle, Sign in on the right for guests. The name appears on the homepage only.

**Menu bar (phones and tablets):** a floating Liquid Glass capsule with symbols only (the only glass anywhere), the same as the iPhone app: Barbers (a group of people), Appointments, Messages, Notifications, Profile. For a barber: Barbers, Messages, Dashboard, Notifications, Profile. The Dashboard is a barber's home page and opens first (`/home` on the site, `welcome-gate.tsx` in the app). The page you're on has a filled icon on a soft pill; unread messages and new notifications show a blue number. Pages leave room for it (`tab-room`). It steps aside on pages with their own bottom bar: booking, a conversation, the application, signing in (`noBar` in `components/shell.tsx`).

**Desktop (1024px+):** content in one of these widths. Shell picks the width from the route (`pageWidth()` in `components/shell.tsx`; the classes are in `globals.css`).

| Class | Max width | Pages | Layout |
|---|---|---|---|
| `page-wide` | 1200px content | Barbers, Dashboard, barber pages | Grids: barber cards in 2 columns from `md`, 3 from `xl` |
| `page-pane` | 1200px | Messages | Two panes: list on the left (380–400px), detail on the right. A placeholder fills the right pane when nothing is chosen |
| `page-form` | 960px column | Appointments, booking, application, payouts | Single form column |
| `page-narrow` | 680px column | Settings, Admin, Notifications, Help, legal, sign-in and the rest | Single reading column |

- Every page starts at the header's left edge. `page-form` and `page-narrow` keep the 1200px container and only cap each direct child (`.page-narrow > *`), so their content is left-aligned, never centered. To let one block run wider (like the legal contents list), give it `lg:!max-w-none`.

- A barber's page on desktop: photos on the left stay in view, everything else scrolls on the right.
- Legal pages on desktop: a Contents list in a 240px column on the right that stays in view.
- Never stretch a control or text block to the full window. If something looks too wide, it belongs in a grid or a narrower width.
- When one block of content has to sit in a different place on phones and desktop, render it twice: once with `lg:hidden` where it goes on phones, once with `hidden lg:block` where it goes on desktop. Both copies come from one shared JSX variable.
- Sheets: bottom sheets on phones, centered 500px dialogs on desktop. 

---

## 3. Components

Shared pieces live in `components/`. Use them instead of rebuilding.

### Group and Row (`components/ui.tsx`)
`Group` is a card of rows with a gray heading above and a small note below. `Row` has an optional icon, a label, a second line, a value and a chevron when it goes somewhere. The line between rows starts where the words start. Loose content inside a Group gets `p-4`. Use `.group-list` for a list of links, `.hairlines` for a list inside a Group, and `.panel` for one block that isn't a list.

### Cards
`.card` is for content you browse or act on (a barber, an appointment, a balance): card color with a hairline edge. `card-on` marks the one a link pointed at. Settings and facts use `Group` instead.

### Buttons (`Button`)
- **filled** (default): the one main action. **tinted**: every other one. **danger**: removes something for good. `small` is 44px. `linkButton` has the same looks for links.
- Disabled is a see-through fill with gray words, never a faded block.
- Destructive actions in a list are a `Row destructive`.

### Fields and choices
`.field` (one line or a menu to choose from), `.field-area` (several lines), `.pick` / `.pick-on` (a choice), `.tag` (a label that isn't pressable). Labels are gray `text-subhead` above the field, lined up with its text. `Segmented` is for two or three answers side by side. `Switch` is Apple's: blue when on.

### Tabs (`components/tabs.tsx`)
Words only, 20px semibold and 16px apart, the chosen one in ink and the others gray. No underline, no pills. The chosen tab always scrolls into view. Never stack two rows of tabs: use `Segmented` for the second.

### Sheets (`Sheet`)
The page's color over a dimmed page, 36px corners. A round flat close button on the left and the title in the middle; dragging the top bar down closes it. `large` nearly fills the screen, `auto` fits its content. Focus stays inside, Escape closes, and focus returns to the opener.

### Status
Status is always in words. Unread is a blue dot with a label for screen readers.

### Notes that need attention
`.note-warn`: an orange tint, no outline. A paused page, what to change in an application, message warnings.

### Dropdown (`Dropdown` in `components/ui.tsx`)
A flat gray pill with what is chosen and an arrow down; the device's own menu opens on it. Used for sorting, the reviews filter ("All reviews (12)", only answers that would find something), what Notifications and Messages show, and settings in a row.

### Reviews (`components/reviews.tsx`)
The filter, then each review with Report at its end. Reports go to Admin, where "Delete review" takes it down.

### Over photos
`.glass-clear`: on a 55% dim with no blur, white symbols, only over photos.

### Paying (`PaySheet` in `components/in-app-checkout.tsx`)
Deposits and gift cards use the same sheet: saved cards as rows with a check, "Another card, Apple Pay or Google Pay" as the last row, one solid Pay button with the amount. Without saved cards, Stripe's form opens right away. Problems show in a `note-warn` above the button. The iPhone app shows the same thing from `/app/checkout`.

### Gift cards (`components/gift-cards.tsx`)
`GiftFace` is the one ink-colored card: the barber, what's left in 40px, "Gift card". Codes are written ABCD-EFGH-JKLM with a square to scan, always dark on white. A gift card is always for one barber, never for Haircutte as a whole. The code sits after the "#" in links, so no server sees it.

### Subscriptions (`components/subscriptions.tsx`)
A barber's own plans for regulars: a price a month for 1 to 8 visits. They have their own tab on the barber page, right after Services, only when the barber sells one or the client has one. Each is a row: the name, visits and services under it, "$60 a month" at the end. The row opens a sheet with what it covers, the rules in one plain paragraph, and the terms right above the one solid button, which says the price. Once they have it, that place shows "Your subscription" instead. On the booking page it's a switch, on by default, and its own line under Price. Say "subscription" for what clients pay barbers, "plan" or "membership" for what barbers pay us. Cancelling takes two taps and never asks why.

### Offers
Rows under "Offers": the name, who and until when, "10% off" at the end. On the booking page the offer has its own line between Price and Total, in green. Never a banner, a countdown or a crossed-out price. Someone who has been there doesn't see offers for new clients.

### Stripe
Payout forms take the site's colors (`PAYOUT_LOOK` in `components/stripe-payouts.tsx`). Checkout is always drawn white by Stripe, so it sits on its own white card.

### Empty states (`Empty`)
Left-aligned title, one line of text, an optional second button. Never an icon, never centered. When nothing matches a search, say to change the filters; never use an empty list to sell something, like joining as a barber.

### Service categories (`CATEGORIES` in `lib/barbers.ts`)
Eight categories, each with its usual names. Barbers tap a name or type their own; only the category is fixed. Our names show in the reader's language (`offerName`), a barber's own as typed.

### Loading (`Skeleton`)
Card-colored blocks with a soft pulse, shaped like what they replace. Never "Loading…" on its own.

### Toasts
A capsule in ink near the bottom, one short sentence, inside the topmost sheet when one is open. Never for something the person must act on.

### Failed to load (`LoadError`)
Every list or page that reads data has four states: loading (`Skeleton`), empty (`Empty`), failed (`LoadError` with a Try again button) and ready. Never show an empty state for a failed load, and never show "Sign in" or an empty form while the account is still loading (wait for `ready` from `useApp()`).

### Avatars and photo fallbacks
When a person has no photo, `toneOf(id)` in `components/ui.tsx` picks one of 14 hand-picked color pairs (ember, cherry, berry, violet, indigo, ocean, lagoon, mint, olive, caramel, sunset, slate, fern, orchid), stable per id. The pairs span warm and cool so a grid doesn't look all purple. Initials and icons on it are always white, so every pair stays dark enough for white text; check that before adding a new pair. Don't add gray placeholder squares.

### Photos
- Photos sit on `fill` until they load.
- A barber's cuts are 4:5 in a 3-column grid; the first or chosen one is the cover, 4:3 on the card. Tapping one opens it large.
- Profile photos are circles (`Avatar`).

---

## 4. Motion

Utilities are in `components/motion.tsx` and the keyframes in `globals.css`.

| Moment | How |
|---|---|
| Save a barber | Icon pops (`animate-pop`) and fills |
| Toast | `animate-toast` slides up |
| Sheets | `animate-sheet` slides up, backdrop fades |
| Photos | Fade in when loaded |
| Pull to refresh | `PullToRefresh` on Notifications, Messages |

Rules:
- Easing: `ease-ios` = `cubic-bezier(.32,.72,0,1)`. Durations 150–600ms.
- Nothing loops except skeleton pulses.
- Animate only in response to something (an action, a change, a load). No decorative entrance animations on page sections.
- `prefers-reduced-motion` turns all animation off (handled globally in `globals.css`).

---

## 5. Pages at a glance

| Page | Notes |
|---|---|
| First screen (`/sign-in` with nothing after it) | The iPhone app's: the photo across the whole window at every size, the logo in white with its line under it, both centered above the buttons, Create an account, Sign in, Look around first, legal links. Sent there to finish something (`?next=`), it's the form right away. |
| Welcome (`/welcome`) | Once, after making an account: what they came for, how it works, location, notifications. A step the browser was already asked about is left out. |
| Barbers (`/barbers`) | Search (city, name or shop) and one Filters button; every filter is inside its sheet (Near me, Open today, service and the names under it, starting price, language). Under them, a fixed-width Sort dropdown on the left (Recommended, Distance, Price, Rated) and Map on the right. The map fills the screen (`/barbers?view=map`): Back, Filters and "Use my location" float on it, and every barber has a small card at the bottom to swipe through; a card and its pin choose each other; no count of barbers. Recommended puts barbers who can be booked first, then the best rated (weighed by how many reviews), then who's free first. Each barber is a card (`BarberRow`): photo, name (18px) and address (the area unless it's a barbershop); three cuts side by side across the card (2:3, 8px apart), never overlapping, with blank tiles in the page color where there are fewer than three; ··· at the top right (Bookmark, Report, Block; not on your own card), the dots with no circle or padding of their own, ending exactly on the card’s 16px padding; then open or closed (`openText`), stars once there's a review, and the lowest price. The browser is asked for the location once, on the first visit; with it every card shows miles, which doesn't count as a filter. The map has Full screen and Use my location at the top right, a blue dot for where you are, and the chosen barber's small card without cuts (`BarberMini`) over its bottom edge. |
| Barber (`/@username`) | Six photos with a look at the next one 10px away (`Gallery`); the sixth is blurred and says "View all photos", which opens every photo on its own page (`/@username/photos`). Then photo, name, stars once there's a review, years and place; Book (with the price once something is picked), Message and ··· (Save, Share, Report, Block) in the page, not pinned. Tabs in this order, open on Services: Details (About, Where, Hours with the week in one compact block, Policy with the rules and how they take payment, Links; empty ones are left out), Services (grouped by category; tap to pick; Book repeats at the end once something is picked), Subscriptions (only when there are any), Reviews. Rules have no tab of their own: they're Policy, here and on the booking page. No specialties here; search still finds them. The menu bar stays. Only a barbershop shows its address; a private studio shows its city, a mobile barber the city and how far they travel. Demo barbers (`barbers.demo`) say "(Demo)" and take no bookings or messages for the public; an admin sees them without the labels and can book them, up to a greyed-out Pay button. |
| Booking (`/book/[who]`) | One page: services, a strip of days, that day's open times, a note with an example photo, then Review with every price and the barber's rules before the button. A mobile barber's page asks for the client's address first. `?move=` moves an appointment, `?s=` repeats one. |
| Appointments (`/appointments`) | What you booked: Upcoming, Completed, Cancelled. One card for both sides of the chair (`components/appointment.tsx`): Message or Reschedule for active bookings when available, Rate and Book again for finished bookings when available. Other actions are under ··· at the top right, a menu that opens beside the button (`components/pop-menu.tsx`): an icon and plain-weight words on each line, red only for what removes something. Every ··· works this way, never as a sheet. |
| Dashboard (`/dashboard`) | Barbers only. Today (requests first), Calendar (day or week, breaks and time off), Setup (the same pieces as the application, plus time off, payouts and pause), Earnings by month. |
| Application (`/apply`) | Nine steps that save as you go: personal information, professional profile, where you work, portfolio, services, availability, booking preferences, payouts (optional), review and publish. Every step is a tab by name at the top, in any order, with a check when nothing is missing there (`StepTabs`). The last step previews the page, lists what was entered, asks for both confirmations and takes the $50; the page is live right after. |
| Payouts (`/dashboard/payouts`) | Stripe's own forms inside our page, in our colors. Needed only for deposits. |
| Messages, Notifications | The first row (`components/list-top.tsx`): a dropdown on the left (All, Appointments, Messages, Reviews; or Inbox, Unread, Requests), then a broom that clears what is shown, after asking, and the gear. Swipe a line right for read or unread, left to clear or delete (`components/swipe-row.tsx`); with a mouse the same two buttons show on hover. Deleting a conversation hides it for that person only. Notifications in groups: Today, This week, Earlier; new ones keep a blue dot for the visit, and one marked unread by hand stays unread. Tapping a message opens its options (react, copy, unsend). |
| Profile (`/profile`) | You, then Bookmarks and "Become a barber", Settings (Account, Preferences, Notifications, Privacy, Payments, Integrations), For barbers (Business, Booking preferences, Appointment policies, Listing, Payouts, Membership, Professional tools, customer mode), More (Support, Legal, About, Share), and last Log out and Delete account. This page stays a short list: no switches, every line opens its own page. |
| Settings (`/settings/…`) | One page per line, all in `components/settings.tsx` (`SETTINGS`). Only show an option that works today. Payments holds cards, Subscriptions, Gift cards, transactions and receipts. |
| Client subscriptions (`/dashboard/subscriptions`) | New subscription, then one group per plan with "On your page", then Subscribers and Ended. Opening a subscriber shows what's left, Message, Stop renewing and End now. |
| Plan (`/dashboard/plan`) | What they pay and when, switch, update card, cancel, receipts. No plan yet: pick monthly or yearly, then Stripe's form in the page. |
| Your website (`/dashboard/website`, public at `/username`) | On or off, style, background, one of eight colors, a line, what it shows. Everything else comes from the barber page, so nothing is typed twice. |
| Studio (`/dashboard/studio`) | Eight designs filled in from the barber page (`lib/studio.ts` draws them, the screen and the file are the same drawing). Save as a picture, PDF or contact file. |
| Admin (`/admin`) | English only. Barbers (take down, put back, give a plan for free), Drafts, Appointments, Reports, Accounts, Settings. |

### Help with words and photos

- Search takes plain words ("fade under $30 saturday"). What it understood shows in one gray line under the box, never as removable chips. The rules are in `lib/assist.ts`; service words match across the three languages.
- "Write it for me" (`components/write-for-me.tsx`) opens a sheet with a draft made only from what the barber already entered. It never saves by itself: Use this, Another one, or close. On the website the drafts are rules, not AI, so don't call them AI.
- Suggested replies are small gray pills above the message box. A tap puts the words in the box; it never sends.
- The review summary says how many reviews agree on something, and shows only with enough reviews.
- Changing a photo's background (`components/cut-out.tsx`) runs in the browser; the photo isn't sent anywhere for it. It saves as a new photo; the original stays.
- Notifications in the browser are asked for only after a tap: in Welcome or in Profile, Notifications.
- "Add to Apple Wallet" shows on a confirmed appointment on Apple devices, once Wallet is set up in Admin, Settings.

---

## 6. Writing

- Sentence case everywhere. No exclamation marks in the UI.
- Errors say what happened and what to do: "You're offline. Reconnect and try the upload again."
- Never say "free forever" about barbers: say the price: 14 days free, then $14.99 a month or $140.99 a year, no commission.
- Keep an action's name the same through the flow: "Mark complete" leads to "Marked complete".
- Money: `$1,234` with no cents unless the amount has them (`dollars()` in `lib/format.ts`).
- Say barber, client, appointment, deposit, shop. Never partner, session or trainer.
- Times are always on the shop's clock (`lib/i18n.ts`), and "3:00 PM" never breaks across lines.
- Distinguish payment confirmation, funds pending settlement, available balance, and a bank payout on its way.

## Three languages

English, Spanish and French ("tú", neutral Latin American). The English sentence is the key: `t("Pick a time")`, `t("From {price}", { price })`, `count(n, "{n} photo", "{n} photos")`. Translations are in `lib/words/fr.ts` and `es.ts`; `tests/words.test.ts` fails when one is missing. Never build a sentence out of pieces. Leave room: French runs about a third longer than English, so check buttons in French at 390px. Admin and the legal pages are English only.

---

## 7. Accessibility checklist

- No focus rectangles or outlines anywhere (the owner's rule). Secondary controls and fields always show their divider-colored border. Focusing them keeps their existing fill, text and border colors.
- Sheets trap focus and restore it on close.
- Tap targets are at least 44px.
- Text contrast is at least 4.5:1. Reduce Transparency turns the menu bar solid; Increase Contrast strengthens lines and gray text.
- Color is never the only signal (status pills have words, unread dots have `aria-label="Unread"`).
- Images have `alt` text; decorative ones use `alt=""`.

---

## 8. Before you ship a UI change

1. Uses the tokens above (no new grays, no new accent colors).
2. Uses shared components (`Button`, `Sheet`, `Empty`, `Skeleton`, `Group`, `Row`, `Avatar`).
3. Works at 320px, 390px and 1440px wide.
4. Works signed out (private features hidden).
5. Works with the keyboard and with reduced motion, and fits in French.
6. `npx tsc --noEmit` passes.

## Email code authentication

Email confirmation and email sign-in use six-digit codes, not action links. Password changes live at `/profile/password` under Settings and require email reauthentication. Emails have no logo or wordmark header and use system fonts. Code inputs support numeric keyboards, paste, one-time-code autofill, resend cooldowns and inline errors.

Sign in with Apple is the first choice on both Create an account and Sign in, above the email form, with "or use your email" between them. The button is solid (`bg-ink`), as Apple asks. It's hidden until `NEXT_PUBLIC_APPLE_WEB_ID` is set (`lib/apple-web.ts`).

## Navigation

- Pages: Barbers, Appointments (Dashboard for a barber), Messages, Notifications, Profile. Settings, support and legal are lists in Profile that open their own pages; there is no separate menu.
- The way in for barbers is one row in Profile, labeled by `barberCta()` in `lib/links.ts` (Become a barber, Finish your page), and the barbers' section of the homepage. Nowhere else.
- Tabs can be disabled (`disabled` on an option): faded, not focusable with arrow keys, no click.

## Visual change requirements

Follow this guide for every visual request. Reuse the shared components, classes and tokens; don't add product elements nobody asked for. Don't repeat a tab's title inside its panel.

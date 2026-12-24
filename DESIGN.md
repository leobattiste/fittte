# fittte design guide

The reference for anyone (person or AI) changing the UI. Follow it unless the product owner asks for something different, and update this file when a rule changes.

fittte is a marketplace for booking fitness partners: people who train with you, in person. Partners are training buddies, not personal trainers; they give no medical, injury or diet advice. Anyone 18+ can become a partner by completing the partner application and paying a one-time $39 fee, then connecting payouts from Dashboard → Earnings. The ID check is optional and earns an "ID verified" note. The look is the Claude iPhone app's (the owner's reference, Dec 2026), built with Apple's Human Interface Guidelines: near-black page, cards a step lighter, glass only on what floats. The iPhone app (`fittte-app`) uses the same values; change a token in both places.

---

## Public homepage (route `/` only)

The same tokens, cards and buttons as the rest of the site. Simple header without a hamburger that stays at the top with the page fading under it, two-column hero using Hero04 ("Rent a fitness partner.") with two gym photos (Pexels 6456303 and 6551076) and no email field.

- Sections in order: Why fittte?, What you can train together, How it works ("Book a partner, or become one."), FAQs, then the footer with "Get launch updates".
- Features rows (`components/ui/feature-ui-row.tsx`): Partners, Posts, Messages, each with an animated mock panel. Animations play once when scrolled into view and are skipped with reduced motion. No icons.
- How it works: two columns on iPad and desktop (stacked on phones), "For partners" and "For clients", each with its mock panel under the title and numbered 01 to 03 steps.
- Text is 17px. Section labels like "Why fittte?" are 17px gray. FAQs are rows on one card.

## 1. Principles

1. **Three steps of gray.** Page, card, fill, each a little lighter. Depth comes from the step, not from shadows or outlines.
2. **Glass floats, content doesn't.** Glass (`.glass`) is only for header buttons, the desktop navigation, menus, close and back buttons, and the bars you type in at the bottom. Never on cards, rows, fields or ordinary buttons (Apple: no Liquid Glass in the content layer).
3. **Follow the device.** Light and dark both work and follow the system setting. No theme switch of our own (Apple: avoid an app-specific appearance setting).
4. **Rows, not boxes.** Settings, forms and facts are rows on one card under a quiet heading, not a stack of outlined pills.
5. **Color means something.** Blue: on or unread. Green: money. Red: like, or removes something. Orange: a safety or attention note. Everything else is gray.
6. **Plain words.** Sentence case, active voice. Buttons say what happens ("Book", "Mark complete").
7. **Calm motion.** 150–400ms, ease-out, one moment at a time, off with reduced motion.
8. **Signed-out people never see private features** (Settings, Notifications, Messages, Bookings, Dashboard, Report/Block, like and bookmark actions).

---

## 2. Tokens

Values are in `app/globals.css` (light and dark), names in `tailwind.config.ts`. Never write a hex color in a page.

| Token | Dark | Light | Use |
|---|---|---|---|
| `paper` | #191919 | #F4F4F4 | The page, sheets |
| `card` | #202020 | #FFFFFF | Cards, groups of rows, received messages, placeholders |
| `fill` | #2A2A2A | #EBEBEB | Photo placeholders, panels on the homepage |
| `chip` | white 8% | gray 16% | Fields, second buttons, choices, tags |
| `ink` / `muted` / `faint` | #EFEFEF / #9F9F9F / 36% | #191919 / #656565 / 34% | Words; second lines and hints; chevrons |
| `line` | #333333 | #E2E2E2 | Separators between rows |
| `blue`, `money`, `alert`, `danger`, `warn` | | | Only for the meanings above |

`text-paper` is the word color on `bg-ink`.

### Type

The system font: SF Pro on Apple devices, the device's own font elsewhere (SF can't be served from a website). Logo only: Vampiro One, lowercase "fittte", 20px. Sizes are Apple's text styles at the default size.

| Class | Size / line | Use |
|---|---|---|
| `text-largetitle` | 34/41 semibold | Page titles |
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
| Buttons inside cards, choices, round glass buttons | 44px (Apple's smallest target) |
| Rows | at least 52px |
| Icons | Hugeicons, 24px (`components/hi.tsx`; SF Symbols aren't licensed for websites) |

### Layout

**Phones and tablets (under 1024px):** the app column, 430px wide (760px from 768px). Phone layouts must not change when desktop work is done.

**Header:** floats over the page, which fades under it. Phones: round menu button left, logo in the middle, notifications and profile in one capsule on the right (or Sign in). Desktop: logo left, the pages in a glass capsule in the middle, the capsule and the menu button on the right.

**Desktop (1024px+):** content in one of these widths. Shell picks the width from the route (`pageWidth()` in `components/shell.tsx`; the classes are in `globals.css`).

| Class | Max width | Pages | Layout |
|---|---|---|---|
| `page-wide` | 1200px content | Partners, Dashboard, public profiles | Grids: partner cards in 2 columns from `md`, 3 from `xl` |
| `page-pane` | 1200px | Messages | Two panes: list on the left (380–400px), detail on the right. A placeholder fills the right pane when nothing is chosen |
| `page-form` | 960px column | Bookings, Dashboard sub-pages (partner profile editor, payouts) | Single form column |
| `page-narrow` | 680px column | Settings, Admin, Notifications, FAQs, legal, sign-in and the rest | Single reading column |

- Every page starts at the header's left edge. `page-form` and `page-narrow` keep the 1200px container and only cap each direct child (`.page-narrow > *`), so their content is left-aligned, never centered. To let one block run wider (like the legal contents list), give it `lg:!max-w-none`.

- Public profile on desktop: a header band (photo, name, bio, counts, buttons), then the tab content.
- Legal pages on desktop: a Contents list in a 240px column on the right that stays in view.
- Never stretch a control or text block to the full window. If something looks too wide, it belongs in a grid or a narrower width.
- When one block of content has to sit in a different place on phones and desktop, render it twice: once with `lg:hidden` where it goes on phones, once with `hidden lg:block` where it goes on desktop. Both copies come from one shared JSX variable.
- Sheets: bottom sheets on phones, centered 500px dialogs on desktop. The menu (`Sheet menu`) is a glass menu that opens from its button on both.

---

## 3. Components

Shared pieces live in `components/`. Use them instead of rebuilding.

### Group and Row (`components/ui.tsx`)
`Group` is a card of rows with a gray heading above and a small note below. `Row` has an optional icon, a label, a second line, a value and a chevron when it goes somewhere. The line between rows starts where the words start. Loose content inside a Group gets `p-4`. Use `.group-list` for a list of links, `.hairlines` for a list inside a Group, and `.panel` for one block that isn't a list.

### Cards
`.card` is for content you browse or act on (a partner, a post, a booking, a balance): card color with a hairline edge. `card-on` marks the one a link pointed at. Settings and facts use `Group` instead.

### Buttons (`Button`)
- **filled** (default): the one main action. **tinted**: every other one. **danger**: removes something for good. `small` is 44px. `linkButton` has the same looks for links.
- Disabled is a see-through fill with gray words, never a faded block.
- Destructive actions in a list are a `Row destructive`.

### Fields and choices
`.field` (one line or a menu to choose from), `.field-area` (several lines), `.pick` / `.pick-on` (a choice), `.tag` (a label that isn't pressable). Labels are gray `text-subhead` above the field, lined up with its text. `Segmented` is for two or three answers side by side. `Switch` is Apple's: blue when on.

### Tabs (`components/tabs.tsx`)
Words only, 20px semibold, the chosen one in ink and the others gray. No underline, no pills. The chosen tab always scrolls into view. Never stack two rows of tabs: use `Segmented` for the second.

### Sheets (`Sheet`)
The page's color over a dimmed page, 36px corners. A round glass close button on the left and the title in the middle; dragging the top bar down closes it. `large` nearly fills the screen, `auto` fits its content. Focus stays inside, Escape closes, and focus returns to the opener.

### Status
Status is always in words. Unread is a blue dot with a label for screen readers.

### Notes that need attention
`.note-warn`: an orange tint, no outline. Safety notes, "You're hidden from Partners", message warnings.

### Over photos
`.glass-clear`: see-through on a 35% dim, white symbols.

### Stripe
Payout forms take the site's colors in both looks (`payoutLook` in `components/stripe-payouts.tsx`). Checkout is always drawn white by Stripe, so it sits on its own white card.

### Empty states (`Empty`)
Left-aligned title, one line of text, an optional second button. No icons.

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
- Partner photos from the application show on the Activities tab in a 3-column 4:5 grid (4 columns from `sm`); the owner can remove them.
- Post photos are 4:5. Profile photos are a square with 24% corners (`Avatar`), straight.

---

## 4. Motion

Utilities are in `components/motion.tsx` and the keyframes in `globals.css`.

| Moment | How |
|---|---|
| Like / bookmark | Icon pops (`animate-pop`) and fills |
| Follow / Following | Color eases (`transition-colors duration-300 ease-ios`) |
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
| Partners (`/partners`) | Title, one line, search pill + filter button (count badge) + sort button. The filter sheet opens with Category (a row of 76px name-only tiles, selected = dark fill), the chosen category's activities as a checklist, then Location, Time of day, Experience, Fitness goal, Intensity, Environment (gym, outdoors, studio; never a home), Gender ("No preference") and Hourly rate min/max. `/students` redirects here. |
| Categories (`/categories`) | One card per category (1 column on phones, 2 from 640px, 3 on desktop): 48px round outlined icon, bold name, one-line description. Links to `/partners?c=slug`. |
| Posts (`/posts`) | Max-width 560, one-line description under the title, tabs For you / Saved. Partners get a round + button to post. The ··· menu on a card is Delete post (yours) or Report post (others, signed in). Post cards: "@username · time" header, 4:5 photos with round prev/next arrows and a pill indicator, Like / Comment / Share / Bookmark. `/p/[id]` shows the post and comments with a fixed comment bar. |
| Profile (`/@username`) | Buttons Book, Message, ··· (Follow lives in ···). "@username · ID verified" under the name when the live ID check passed. Tabs Training (activities, fitness style, "Book X for" services, rates with minimum booking and notice needed, when and where, reviews), Posts (3-column 4:5 grid), About (About you, Links). |
| Booking sheet | Workout, "In person · $X/hr", date and time, how long (from the partner's minimum booking up to 6 hours), one time or every week (if the partner takes weekly), where to meet, note. Times inside the partner's notice window are refused with a toast. Flagged activities show a safety note. |
| Bookings (`/bookings`) | What you booked as a client. Upcoming / Past tabs, booking cards. Actions follow the session time: before it starts, Pay, Cancel, or Cancel and refund (with a confirm); after it starts, Report a problem (opens the report sheet with booking reasons); after it ends, Mark complete (client or partner), then Leave a review. Partners see Refund client on paid or completed sessions. Paid sessions complete automatically 48 hours after they end unless reported; unanswered or unpaid requests are cancelled once their start time passes. |
| Dashboard (`/dashboard`) | Non-partners see the partner application (`components/partner-application.tsx`): title "Become a partner" (or "Partner application" once a draft exists), one line, then "N of 6 sections complete · Draft saved", then text tabs Personal information, Create your profile, Activities, Services, Availability, Pricing, Submit. Payouts are not in the application; they're set up afterwards from Dashboard → Earnings. Submit is a disabled tab (30% text) until every section is complete. Each panel ends with a "Still needed" card (or "This section is complete.") and Back / Next buttons. Pricing has a "What you take home" card (client pays, fittte fee $0.00, Stripe fee, you receive). Submit has the section checklist, the optional Photo ID card, the $39 application fee card ("Pay $39 and submit") and Ground rules. Partners see stats, then tabs Bookings (Accept / Decline), Partner (summary, Edit, Pause / Go live), Customers, Reviews, Profile. Partner profile editor at `/dashboard/companion`; payouts at `/dashboard/payouts`. |
| Payouts (`/dashboard/payouts`) | Partners manage everything inside fittte (Stripe Express accounts, no Stripe Dashboard link). Until their account can take card payments, the page shows Stripe's embedded onboarding ("Set up payouts"): a one-time Stripe phone check, personal details and bank; business fields are prefilled. After that: balance card (Available and Pending, then Bank and Payout schedule rows), the notification banner, and three equal buttons Payments / Payouts / Account switching between Connect embedded components styled with fittte's tokens. Preview and sandbox notes are one quiet footnote line. |
| Notifications | Groups of rows: Today / This week / Earlier. New items keep a blue dot for the whole visit. |
| Messages | Inbox / Requests text tabs. Conversation: avatar, name, status line and ···, then bubbles on the page (yours in ink, theirs in card color), and the message box on glass at the bottom. |
| Notification settings (`/profile/notifications`) | Notifications page toggles (Message requests, New messages, New followers) and an Email me toggle. Emails go out for bookings, payments, message requests, new messages (never the text) and reviews. |
| Settings (`/profile`) | Account (Edit profile, email, Change password), Partner (Become a partner, Continue partner application or Dashboard; plus Verify your identity once an application exists), plus Notifications, Privacy and Settings tabs. |
| Sign in | Opens as a modal sheet; `/sign-in` also works as a page. Email and password only (no "email me a code" button). "Forgot password?" emails a one-time sign-in code so you can get in and change your password in Settings; 60-second resend cooldown. |
| 404 | Plain title, two buttons. |

---

## 6. Writing

- Sentence case everywhere. No exclamation marks in the UI.
- Errors say what happened and what to do: "You're offline. Reconnect and try the upload again."
- Keep an action's name the same through the flow: "Mark complete" leads to "Marked complete".
- Money: `$1,234` with no cents unless the amount has them (`dollars()` in `lib/format.ts`). Hourly rates read "$22/hr".
- Say partner and client, never student, companion or donor. Partners train with you; they don't coach, treat injuries or give diet advice.
- Distinguish payment confirmation, funds pending settlement, available balance, and a bank payout on its way.

---

## 7. Accessibility checklist

- No focus rectangles or outlines anywhere (the owner's rule). A field shows a thin edge while you type in it.
- Sheets trap focus and restore it on close.
- Tap targets are at least 44px.
- Text contrast is at least 4.5:1 in both looks. Reduce Transparency turns glass solid; Increase Contrast strengthens lines and gray text.
- Color is never the only signal (status pills have words, unread dots have `aria-label="Unread"`).
- Images have `alt` text; decorative ones use `alt=""`.

---

## 8. Before you ship a UI change

1. Uses the tokens above (no new grays, no new accent colors).
2. Uses shared components (`Button`, `Sheet`, `Empty`, `Skeleton`, `Group`, `Row`, `Avatar`).
3. Works at 320px, 390px and 1440px wide, in light and dark.
4. Works signed out (private features hidden).
5. Works with the keyboard and with reduced motion.
6. `npx tsc --noEmit` passes.

## Email code authentication

Email confirmation and email sign-in use six-digit codes, not action links. Password changes live at `/profile/password` under Settings and require email reauthentication. Emails have no logo or wordmark header and use system fonts. Code inputs support numeric keyboards, paste, one-time-code autofill, resend cooldowns and inline errors.

## Navigation

- Menu: Partners, Categories, Posts | Bookings, Messages | Dashboard, Settings | About (a second page of the same menu with a back row: About us, Contact us, Help Center, Legal, Trust & safety). Sign in is in the header, not the menu; the last separator shows only when signed in.
- The partner entry point is labeled by `partnerCta()` in `lib/links.ts`: Become a partner, Continue partner application (a draft exists) or Dashboard. 
- Tabs can be disabled (`disabled` on an option): faded, not focusable with arrow keys, no click.
- Edit profile: About you = City, State, Fitness goals, Favorite activities (up to 25, from the activity catalog), Languages (up to 10). Links = Instagram, Strava, Website (only http(s) links are saved or shown).

## Visual change requirements

Follow this guide for every visual request. Reuse the shared components, classes and tokens; don't add product elements nobody asked for. Don't repeat a tab's title inside its panel.

## Catalog

- 12 categories, 76 activities in `lib/companions-catalog.ts`. Partners pick activities from up to 3 categories; partner cards list main categories only.
- Sessions are in person only. One hourly rate per partner.
- Some activities carry an injury safety note, shown in the editor when picked and in the booking sheet.

## Admin (`/admin`)

Tabs: Reports, Accounts, Applications, Payments, Launch. Suspending always opens a sheet that says what will happen first; paid sessions are never refunded automatically. Launch holds the switch that turns the homepage from the launch list to "Find a partner".

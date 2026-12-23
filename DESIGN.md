# fittte design guide

The reference for anyone (person or AI) changing the UI. Follow it unless the product owner asks for something different, and update this file when a rule changes.

fittte is a marketplace for booking fitness partners: people who train with you, in person. Partners are training buddies, not personal trainers; they give no medical, injury or diet advice. Anyone 18+ can become a partner by completing the partner application and paying a one-time $39 fee, then connecting payouts from Dashboard → Earnings. The ID check is optional and earns an "ID verified" note. The look is calm, flat and monochrome. It is a website that feels like a native phone app.

---

## Public homepage (route `/` only)

Use the app's monochrome palette, Switzer type, the Vampiro One wordmark, 46px rounded controls and Hugeicons. Simple header without a hamburger, two-column hero using Hero04 ("Rent a fitness partner.") with two gym photos (Pexels 6456303 and 6551076) and no email field.

- Sections in order: Why fittte?, What you can train together, How it works ("Book a partner, or become one."), FAQs, then the footer with "Get launch updates".
- Features rows (`components/ui/feature-ui-row.tsx`): Partners, Posts, Messages, each with an animated mock panel. Animations play once when scrolled into view and are skipped with reduced motion. No icons.
- How it works: two columns on iPad and desktop (stacked on phones), "For partners" and "For clients", each with its mock panel under the title and numbered 01 to 03 steps.
- Homepage descriptions, buttons, nav links, FAQ questions and form fields are 16px. Section labels like "Why fittte?" are 12px gray.

## 1. Principles

1. **Monochrome first.** White page, near-black text, light gray lines. Color only carries meaning (money, status, unread, likes).
2. **Flat.** No shadows, no blur, no gradients on UI chrome. Separate things with 1px borders, not fills.
3. **Borders over fills.** Secondary controls are outlined, never gray-filled. Only primary buttons and selected filter pills are filled (black). Navigation tabs are text on a shared gray underline with a black selected segment.
4. **Plain words.** Sentence case, active voice, name things the way a partner or client would. Buttons say what happens ("Book", "Mark complete").
5. **Calm motion.** Short (150–600ms), ease-out, one moment at a time. Everything respects reduced motion.
6. **Signed-out people never see private features** (Settings, Notifications, Messages, Bookings, Dashboard, Report/Block, like and bookmark actions).

---

## 2. Tokens

Defined in `tailwind.config.ts` and `app/globals.css`.

### Color

| Token | Value | Use |
|---|---|---|
| `cream` | `#FFFFFF` | Page and surface background (yes, "cream" is white) |
| `forest` | `#161616` | Primary text, icons, primary buttons, selected pills |
| `charcoal-60` | `rgba(26,26,26,.7)` | Secondary text, hints, meta lines, placeholders |
| `line` | `#DCDCDC` | Every border and separator |
| `money` | `#1F8A4C` | **Money only**: earnings, payout balances |
| `money-50` | `#E8F5EC` | Reserved light tint for money (not used yet) |
| `status-live` | `#1F8A4C` | Live status pill |
| `status-review` | `#B26B00` | In review status pill |
| `status-changes` | `#D92D20` | Needs changes status pill |
| `status-closed` | `#8A8A8A` | Closed status pill |
| `alert` | `#E5484D` | Unread dots and unread counts only |
| `#D92D20` (inline) | | Destructive text: Delete, Sign out, Cancel booking, inline errors |

Rules:
- Primary buttons (Book, Pay) stay black. Do not color primary buttons.
- Never use `money` for anything that isn't money.
- Status color always comes with the status in words. Color is never the only signal.

### Type

Font: **Switzer** (body and headings). Logo only: **Vampiro One** (Google Fonts), lowercase "fittte", 20px.

| Class | Size / line | Use |
|---|---|---|
| `text-largetitle` | 35/42 semibold | Page titles ("Partners", "Notifications") |
| `text-title1` | 28/34 | Big moments |
| `text-title2` | 22/28 semibold | Section titles |
| `text-title3` | 18/24 semibold | Section headings, form questions |
| `text-headline` | 18/24 semibold | Emphasized labels |
| `text-body` | 16/24 | Default text, controls |
| `text-xs` | 12/16 regular | Partner card meta line, "@username · time" on posts |
| `text-subhead` | 16/24 | Secondary text, descriptions |
| `text-footnote` | 16/24 | Hints, meta, pills |
| `text-caption` | 16/24 | Timestamps, tiny labels |

- Controls (buttons, pills, inputs) use **regular** weight. Content (titles, names, amounts) uses **semibold (600)**.
- Semibold (600) is the maximum text weight throughout the site. Legacy bold, extrabold and black utility classes resolve to 600. Rich-text bold emphasis remains semantically intact and renders as semibold.
- Use `tabular-nums` on numbers that animate or change.
- No all-caps labels, no eyebrows above headings.

### Spacing and shape

| Thing | Value |
|---|---|
| Page side padding | 16px (`px-4`) |
| Space under the header | 30px |
| Between page sections | 28px (`mt-7`) |
| Between cards in a list | 10px (`gap-[10px]`) |
| Card radius / padding | 20px / 16px (`rounded-[20px] p-4`) |
| Images inside cards | 14px radius |
| Controls (buttons, inputs, pills, selects) | 46px tall, fully round |
| Small in-card buttons | 38px tall |
| Icons | Hugeicons, 24px, stroke 1.7 (`components/hi.tsx`) |

### Layout

**Phones and tablets (under 1024px):** the app column, 430px wide (760px from 768px). Phone layouts must not change when desktop work is done.

**Desktop (1024px+):** a full-width header, then content in one of these widths. Shell picks the width from the route (`pageWidth()` in `components/shell.tsx`; the classes are in `globals.css`).

| Class | Max width | Pages | Layout |
|---|---|---|---|
| `page-wide` | 1200px content | Partners, Dashboard, public profiles | Grids: partner cards in 2 columns from `md`, 3 from `xl` |
| `page-pane` | 1200px | Messages, Settings, Admin | Two panes: list on the left (380–400px), detail on the right. A placeholder fills the right pane when nothing is chosen |
| `page-form` | 960px column | Bookings, Dashboard sub-pages (partner profile editor, payouts) | Single form column |
| `page-narrow` | 680px column | Notifications, FAQs, legal, sign-in and the rest | Single reading column |

- Every page starts at the header's left edge. `page-form` and `page-narrow` keep the 1200px container and only cap each direct child (`.page-narrow > *`), so their content is left-aligned, never centered. To let one block run wider (like the legal contents list), give it `lg:!max-w-none`.

- The header content lines up with the wide, split and pane edges. Header links on desktop: Partners, Bookings, Messages. The menu icon opens a dropdown under it.
- Public profile on desktop: a header band (photo, name, bio, counts, buttons) with a border under it, then the tab content.
- Legal pages on desktop: a Contents list in a 240px column on the right that stays in view.
- Never stretch a control or text block to the full window. If something looks too wide, it belongs in a grid or a narrower width.
- When one block of content has to sit in a different place on phones and desktop, render it twice: once with `lg:hidden` where it goes on phones, once with `hidden lg:block` where it goes on desktop. Both copies come from one shared JSX variable.
- Sheets: bottom sheets on phones, centered 480px dialogs on desktop (`.sheet-panel`). The menu uses `desktopMenu` and becomes a dropdown.

---

## 3. Components

Shared pieces live in `components/`. Use them instead of rebuilding.

### Buttons (`Button` in `components/ui.tsx`)
- **Primary** (`variant="filled"`, default): black fill, white text. One per view where possible.
- **Secondary** (`variant="tinted"`): white with `line` border.
- Settings section labels (`Group header`) are 15px semibold black, not small gray.
- **Disabled** never fades the whole button. Filled becomes a light gray fill (`cream-200`) with muted text; outlined keeps its border with muted text. Don't add `opacity` to disabled buttons.
- A page action like Save sits in the title row, right of the title (`NavBar right`), as a filled pill. No floating text buttons above the title.
- Destructive actions: plain text button in `#D92D20`, no fill.
- Side-by-side pairs (Back / Continue) split the width equally.

### Pills and tabs
- Unselected: `border-line`, black text.
- Selected: black fill, white text.

### Inputs and selects
- 46px, fully round, `border-line`, placeholder in `charcoal-60`.
- Selects use `appearance-none` with a `ChevronDown` icon on the right.
- Eye icon sits inside password fields.
- Every control needs an accessible name: a visible label linked with `aria-labelledby`, or `aria-label`.

### Cards
- **Partner card** (`PartnerCard` in `app/partners/page.tsx`): bordered card with photo, name, main categories, and a 12px meta line ("$22/hr · Orlando, FL", plus " · ID verified" when the live ID check passed).
- **Post card** (`components/post-card.tsx`): bordered 20px card, 12px padding, photos with 14px corners.
- **Booking card** (`components/booking-list.tsx`): bordered card with status line, amount and the actions for that status.
- Other cards: `rounded-[20px] border border-line p-4`, white.

### Status pill (`StatusPill`)
Outlined pill in the status color, always with the status in words (for example Draft, Live, Paused).

### Sheets (`Sheet` in `components/ui.tsx`)
- Bottom sheet, white, 20px top corners, drag handle. Detents: `large`, `medium`, `auto` (fits content).
- Moves focus inside, traps Tab, closes on Escape, returns focus to the opener, locks page scroll.
- Uses a native modal dialog so covered content is inert. Nested sheets keep focus and scroll locked until the last sheet closes.
- Use for menus, sign in, Book, Report, Edit profile, the post composer. The main menu uses a 380px right-side drawer on desktop and a bottom sheet on mobile; other sheets stay 430px wide.

### Empty states (`Empty`)
Left-aligned title, one line of text, an optional secondary button. **No icons.**

### Loading (`Skeleton`)
Gray `#F1F1F1` blocks with a soft pulse, shaped like the content they replace. Never show "Loading…" text on its own.

### Toasts
Black pill near the bottom. It slides up, then fades out. One short sentence. Never use a toast for something the person must act on.
While a sheet is open, the toast renders inside the topmost native dialog so feedback stays visible above the backdrop. It moves back to the parent sheet or page when that sheet closes.

### Failed to load (`LoadError`)
Every list or page that reads data has four states: loading (`Skeleton`), empty (`Empty`), failed (`LoadError` with a Try again button) and ready. Never show an empty state for a failed load, and never show "Sign in" or an empty form while the account is still loading (wait for `ready` from `useApp()`).

### Avatars and photo fallbacks
When a person has no photo, `toneOf(id)` in `components/ui.tsx` picks one of 14 hand-picked color pairs (ember, cherry, berry, violet, indigo, ocean, lagoon, mint, olive, caramel, sunset, slate, fern, orchid), stable per id. The pairs span warm and cool so a grid doesn't look all purple. Initials and icons on it are always white, so every pair stays dark enough for white text; check that before adding a new pair. Don't add gray placeholder squares.

### Photos
- Photos fade in on load (the `.img-fade` class).
- Partner photos from the application show on the Activities tab in a 3-column 4:5 grid (4 columns from `sm`); the owner can remove them.
- Post photos are 4:5. Profile photos use the profile shape: 22% rounded corners, tilted -4° (`Avatar`).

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
| Partners (`/partners`) | Title, one line, search pill + filter button (count badge) + sort button. The filter sheet opens with Category (a row of 76px name-only tiles, selected = dark fill), the chosen category's activities as a checklist, then Location, Time of day, Experience, Fitness goal, Intensity, Environment, Gender ("No preference") and Hourly rate min/max. `/students` redirects here. |
| Categories (`/categories`) | One bordered card per category (1 column on phones, 2 from 640px, 3 on desktop): 48px round outlined icon, bold name, one-line description. Links to `/partners?c=slug`. |
| Posts (`/posts`) | Max-width 560, one-line description under the title, tabs For you / Saved. Partners get a round + button to post. The ··· menu on a card is Delete post (yours) or Report post (others, signed in). Post cards: "@username · time" header, 4:5 photos with round prev/next arrows and a pill indicator, Like / Comment / Share / Bookmark. `/p/[id]` shows the post and comments with a fixed comment bar. |
| Profile (`/@username`) | Buttons Book, Message, ··· (Follow lives in ···). "@username · ID verified" under the name when the live ID check passed. Tabs Training (activities, fitness style, "Book X for" services, rates with minimum booking and notice needed, when and where, reviews), Posts (3-column 4:5 grid), About (About you, Links). |
| Booking sheet | Workout, "In person · $X/hr", date and time, how long (from the partner's minimum booking up to 6 hours), one time or every week (if the partner takes weekly), where to meet, note. Times inside the partner's notice window are refused with a toast. Flagged activities show a safety note. |
| Bookings (`/bookings`) | What you booked as a client. Upcoming / Past tabs, booking cards. Actions follow the session time: before it starts, Pay, Cancel, or Cancel and refund (with a confirm); after it starts, Report a problem (opens the report sheet with booking reasons); after it ends, Mark complete (client or partner), then Leave a review. Partners see Refund client on paid or completed sessions. Paid sessions complete automatically 48 hours after they end unless reported; unanswered or unpaid requests are cancelled once their start time passes. |
| Dashboard (`/dashboard`) | Non-partners see the partner application (`components/partner-application.tsx`): title "Become a partner" (or "Partner application" once a draft exists), one line, then "N of 6 sections complete · Draft saved", then text tabs Personal information, Create your profile, Activities, Services, Availability, Pricing, Submit. Payouts are not in the application; they're set up afterwards from Dashboard → Earnings. Submit is a disabled tab (30% text) until every section is complete. Each panel ends with a "Still needed" bordered box (or "This section is complete.") and Back / Next buttons. Pricing has a "What you take home" card (client pays, fittte fee $0.00, Stripe fee, you receive). Submit has the section checklist, the optional Photo ID card, the $39 application fee card ("Pay $39 and submit") and Ground rules. Partners see stats, then tabs Bookings (Accept / Decline), Partner (summary, Edit, Pause / Go live), Customers, Reviews, Profile. Partner profile editor at `/dashboard/companion`; payouts at `/dashboard/payouts`. |
| Payouts (`/dashboard/payouts`) | Partners manage everything inside fittte (Stripe Express accounts, no Stripe Dashboard link). Until their account can take card payments, the page shows Stripe's embedded onboarding ("Set up payouts"): a one-time Stripe phone check, personal details and bank; business fields are prefilled. After that: balance card (Available and Pending, then Bank and Payout schedule rows), the notification banner, and three equal buttons Payments / Payouts / Account switching between Connect embedded components styled with fittte's tokens. Preview and sandbox notes are one quiet footnote line. |
| Notifications | Grouped Today / This week / Earlier. New items get a black border and an `alert` dot for the whole visit. |
| Messages | Inbox / Requests text tabs. Conversation: header card (avatar, name, status line, ···), messages in a bordered card, fully rounded bubbles, a three-dot button per message. |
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

- No focus rectangles or outlines anywhere (buttons, rows, sheets, close buttons). Only a text field's own border turns black while you type in it (`globals.css`).
- Sheets trap focus and restore it on close.
- Tap targets are at least 38px, usually 46px.
- Color is never the only signal (status pills have words, unread dots have `aria-label="Unread"`).
- Images have `alt` text; decorative ones use `alt=""`.

---

## 8. Before you ship a UI change

1. Uses the tokens above (no new grays, no new accent colors).
2. Uses shared components (`Button`, `Sheet`, `Empty`, `Skeleton`, `StatusPill`, `Avatar`).
3. Works at 320px, 390px and 1440px wide.
4. Works signed out (private features hidden).
5. Works with the keyboard and with reduced motion.
6. `npx tsc --noEmit` passes.

## Email code authentication

Email confirmation and email sign-in use six-digit codes, not action links. Password changes live at `/profile/password` under Settings and require email reauthentication. Emails have no logo or wordmark header and use system fonts. Code inputs support numeric keyboards, paste, one-time-code autofill, resend cooldowns and inline errors.

## Navigation

- Menu: Partners, Categories, Posts | Bookings, Messages | Dashboard, Settings | About (opens its own sheet with a back chevron and centered title: About us, Contact us, Help Center, Legal, Trust & safety). Sign in is in the header, not the menu; the last separator shows only when signed in.
- The partner entry point is labeled by `partnerCta()` in `lib/links.ts`: Become a partner, Continue partner application (a draft exists) or Dashboard. Desktop header items are at least 96px (128px from `xl`) and never wrap.
- Tabs can be disabled (`disabled` on an option): 30% text, not focusable with arrow keys, no click.
- All navigation tabs use `components/tabs.tsx`: centered words in equal-width items, no pills or icons, a continuous 1px `line` underline with only the selected segment black. Narrow screens scroll the tab strip horizontally.
- Type scale: regular text is 16px. Every page title uses `text-largetitle`: 35px on phones, 45px from 768px up. Section titles stay 22px, sheet titles 20px.
- Edit profile: About you = City, State, Fitness goals, Favorite activities (up to 25, from the activity catalog), Languages (up to 10). Links = Instagram, Strava, Website (only http(s) links are saved or shown).

## Visual change requirements

Follow the existing design system for every visual request and every element. Reuse existing components, tokens and patterns; do not introduce unrequested product elements or new designs. Tab items have equal widths, left-aligned words and no horizontal padding. Keep the shared gray underline and black selected segment. Do not repeat tab titles inside panels; Settings retains small text-subhead semibold headings. Group section headings align with the content edge without an extra left inset.

Profile detail subheadings such as Location, Fitness goals, Favorite activities and link labels use muted `text-charcoal-60` at 16px regular weight (`text-subhead font-normal`), without bold or semibold. Section headings and body values retain their existing colors.

- Profile About uses plain, unboxed About you / Links groups matching Edit profile categories, with no card borders or inner padding. Detail labels and small headings use the existing 18px semibold headline style; values and helper text retain body styling. Public profiles show follower/following counts without a supported count. Settings moves Help and legal, Admin access, Sign out and Delete account into the Settings tab. Settings tab links use touch-action manipulation and release input focus when navigating to avoid unintended touch zoom/keyboard carryover; native form text remains at least 16px.

- Current typography: paragraphs, body values, helper text, tabs and regular controls are 16px; muted profile subheadings remain gray and regular at 16px. Partner card meta lines use 12px (`text-xs font-normal`). Existing semibold headings retain their sizes. Native form inputs stay at least 16px to avoid mobile focus zoom. This supersedes earlier 18px body/minimum-size notes.

## Catalog

- 12 categories, 76 activities in `lib/companions-catalog.ts`. Partners pick activities from up to 3 categories; partner cards list main categories only.
- Sessions are in person only. One hourly rate per partner.
- Some activities carry an injury safety note, shown in the editor when picked and in the booking sheet.

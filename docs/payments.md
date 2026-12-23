# Payments

fittte uses Stripe for booking payments (Connect, direct charges), the one-time $39 partner fee and the partner ID check.

## Connect setup for new accounts

| Setting | Value |
| --- | --- |
| API | Accounts v2 (`POST /v2/core/accounts`) |
| Dashboard | `express`: partners use Connect embedded components inside fittte; Stripe shows a one-time phone check (Stripe user authentication) |
| Configurations | `merchant` (card payments) and `customer` |
| Fees | `fees_collector: application` — Stripe bills fittte; fittte passes the 2.9% + 30¢ card fee on as the application fee |
| Losses | `losses_collector: stripe` — Stripe covers unrecovered negative balances and collects identity requirements (`requirements_collector: stripe`) |
| Charge type | Direct charges on the partner's account (`Stripe-Account` header) |
| Onboarding | Embedded (`account_onboarding` component), `currently_due` fields only, future requirements omitted. Business fields are prefilled (individual, MCC 7999, product description, fittte profile URL, email), so partners enter only personal details and a bank |

`application_fee_amount` is only fittte's cut (`PLATFORM_FEE_CENTS` in `lib/booking-payments.ts`, currently 0, so it isn't sent).

## Partner setup (the partner application)

Non-partners see the application on `/dashboard` (`components/partner-application.tsx`). It is saved as a draft on the account (`save_partner_application`, autosaved 800ms after each change) and checked by the same rules in the browser (`lib/partner-draft.ts`) and the database (`private.partner_draft_problems`).

1. Six tabs (personal information, profile, activities, services, availability, pricing) fill the draft; Submit is the seventh tab. Full name, date of birth and phone number stay in `private.partner_applications`; nothing in the draft is public.
2. Payouts are not part of the application (since 2026-12-19). After submitting, partners open Dashboard → Earnings (`/dashboard/payouts`); the dashboard shows a "You're hidden from Partners · Set up payouts" banner until the account can take card payments. fittte creates the connected account (`POST /api/stripe/connect`) prefilled from the application's personal details (`server_partner_personal`: name, date of birth, phone, city, state) plus email, statement descriptor (WWW.FITTTE.COM / FITTTE) and support details (support@fittte.com, +1 321-236-2250, profile URL), then mounts embedded onboarding. Partners are listed only when `partner_can_be_paid` is true.
3. Submit opens once every section is complete. Photo ID verification is optional (Stripe Identity, platform account; also in Settings). It shows an "ID verified" badge only when it passed in live mode.
4. The one-time $39 application fee (`POST /api/partner/fee`, embedded Checkout on the platform account) is refused until the draft is complete. The webhook records it with `server_mark_partner_fee` only when `amount_total` is 3900 USD, and records whether it was a live payment.
5. Recording a live fee runs `finalize_partner_application`: it copies the draft to the public profile and partner profile and lists the partner. Test-mode fees and test-mode ID checks are kept but never list anyone. If the draft changed and is incomplete when the fee lands, the partner finishes it and taps Submit (`submit_partner_application`).
6. `POST /api/stripe/account-session` returns only an Account Session client secret. The browser never sends an account ID.

A partner can take payments only when `configuration.merchant.capabilities.card_payments.status` is `active` (Accounts v2). The app never relies on `charges_enabled` or on reaching a return URL.

## Booking payments

1. A client requests a session. Nothing is charged.
2. When the partner accepts, the client pays in the app with embedded Stripe Checkout (`ui_mode: embedded_page`), created on the partner's connected account. The amount comes from the booking record on the server, in cents, with an idempotency key.
3. The money lands in the partner's Stripe balance. The partner is the merchant of record.
4. "Mark complete" moves no money; it closes the booking and opens reviews.
5. Refunds (`/api/bookings/refund`) run on the partner's account and come out of their balance. Disputes do too.
6. Weekly series: the first Checkout saves the card on the partner's account. `/api/cron/series` (Vercel Cron, `CRON_SECRET`) charges it off-session 1 to 2 days before each session, only if the partner's account is still ready.

## Webhook

`/api/stripe/webhook` verifies every signature and rejects anything it can't verify. Each event ID is recorded after it's handled, so repeats are skipped.

Each deployment registers its own destinations with `GET /api/stripe/webhook-setup`, which stores the signing secrets server-side (`private.stripe_webhook_secrets`) and never returns them. In production it only answers on the protected `*.vercel.app` deployment URL and points Stripe at `NEXT_PUBLIC_SITE_URL`; on previews (sandbox keys) it uses Vercel's automation bypass secret. Secrets in environment variables still work too.

| Destination | Secret | Events |
| --- | --- | --- |
| Platform (snapshot) | `STRIPE_WEBHOOK_SECRET` | `identity.verification_session.*`, `checkout.session.completed` / `async_payment_succeeded` (application fee, which also submits the application) |
| Connected accounts (snapshot) | `STRIPE_CONNECT_WEBHOOK_SECRET` | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`, `payout.failed`, `account.updated` |
| Connected accounts (thin, v2) | `STRIPE_THIN_WEBHOOK_SECRET` | `v2.core.account.updated`, `v2.core.account[requirements].updated`, `v2.core.account[configuration.merchant].capability_status_updated`, `v2.core.account[configuration.customer].capability_status_updated` |

Create each destination on API version `2026-11-18.endive` (pinned in `lib/server.ts`).

Local testing (sandbox keys only; the CLI prints one signing secret, set it as `STRIPE_WEBHOOK_SECRET`):

```sh
stripe listen --forward-to localhost:3000/api/stripe/webhook \
  --forward-connect-to localhost:3000/api/stripe/webhook \
  --forward-thin-to localhost:3000/api/stripe/webhook --thin-events '*'
```

## Configuration

| Variable | Purpose |
| --- | --- |
| `STRIPE_MODE` | `sandbox` or `live`. Must match the key modes. |
| `STRIPE_SECRET_KEY` | Server-only Stripe key. |
| `STRIPE_PUBLISHABLE_KEY` | Public key for Connect embedded components. |
| `STRIPE_WEBHOOK_SECRET` / `STRIPE_CONNECT_WEBHOOK_SECRET` / `STRIPE_THIN_WEBHOOK_SECRET` | Signing secrets, one per event destination. |
| `SERVER_SECRET` | Guard for privileged database functions. |
| `SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase secret key used by API routes, synced to Production by the Supabase ↔ Vercel integration. When unset (e.g. Preview), the server fetches the project's secret key once per instance from the Supabase Management API with `SECRET_TOKEN` / `SUPABASE_ACCESS_TOKEN`. `server_*` functions are callable only with this key; `/api/health/server-key` reports whether it is in use. |
| `CRON_SECRET` | Authenticates the weekly-series cron. |
| `NEXT_PUBLIC_SITE_URL` | HTTPS origin for Stripe return URLs. |

## Sandbox acceptance test

1. Onboard a test partner with Stripe's test values: date of birth `1901-01-01`, address line `address_full_match`, SSN last 4 `0000`, routing `110000000`, account `000123456789`. Check that `card_payments` becomes `active`.
2. Book and pay with `4242 4242 4242 4242`. The payment appears in the partner's Payments tab.
3. Cancel and refund it; the booking shows Refunded.
4. Pay another booking with `4000 0000 0000 0259`; the dispute marks the booking Disputed.

`node scripts/stripe-sandbox-smoke.mjs` checks sandbox key access and refuses live keys.

## Fees partners see

fittte charges no booking fee and takes no commission (`PLATFORM_FEE_CENTS = 0`). New partner accounts are Stripe-managed Express accounts with platform pricing (`fees_collector: application`, `losses_collector: stripe`), so Stripe bills its processing fee to fittte; fittte passes exactly Stripe's standard US card fee on to the partner as the application fee (`cardProcessingFee`: 2.9% + 30¢). Partners' take-home matches the Pricing tab. Older Stripe-managed accounts (`fees_collector: stripe`) already pay Stripe directly, so they get no application fee. Refunds don't return the card fee (`refund_application_fee: false`), the same as Stripe keeping its fee. International-card surcharges and the $15 dispute fee are paid by fittte. Fully platform-managed accounts (`dashboard: none`, `losses_collector: application`) were tried and dropped on 2026-12-19: Stripe requires the platform to accept negative-balance liability first, and fittte would have to collect identity updates itself. The custom direct-deposit form that went with them was removed. If such an account exists, account sessions still disable Stripe authentication for it and require an email code within 15 minutes. Bank and identity data stay inside Stripe’s embedded fields.

## Partner earnings dashboard

The Earnings page at `/dashboard/payouts` uses live, account-scoped balance and payout data. Available funds and pending earnings are distinct from completed booking totals. Partners open withdrawal, payment history, account details, financial document, balance and notification tools on separate Fittte routes. Each route requests only its matching Connect component. Bank and identity details are collected by secure embedded components; Stripe-managed accounts use Stripe's own authentication. Required Stripe compliance notices and agreements remain visible. No change to the existing direct-charge payment architecture.

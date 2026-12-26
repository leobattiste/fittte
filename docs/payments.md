# Money

Three things move money. Amounts always come from the database, never from the page.

**The $50 application fee** (`lib/barber-fee.ts`, `/api/barber/fee`). Paid once to the platform account, at the last step, once every part is filled in and both confirmations are on. Stripe's event puts the page live. Nobody reviews it. A refund or chargeback takes it down. An admin can waive it.

**Deposits** (`lib/deposits.ts`, `/api/appointments/pay`). A direct charge on the barber's own Stripe account, so the money is theirs and Stripe's card fee (2.9% + 30¢) comes out of it. We take nothing. Each service has none, $10 or the full price.
- A time with a deposit is `held` until it's paid. The hold runs out by itself and the time opens again.
- Paid after the hold ran out and someone else has the time: sent back at once.
- The client cancels before the barber's limit (2, 6, 12, 24 or 48 hours), or the barber cancels: refunded in full. Later, or a missed visit: the barber keeps it.
- Refunds start from `/api/appointments/refund`; `/api/cron/daily` sends any that didn't go through.

**The rest** is paid in person and never passes through here.

## Barbers' accounts

Stripe Connect Express accounts with Stripe's own forms inside `/dashboard/payouts` (`lib/stripe-connect.ts`). Only barbers who want deposits need one.

## Webhooks

Each deployment registers its own destinations with `GET /api/stripe/webhook-setup`, which stores the signing secrets server-side (`private.stripe_webhook_secrets`) and never returns them. In production it only answers on the protected `*.vercel.app` deployment URL and points Stripe at `NEXT_PUBLIC_SITE_URL`. Every event is recorded once, so a repeated one changes nothing.

Use sandbox keys everywhere but production.

# Money

Three things move money. Amounts always come from the database, never from the page.

**The barber plan** (`lib/barber-plan.ts`, `/api/barber/plan`, `/dashboard/plan`). $14 a month or $140 a year on the platform account, 7 days free the first time. A page is public while the plan runs (`private.hb_plan_ok`). Stripe's checkout event, the return from the form and a daily check all keep our copy right; add `customer.subscription.updated` and `customer.subscription.deleted` to the live webhook to hear about changes at once.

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

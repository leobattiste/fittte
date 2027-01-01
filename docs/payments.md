# Money

Four things move money. Amounts always come from the database, never from the page.

**Barber membership.** The website uses Stripe Checkout for $14.99 monthly or $140.99 yearly in USD. The annual plan saves $38.89 against twelve monthly payments. Eligible customers get 14 days free on the website and on iPhone. Stripe's checkout and subscription webhooks keep the membership current, with the daily job as a fallback.

The iPhone app uses StoreKit for monthly and yearly subscriptions and displays Apple's current prices in the customer's currency. Both providers grant access to the same barber account and use `private.hb_plan_ok` to determine whether a barber can publish. Apple handles billing, renewals and refunds for its purchases. Stripe handles those for website purchases. The site and app show who manages a barber's active plan.

### App Store Connect setup

1. In [Haircutte in App Store Connect](https://appstoreconnect.apple.com/apps/6851305653/distribution), create two auto-renewable products in the same subscription group and level. Use `com.haircutte.barber.monthly` for one month and `com.haircutte.barber.yearly` for one year. Set the U.S. base prices to $14.99 and $140.99. Keep Family Sharing off because membership belongs to one barber account.
2. In Users and Access → Integrations → In-App Purchase, create an In-App Purchase key. Set `APP_STORE_IAP_KEY`, `APP_STORE_IAP_KEY_ID` and `APP_STORE_IAP_ISSUER_ID` in the website's Vercel production environment. Use a sensitive variable for the private key. Redeploy for the key to take effect.
3. Set both notification URLs to `https://www.haircutte.com/api/apple/notifications`, using Version 2. The server checks Apple's signature and reads the current subscription status directly from Apple before updating membership. Use Apple's test notification to confirm delivery.
4. To test through TestFlight or App Review, set `APP_STORE_SANDBOX_USER_IDS` to the comma-separated Haircutte user IDs of the designated test barbers. Test purchase, restore, cancel and renewal from a signed build. Submit both products with the app version.

**Deposits** (`lib/deposits.ts`, `/api/appointments/pay`). A direct charge on the barber's own Stripe account, so the money is theirs and Stripe's card fee (2.9% + 30¢) comes out of it. We take nothing. Each service has none, $10 or the full price.
- A time with a deposit is `held` until it's paid. The hold runs out by itself and the time opens again.
- Paid after the hold ran out and someone else has the time: sent back at once.
- The client cancels before the barber's limit (2, 6, 12, 24 or 48 hours), or the barber cancels: refunded in full. Later, or a missed visit: the barber keeps it.
- Refunds start from `/api/appointments/refund`; `/api/cron/daily` sends any that didn't go through.

**Client subscriptions** (`lib/client-subs.ts`, `/api/subscriptions`). A barber sells clients a number of visits for one price a month. It's a Stripe subscription on the barber's own account, so the money is theirs. Stripe's fees come out of each payment: 2.9% + 30¢ for the card and 0.7% for Stripe Billing, 3.6% + 30¢ together. We take nothing.
- The barber picks a name, 1 to 8 visits, $5 to $1,000 and the services. Changes only reach new subscribers: a client keeps what they signed up for.
- Each paid month fills the visits. What isn't used doesn't move to the next month. One visit covers every included service in that appointment, and anything else is paid as usual.
- The visit is taken when they book. It goes back when the barber declines or cancels, or the client cancels in time. A late cancel uses it. A missed visit follows the barber's own rule.
- A client cancels for the end of the month and can take it back until then. A barber can stop the renewal, or end it now and send the month back.
- A failed payment stops new bookings until the card is fixed. After 21 days it ends.
- `/api/cron/daily` stops renewals when the barber is no longer live, or either one blocked the other, and checks with Stripe the ones whose month is over.

**The rest** is paid in person and never passes through here.

## Barbers' accounts

Stripe Connect Express accounts with Stripe's own forms inside `/dashboard/payouts` (`lib/stripe-connect.ts`). Only barbers who want deposits, gift cards or client subscriptions need one.

## Webhooks

Each deployment registers its own destinations with `GET /api/stripe/webhook-setup`, which stores the signing secrets server-side (`private.stripe_webhook_secrets`) and never returns them. In production it only answers on the protected `*.vercel.app` deployment URL and points Stripe at `NEXT_PUBLIC_SITE_URL`. Every event is recorded once, so a repeated one changes nothing. Open it again after a deploy that listens to new events: client subscriptions added four for barbers' accounts.

Use sandbox keys everywhere but production.

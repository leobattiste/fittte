# What's left before Haircutte opens to everyone

Haircutte runs on www.haircutte.com. The website and app share the domain rules in `lib/site-domain.ts`. Installed iPhone builds need this address for web-backed actions.

1. **Email.** Resend sends from the verified haircutte.com domain. Configure `RESEND_API_KEY` for Haircutte and use the protected Auth email setup to verify SMTP. haircutte.com also receives mail through Resend (MX record in Vercel). Create the support@haircutte.com inbox there before a build or deploy that shows that address goes out.
2. **Stripe.** In Settings, change the public business name to Haircutte, and register www.haircutte.com for Apple Pay. To enable Apple Pay in the signed iOS build, configure its Apple merchant ID with Stripe and set `EXPO_PUBLIC_STRIPE_APPLE_PAY_MERCHANT_ID` in the app’s build environment.
3. **Try it once for real.** One barber, one deposit, then a refund. Then one client subscription: subscribe, book with it, then end it from the barber's side, which sends the month back.
4. **iPhone app.** In Apple's developer site, Identifiers, `app.fittteonios.dqqdcm`: turn on Associated Domains, Push Notifications and Sign in with Apple. Then build it in Lovable.
   **Sign in with Apple on the website.** In Apple's developer site make a Services ID named `com.haircutte.signin`, tied to that identifier, with the domain `www.haircutte.com` and the return address `https://www.haircutte.com/sign-in`. Then set `NEXT_PUBLIC_APPLE_WEB_ID=com.haircutte.signin` in Vercel and redeploy.
5. **Links that open the app.** `/.well-known/apple-app-site-association` publishes the signing team and routes on www.haircutte.com. Build the iPhone app with Associated Domains on, then verify a shared barber link on an installed build. If the signing team changes, set `APPLE_APP_LINKS_TEAM_ID` in Vercel.
6. **Apple Wallet.** In Admin, Settings: download the request file, make a Pass Type ID named `pass.com.haircutte.appointment` with a certificate from that file, add the certificate. The button stays hidden until then. The certificate lasts about a year; repeat the three steps to renew it.
7. **Tap to Pay on iPhone.** Ask Apple for the Tap to Pay entitlement on the same identifier. Nothing for it is in the app yet: a build that asks for it before Apple says yes can't be signed.
8. **Demo barbers.** The `demo_barber_*` accounts have `barbers.demo = true`. Remove them once real barbers join.

## If the primary domain changes

1. In Vercel, Domains, add it with and without `www`. Move the live Stripe destinations and confirm the signed app uses the new address before retiring the previous domain.
2. In Resend, verify it. In Vercel, set `RESEND_FROM` and `AUTH_EMAIL_FROM` to addresses on it, and set up its support mailbox.
3. In Vercel, set `NEXT_PUBLIC_SITE_URL`. In the database: `update public.app_settings set site_url = 'https://www.<domain>';`. In Supabase, Authentication, URL configuration: Site URL and redirect URLs.
4. Change `SUPPORT_EMAIL` and the fallback in `lib/site.ts`, and `SITE` and `HOST` in the app **only after the site answers there**. An app that points at an address that isn't live can't find places, take payments or open links, and says it couldn't connect.
5. Run `/api/stripe/webhook-setup` and `/api/admin/auth-email` again on the deployment address.

The first product's tables (partners, bookings, posts) are left as they are. Archive them once nobody needs them.

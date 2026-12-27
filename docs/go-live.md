# What's left before Frechcut opens to everyone

Frechcut runs on www.fittte.com for now. The site, the database and the app all use that address (`lib/site.ts`, `expo/lib/endpoint.ts`), so nothing waits for a new domain.

1. **Email.** Set up the support@fittte.com mailbox; it's on every page. Verify fittte.com in Resend.
2. **Stripe.** In Settings, change the public business name to Frechcut, and register www.fittte.com for Apple Pay.
3. **Try it once for real.** One barber, one deposit, then a refund.
4. **iPhone app.** Build it in Lovable.
5. **Demo barbers.** The 12 `demo_barber_*` accounts have `barbers.demo = true`. Remove them once real barbers join.

## If Frechcut gets its own domain

1. In Vercel, Domains, add it with and without `www`. Keep `www.fittte.com` attached: the phone app, old links and Stripe's webhooks point there.
2. In Resend, verify it. In Vercel, set `RESEND_FROM` and `AUTH_EMAIL_FROM` to addresses on it, and set up its support mailbox.
3. In Vercel, set `NEXT_PUBLIC_SITE_URL`. In the database: `update public.app_settings set site_url = 'https://www.<domain>';`. In Supabase, Authentication, URL configuration: Site URL and redirect URLs.
4. Change `SUPPORT_EMAIL` and the fallback in `lib/site.ts`, and `SITE` and `HOST` in the app **only after the site answers there**. An app that points at an address that isn't live can't find places, take payments or open links, and says it couldn't connect.
5. Run `/api/stripe/webhook-setup` and `/api/admin/auth-email` again on the deployment address.

fittte's old tables (partners, bookings, posts) are left as they are. Archive them once nobody needs them.

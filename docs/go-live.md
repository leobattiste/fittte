# Switching the live site from fittte to Haitian Barbers

Nothing here has happened yet. Do it in this order; each step works with the ones before it.

1. **Domain.** Buy haitianbarbers.com. In Vercel, Domains, add `haitianbarbers.com` and `www.haitianbarbers.com`. Keep `www.fittte.com` attached: the phone app, old links and Stripe's webhooks still point there.
2. **Email.** In Resend, add and verify haitianbarbers.com. In Vercel, set `RESEND_FROM` and `AUTH_EMAIL_FROM` to addresses on it. Set up the support@haitianbarbers.com mailbox; it's on every page.
3. **Database.** Run `supabase/migrations/20261226030000_haitian_barbers.sql`. It only adds tables and functions beside fittte's and updates a few shared functions, so the old site keeps working.
4. **Address.** In Vercel, set `NEXT_PUBLIC_SITE_URL=https://www.haitianbarbers.com` for Production. In the database: `update public.app_settings set site_url = 'https://www.haitianbarbers.com';` (phone alerts and emails are sent through it). In Supabase, Authentication, URL configuration: Site URL and redirect URLs.
5. **Publish.** Merge the branch `haitian-barbers` into `main`.
6. **After it's live.** Run the webhook setup and the sign-in email setup again (`/api/stripe/webhook-setup`, `/api/admin/auth-email`), so Stripe and the emails use the new address. Register the domain for Apple Pay in Stripe. In Stripe, Settings, change the public business name to Haitian Barbers.
7. **Try it once for real.** One barber, one deposit, then a refund.
8. **iPhone app.** Merge its `haitian-barbers` branch and build in Lovable. The app talks to www.haitianbarbers.com, so it comes after step 5.

To go back: publish the tag `fittte-final` and set the two addresses in step 4 back. The new tables can stay.

fittte's old tables (partners, bookings, posts) are left as they are. Archive them once nobody needs them.

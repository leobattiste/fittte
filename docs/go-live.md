# Switching the live site from fittte to Haitian Barbers

Done on December 25, 2026: steps 3 and 5, so Haitian Barbers runs on www.fittte.com for now. The rest is still to do, in this order.

1. **Domain.** Buy haitianbarbers.com. In Vercel, Domains, add `haitianbarbers.com` and `www.haitianbarbers.com`. Keep `www.fittte.com` attached: the phone app, old links and Stripe's webhooks still point there.
2. **Email.** In Resend, add and verify haitianbarbers.com. In Vercel, set `RESEND_FROM` and `AUTH_EMAIL_FROM` to addresses on it. Set up the support@haitianbarbers.com mailbox; it's on every page.
3. **Database (done).** The three `20261226041*_haitian_barbers_*.sql` migrations. They only add tables and functions beside fittte's and update a few shared functions, so the old site keeps working.
4. **Address.** In Vercel, set `NEXT_PUBLIC_SITE_URL=https://www.haitianbarbers.com` for Production. In the database: `update public.app_settings set site_url = 'https://www.haitianbarbers.com';` (phone alerts and emails are sent through it). In Supabase, Authentication, URL configuration: Site URL and redirect URLs.
5. **Publish (done).** Merge the branch `haitian-barbers` into `main`.
6. **After it's live.** Run the webhook setup and the sign-in email setup again (`/api/stripe/webhook-setup`, `/api/admin/auth-email`), so Stripe and the emails use the new address. Register the domain for Apple Pay in Stripe. In Stripe, Settings, change the public business name to Haitian Barbers.
7. **Try it once for real.** One barber, one deposit, then a refund.
8. **iPhone app.** It's merged. Build it in Lovable once steps 1 to 4 are done, because the app talks to www.haitianbarbers.com.

To go back: publish the tag `fittte-final` and set the two addresses in step 4 back. The new tables can stay.

fittte's old tables (partners, bookings, posts) are left as they are. Archive them once nobody needs them.

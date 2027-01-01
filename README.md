# Haircutte

Find and book your barber, starting in Orlando. Clients book an open time for free. Barbers build their own page in nine steps, start a plan ($14.99 a month or $140.99 a year, 14 days free) and publish it, and get their own page, calendar and optional deposits. No commission. The repository is still named fittte, which this grew out of; the tag `fittte-final` is the last version of that site.

The iPhone app is in github.com/leobattiste/fittte-on-ios and uses the same accounts and database.

## Where things are

- `lib/barbers.ts`: barbers, services, appointments. `lib/i18n.ts` and `lib/words/`: the three languages. `lib/help.ts`: Help. These files are the same in the iPhone app (`expo/lib`); change both.
- `supabase/migrations/20261226041*_haitian_barbers_*.sql`: the tables and rules. The database decides prices, open times and who can do what, and never lets two people have the same time.
- `lib/deposits.ts`, `lib/client-subs.ts`, `lib/barber-plan.ts`, `lib/stripe-connect.ts`: money. See [docs/payments.md](docs/payments.md).
- [DESIGN.md](DESIGN.md): how it looks and reads. [docs/go-live.md](docs/go-live.md): switching the live site over.

## Local development

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Use Stripe sandbox keys and a development Supabase database with every migration applied. Never test against live data.

## Checks

```sh
npm test
npx tsc --noEmit
npx eslint .
npm run build
npm run check:secrets
```

Next.js 15, React 19, TypeScript, Stripe Checkout and Connect, Supabase Auth and Postgres, Vercel.

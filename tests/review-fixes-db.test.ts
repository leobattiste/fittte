import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), "utf8");
const gifts = read("20261227144314_gifts_offers_cards_domains"), migration = read("20261231204332_payouts_gifts_offers_fixes");
/** One function as an earlier migration made it. */
const made = (name: string) => { const from = gifts.indexOf(`create function ${name}(`); assert.ok(from >= 0, name); return gifts.slice(from, gifts.indexOf("$$;", from) + 3); };
const [barber, client, plain] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
const [cut, beard] = ["44444444-4444-4444-8444-444444444444", "55555555-5555-4555-8555-555555555555"];

test("payouts, blocked gift buyers, gift emails and offers after the review", async () => {
  const db = new PGlite();
  const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<{ v: T }>(`select ${sql} as v`, args)).rows[0].v;
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create schema private;
      create function private.check_secret(text) returns void language plpgsql as $$ begin if $1 <> 'test' then raise exception 'test key required'; end if; end $$;
      create table public.profiles (id uuid primary key, student_verified_at timestamptz, lang text default 'en');
      create table public.barbers (user_id uuid primary key, status text, timezone text default 'UTC');
      create table public.blocks (blocker_id uuid, blocked_id uuid);
      create table public.barber_services (id uuid primary key, user_id uuid);
      create table private.partner_applications (user_id uuid, started_at timestamptz);
      create table private.payout_account_modes (user_id uuid, livemode boolean, stripe_account_id text, charges_enabled boolean, updated_at timestamptz, primary key (user_id, livemode));
      create table private.payout_accounts (user_id uuid primary key, stripe_account_id text, charges_enabled boolean, updated_at timestamptz);
      create table private.gift_cards (id uuid primary key default gen_random_uuid(), code text, barber_id uuid, buyer_id uuid, barber_name text, buyer_name text, to_name text, to_email text, message text, lang text, amount_cents int, status text default 'pending', emailed_at timestamptz, paid_at timestamptz, created_at timestamptz default now());
      create table private.barber_offers (id uuid primary key, user_id uuid, name text, kind text, value int, service_ids uuid[], starts_on date, ends_on date, first_visit boolean, active boolean, sent_to int, created_at timestamptz);
      create function public.is_suspended(uuid) returns boolean language sql as 'select false';
      create function private.gift_open(uuid) returns boolean language sql as 'select true';
      create function private.gift_code() returns text language sql as $$ select 'CODE' $$;
      create function private.hb_name(uuid) returns text language sql as $$ select 'Name' $$;
      create function private.gift_full(private.gift_cards) returns jsonb language sql as 'select to_jsonb($1)';
      create function private.hb_me() returns uuid language sql as $$ select '${barber}'::uuid $$;
      create function public.my_offers() returns jsonb language sql as $$ select jsonb_agg(to_jsonb(o)) from private.barber_offers o $$;
      insert into public.profiles (id) values ('${barber}'), ('${client}'), ('${plain}');
      insert into public.barbers values ('${barber}', 'live');
      insert into public.barber_services values ('${cut}', '${barber}'), ('${beard}', '${barber}');
    `);
    for (const f of ["public.server_gift_start", "public.server_gift_email", "public.server_gifts_due", "public.save_offer"]) await db.exec(made(f));
    await db.exec(migration);

    // A barber page is enough for payouts; an ordinary account still isn't.
    const payout = (user: string) => db.query("select private.stripe_set_payout_account('test', $1, 'acct_1', true, true)", [user]);
    await payout(barber); assert.equal(await one("(select count(*)::int from private.payout_accounts)"), 1);
    await assert.rejects(payout(plain), /Start your barber application first/);

    // Blocked either way, nobody buys.
    const buy = () => one<{ id: string }>("public.server_gift_start('test', $1, $2)", [client, { barber, cents: 5000, email: "h@x.com" }]);
    const gift = await buy();
    for (const pair of [[barber, client], [client, barber]]) { await db.query("insert into public.blocks values ($1, $2)", pair); await assert.rejects(buy(), /isn't selling gift cards/); await db.exec("delete from public.blocks"); }

    // An email is claimed once, given back when it fails, and not tried forever.
    const claim = () => one<object | null>("public.server_gift_email('test', $1)", [gift.id]), due = async () => (await one<{ email: string[] }>("public.server_gifts_due('test')")).email;
    await db.query("update private.gift_cards set status = 'active', paid_at = now() where id = $1", [gift.id]);
    assert.ok(await claim()); assert.equal(await claim(), null); assert.deepEqual(await due(), []);
    await db.query("select public.server_gift_email_failed('test', $1)", [gift.id]); assert.deepEqual(await due(), [gift.id]); assert.ok(await claim());
    await db.query("select public.server_gift_email_failed('test', $1)", [gift.id]); await db.exec("update private.gift_cards set paid_at = now() - interval '8 days'"); assert.deepEqual(await due(), []);
    assert.equal(await one("has_function_privilege('authenticated', 'public.server_gift_email_failed(text, uuid)', 'execute')"), false);

    // An offer never spreads to every service because the ones it was for are gone.
    const save = (p: object) => one<{ id: string; service_ids: string[] }[]>("public.save_offer($1)", [p]);
    const [offer] = await save({ name: "Slow Tuesday", kind: "percent", value: 10, service_ids: [cut] });
    await db.query("delete from public.barber_services where id = $1", [cut]);
    await assert.rejects(save({ id: offer.id, name: "Tuesday", service_ids: [cut] }), /Those services are gone/);
    assert.deepEqual((await save({ id: offer.id, active: false }))[0].service_ids, [cut]);
    assert.deepEqual((await save({ id: offer.id, service_ids: [cut, beard] }))[0].service_ids, [beard]); assert.deepEqual((await save({ id: offer.id, service_ids: [] }))[0].service_ids, []);
  } finally { await db.close(); }
});

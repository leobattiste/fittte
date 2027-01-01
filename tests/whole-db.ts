import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

/** The parts of Supabase the migrations lean on. Nothing here sends anything. */
const SUPABASE = `
do $$ begin create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema extensions; create schema auth; create schema storage; create schema net;
grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', email_confirmed_at timestamptz, encrypted_password text, created_at timestamptz default now(), last_sign_in_at timestamptz, phone text, banned_until timestamptz, is_anonymous boolean default false, updated_at timestamptz default now());
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, created_at timestamptz default now(), updated_at timestamptz);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, provider text, identity_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role', true) $$;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create table net.calls(at timestamptz default now(), url text, body jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language plpgsql as $$ begin insert into net.calls(url, body) values (url, body); return 1; end $$;
create extension pgcrypto with schema extensions;
create publication supabase_realtime;
-- Only the old product measured distances with PostGIS, which doesn't run in memory.
create domain extensions.geography as point;
create function extensions.st_makepoint(float8, float8) returns point language sql immutable as 'select point($1, $2)';
create function extensions.st_setsrid(point, int) returns point language sql immutable as 'select $1';
create function extensions.st_distance(extensions.geography, extensions.geography) returns float8 language sql immutable as 'select 0::float8';
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;
const dir = new URL("../supabase/migrations/", import.meta.url);
export const BARBER = "11111111-1111-4111-8111-111111111111", CLIENT = "22222222-2222-4222-8222-222222222222", CUT = "33333333-3333-4333-8333-333333333333", BEARD = "44444444-4444-4444-8444-444444444444";

/** The whole database as the migrations make it, in memory, with a live barber who can be paid, a client and two services. The server's key is "test". */
export async function wholeDb() {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  await db.exec(SUPABASE);
  await db.exec("set search_path = public, extensions");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = readFileSync(new URL(f, dir), "utf8").split("\n").filter((l) => !/create extension.*(pg_net|pgcrypto|postgis)/i.test(l)).join("\n");
    try { await db.exec(`begin;${sql}\n;commit;`); await db.exec("discard temp"); } catch (e) { throw new Error(`${f}: ${(e as Error).message}`); }
  }
  await db.exec(`
    update private.secrets set value = 'test' where name = 'server';
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('${BARBER}', 'barber@x.com', now(), '{"full_name":"Bob Barber","username":"bobcuts"}'), ('${CLIENT}', 'client@x.com', now(), '{"full_name":"Cleo Client","username":"cleo"}');
    insert into public.barbers (user_id, status, place, shop_name, address, city, state, lat, lng, hours, pay_methods, live_at, gifts) values ('${BARBER}', 'live', 'shop', 'Shop', '1 Main St', 'Orlando', 'FL', 28.5, -81.3,
      (select jsonb_object_agg(d, '{"from":"00:00","to":"24:00","breaks":[]}'::jsonb) from unnest(array['mon','tue','wed','thu','fri','sat','sun']) d), '{cash}', now(), true);
    insert into private.barber_private (user_id, ready_at) values ('${BARBER}', now());
    insert into public.barber_services (id, user_id, name, category, price_cents, minutes, deposit_cents) values ('${CUT}', '${BARBER}', 'Cut', 'haircuts', 4000, 30, 1000), ('${BEARD}', '${BARBER}', 'Beard', 'beard', 2000, 15, 500);
    insert into private.payout_accounts (user_id, stripe_account_id, charges_enabled) values ('${BARBER}', 'acct_1', true);
  `);
  const one = async <T>(sql: string, args: unknown[] = []) => (await db.query<{ v: T }>(`select ${sql} as v`, args)).rows[0]?.v;
  const as = async (id: string) => { await db.query("select set_config('request.jwt.claims', $1, false), set_config('request.jwt.claim.sub', $2, false)", [JSON.stringify({ sub: id, role: "authenticated" }), id]); };
  return { db, one, as };
}

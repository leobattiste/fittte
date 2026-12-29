import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const before = readFileSync(new URL("../supabase/migrations/20261227002023_plan_site_studio.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261229040047_apple_barber_membership.sql", import.meta.url), "utf8");
const membershipFunctions = before.slice(before.indexOf("create table private.barber_plans"), before.indexOf("select pg_temp.patch('public.my_barber()"));
const unchangedFunctions = membershipFunctions.replace(/select pg_temp\.patch\('[\w.]+\([^']*\)'[\s\S]*?;\n(?=\n|select pg_temp)/g, "");

test("Apple membership shares publishing, prevents a second checkout and survives out-of-order events", async () => {
  const db = new PGlite();
  const owner = "76bfce43-3eb8-446e-b8dd-4410301a17f1", other = "3dfa0a89-fa3b-4421-a292-981de39a02ba";
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create schema private;
      create table auth.users (id uuid primary key);
      create table public.barbers (user_id uuid primary key, status text, demo boolean default false, updated_at timestamptz, timezone text);
      create table public.notifications (user_id uuid, kind text, body text);
      create table private.barber_private (user_id uuid primary key, fee_waived boolean, ready_at timestamptz);
      create function private.check_secret(text) returns void language plpgsql as $$ begin if $1 <> 'test' then raise exception 'test key required'; end if; end $$;
      create function private.hb_missing(uuid) returns text[] language sql as $$ select array[]::text[] $$;
      create function private.hb_go_live(uuid) returns boolean language plpgsql as $$
        begin update public.barbers set status = 'live' where user_id = $1 and status = 'draft'; return found; end $$;
      insert into auth.users values ('${owner}'), ('${other}');
      insert into public.barbers (user_id, status) values ('${owner}', 'draft'), ('${other}', 'draft');
      insert into private.barber_private values ('${owner}', false, now()), ('${other}', false, now());
    `);
    await db.exec(unchangedFunctions);
    await db.exec(migration);

    const hold = (user: string, provider: string, action = "start", token: string | null = null) => db
      .query<{ value: { outcome: string; token: string } }>("select public.server_barber_plan_checkout('test', $1,$2,$3,$4) as value", [user, provider, action, token])
      .then((result) => result.rows[0].value);
    const read = (user: string) => db
      .query<{ plan: { provider: string; status: string; ok: boolean; price_milli: number }; page: string }>(
        "select private.hb_plan(b.user_id) as plan, b.status as page from public.barbers b where user_id=$1", [user])
      .then((result) => result.rows[0]);
    const save = (user: string, state: number, days: number) => db
      .query<{ result: { kept: boolean } }>(`
        select public.server_apple_barber_plan_set('test',$1,'Production','2000000001122334','year',$2::smallint,
          now()+interval '1 year', now()+interval '1 year', true, false, 140990,'USD',now()+$3::integer*interval '1 day') as result
      `, [user, state, days]).then((result) => result.rows[0].result);

    const reserved = await hold(owner, "apple");
    assert.equal(reserved.outcome, "ok");
    assert.equal((await hold(owner, "stripe")).outcome, "busy");
    await hold(owner, "apple", "release", reserved.token);
    const web = await hold(owner, "stripe");
    assert.equal(web.outcome, "ok");
    assert.equal((await hold(owner, "apple")).outcome, "busy");
    await hold(owner, "stripe", "release", web.token);

    assert.equal((await save(owner, 1, 0)).kept, true);
    const active = await read(owner);
    assert.equal(active.page, "live");
    assert.equal(active.plan.provider, "apple");
    assert.equal(active.plan.price_milli, 140990);
    assert.equal((await hold(owner, "stripe")).outcome, "active");
    assert.equal((await save(other, 1, 0)).kept, false);
    assert.equal((await read(other)).plan.ok, false);

    assert.equal((await save(owner, 5, 1)).kept, true);
    assert.equal((await save(owner, 1, 0)).kept, true);
    const revoked = await read(owner);
    assert.equal(revoked.page, "paused");
    assert.equal(revoked.plan.ok, false);
    assert.equal(revoked.plan.status, "canceled");
    assert.equal((await save(owner, 1, 2)).kept, true);
    assert.equal((await read(owner)).page, "live");

    const permissions = await db.query<{ exposed: boolean }>(`
      select has_function_privilege('authenticated',
        'public.server_barber_plan_checkout(text,uuid,text,text,uuid)', 'execute') as exposed
    `);
    assert.equal(permissions.rows[0].exposed, false);
  } finally {
    await db.close();
  }
});

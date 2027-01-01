import assert from "node:assert/strict";
import test from "node:test";
import { BARBER, BEARD, CLIENT, CUT, wholeDb } from "./whole-db";

type Row = Record<string, unknown>;
test("subscriptions: buying, booking, giving visits back, renewing and ending", async () => {
  const { db, one, as } = await wholeDb();
  try {
    const plan = (p: Row) => one<{ plans: { id: string }[] }>("public.save_client_plan($1)", [p]), start = () => one<{ id: string; status: string }>("public.server_sub_start('test', $1, (select id from private.client_plans limit 1))", [CLIENT]);
    const slots = (await db.query<{ s: Date }>("select s from private.hb_slots($1, 60, current_date + 3, 3) s order by s", [BARBER])).rows.map((r) => r.s.toISOString()), left = () => one<number>("(select visits_left from private.client_subs where status <> 'ended')");
    await as(BARBER);
    await assert.rejects(plan({ name: "Two cuts", price_cents: 6000, visits: 2, service_ids: [] }), /Pick at least one service/);
    await plan({ name: "Two cuts", price_cents: 6000, visits: 2, service_ids: [CUT] });

    // Nothing starts before the first month is paid, and one payment counts once.
    const s = await start(); assert.equal((await start())!.id, s!.id);
    const set = (o: { sub?: string; status?: string; ending?: boolean; invoice?: string | null; from?: number; to?: number; by?: string } = {}) => one<string>("public.server_sub_set('test', $1, $2, 'cus_1', $3, $4, true, $5, now() + make_interval(days => $6), now() + make_interval(days => $7), $8)", [s!.id, o.sub ?? "sub_1", o.status ?? "active", o.ending ?? false, o.invoice ?? null, o.from ?? 0, o.to ?? 30, o.by ?? null]);
    assert.equal(await set(), "ok"); assert.equal(await one("(select status from private.client_subs)"), "pending");
    assert.equal(await set({ invoice: "in_1" }), "ok"); assert.equal(await set({ invoice: "in_1" }), "ok"); assert.equal(await left(), 2);
    assert.equal(await set({ sub: "sub_2", invoice: "in_x" }), "return"); await assert.rejects(start(), /already have a subscription/);

    // What it covers is free, the rest is paid as usual, and the visits run out.
    await as(CLIENT);
    const book = (services: string[], at: number, price?: number) => one<Row>("public.book_visit($1)", [{ barber: BARBER, services, starts: slots[at], sub: s!.id, ...(price === undefined ? {} : { price }) }]);
    await assert.rejects(book([BEARD], 0), /doesn't cover/);
    const free = await book([CUT], 0, 0); assert.deepEqual([free!.status, free!.price_cents, free!.deposit_cents, free!.sub_cents], ["confirmed", 0, 0, 4000]);
    // Moving the appointment keeps it on the subscription, and doesn't use another visit.
    const moved = await one<Row>("public.move_appointment($1, $2)", [free!.id, slots[30]]); assert.deepEqual([moved!.price_cents, moved!.sub_cents, moved!.sub_used], [0, 4000, true]); assert.equal(await left(), 1);
    const mixed = await book([CUT, BEARD], 10, 2000); assert.deepEqual([mixed!.status, mixed!.price_cents, mixed!.deposit_cents, mixed!.sub_cents], ["held", 2000, 500, 4000]);
    assert.equal(await left(), 0); await assert.rejects(book([CUT], 20), /used all your visits/);

    // Back when they cancel in time, gone when it's too late.
    const cancel = (id: unknown) => one("public.respond_appointment($1, 'cancel')", [id]);
    await cancel(free!.id); assert.equal(await left(), 1); await cancel(mixed!.id); assert.equal(await left(), 2);
    const late = await book([CUT], 0); await db.query("update public.appointments set starts_at = now() + interval '2 hours', ends_at = now() + interval '3 hours' where id = $1", [late!.id]);
    await assert.rejects(one("public.server_sub_endable('test', $1)", [s!.id]), /coming up/);
    await cancel(late!.id); assert.equal(await left(), 1);

    // Nobody disappears with money still moving.
    await assert.rejects(one("public.delete_my_account()"), /still have a subscription/); await as(BARBER);
    await assert.rejects(one("public.delete_my_account()"), /still subscribe to you/); await assert.rejects(one("public.remove_barber_service($1)", [CUT]), /subscribe to this service/);

    // A failed month stops bookings. A paid one fills the visits again.
    await set({ status: "past_due", invoice: "in_1" }); await as(CLIENT); await assert.rejects(book([CUT], 30), /isn't active/);
    await set({ invoice: "in_2", from: 30, to: 60 }); assert.equal(await left(), 2);

    // Stopped every day for a barber who can't be booked, and for people who blocked each other. The barber's own stop can't be undone.
    const due = () => one<{ stop: string[]; done: string[] }>("public.server_subs_due('test')"), keep = async () => (await one<Row>("public.server_sub('test', $1)", [s!.id]))!.can_keep;
    assert.deepEqual((await due())!.stop, []); await db.exec("update public.barbers set status = 'paused'"); assert.deepEqual((await due())!.stop, [s!.id]); await db.exec("update public.barbers set status = 'live'");
    await db.query("insert into public.blocks (blocker_id, blocked_id) values ($1, $2)", [CLIENT, BARBER]); assert.deepEqual((await due())!.stop, [s!.id]); await db.exec("delete from public.blocks");
    await set({ ending: true, by: "barber" }); assert.equal(await keep(), false); await set(); await set({ ending: true, by: "client" }); assert.equal(await keep(), true);

    await set({ status: "ended" }); assert.equal(await set({ invoice: "in_3", to: 90 }), "return");
    assert.deepEqual((await db.query<{ e: string }>("select split_part(body, '|', 1) e from public.notifications where body like 'sub\\_%' order by 1")).rows.map((r) => r.e), ["sub_failed", "sub_not_renewing", "sub_started", "sub_stopped"]);
    for (const f of ["server_sub_start(text, uuid, uuid)", "server_sub(text, uuid)", "server_subs_due(text)"]) assert.equal(await one(`has_function_privilege('authenticated', 'public.${f}', 'execute')`), false);
    for (const f of ["my_subs()", "save_client_plan(jsonb)"]) { assert.equal(await one(`has_function_privilege('anon', 'public.${f}', 'execute')`), false); assert.equal(await one(`has_function_privilege('authenticated', 'public.${f}', 'execute')`), true); }
  } finally { await db.close(); }
});

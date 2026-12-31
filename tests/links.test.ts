import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";
import { barberMeta } from "../lib/barber-meta";
import sitemap from "../app/sitemap";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public";
const answer = (body: unknown, status = 200) => { globalThis.fetch = async () => Response.json(body, { status }); };
const jb = { id: "1", username: "jbcuts", name: "Jean Baptiste", city: "Orlando", state: "FL", avatar_url: null, demo: false, photos: [{ id: "a", url: "https://img.example/a.jpg", caption: "" }, { id: "b", url: "https://img.example/best.jpg", caption: "", featured: true }] };

test("an old fittte.com link opens the same page on haircutte.com", () => {
  for (const host of ["fittte.com", "www.fittte.com"]) {
    const r = middleware(new NextRequest(`https://${host}/@jbcuts?s=1`, { headers: { host } }));
    assert.equal(r.status, 308);
    assert.equal(r.headers.get("location"), "https://www.haircutte.com/@jbcuts?s=1");
  }
});

test("our own address and a barber's own address still answer themselves", () => {
  const go = (host: string, path = "/") => middleware(new NextRequest(`https://${host}${path}`, { headers: { host } }));
  assert.equal(go("www.haircutte.com", "/barbers").headers.get("x-middleware-next"), "1");
  assert.match(go("jbcuts.com").headers.get("x-middleware-rewrite") ?? "", /\/site\/at\/jbcuts\.com$/);
  assert.equal(go("jbcuts.com", "/book/jbcuts").headers.get("location"), "https://www.haircutte.com/book/jbcuts");
});

test("a shared barber link carries their name, place and best photo", async () => {
  answer(jb);
  const m = await barberMeta("jbcuts");
  assert.deepEqual(m.title, { absolute: "Jean Baptiste | Barber in Orlando, FL" });
  assert.deepEqual(m.openGraph?.images, ["https://img.example/best.jpg"]);
  assert.equal(m.alternates?.canonical, "https://www.haircutte.com/@jbcuts");
  assert.equal(m.robots, undefined);
});

test("example barbers, missing pages and a database that doesn't answer stay out of search", async () => {
  answer({ ...jb, demo: true }); assert.deepEqual((await barberMeta("demo_1")).robots, { index: false });
  answer(null); assert.deepEqual(await barberMeta("nobody"), { robots: { index: false } });
  answer({ message: "down" }, 500); assert.deepEqual(await barberMeta("other"), { robots: { index: false } });
});

test("the sitemap lists real barbers only, and still answers without the database", async () => {
  answer([jb, { ...jb, id: "2", username: "demo_1", demo: true }]);
  const urls = (await sitemap()).map((x) => x.url);
  assert.ok(urls.includes("https://www.haircutte.com/@jbcuts") && urls.includes("https://www.haircutte.com/legal/privacy"));
  assert.ok(!urls.some((u) => u.includes("demo_1")));
  answer({}, 500); assert.ok((await sitemap()).length > 4);
});

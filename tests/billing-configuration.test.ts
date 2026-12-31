import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// Fixtures only: the tests never call Stripe or load an actual API key.
process.env.SERVER_SECRET = "fixture_database_guard";
const require = createRequire(import.meta.url);
const { billingConfiguration, paymentMode, origin, stripeIntegrationIdentifier } = require("../lib/server") as typeof import("../lib/server");

function configure(mode?: string, serverKey?: string, publicKey?: string) {
  for (const name of ["STRIPE_MODE", "STRIPE_SECRET_KEY", "STRIPE_PUBLISHABLE_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"]) delete process.env[name];
  if (mode) process.env.STRIPE_MODE = mode;
  if (serverKey) process.env.STRIPE_SECRET_KEY = serverKey;
  if (publicKey) process.env.STRIPE_PUBLISHABLE_KEY = publicKey;
}

test("missing mode fails closed even when a key exists", () => {
  configure(undefined, "rk_test_fixture");
  assert.equal(billingConfiguration().configured, false);
  assert.throws(paymentMode);
});

test("sandbox configuration accepts a restricted server key and matching publishable key", () => {
  configure("sandbox", "rk_test_fixture", "pk_test_fixture");
  assert.equal(billingConfiguration().configured, true);
  assert.deepEqual(paymentMode(), { mode: "sandbox", livemode: false });
});

test("live/test key or public-key mismatch prevents all payment operations", () => {
  configure("live", "rk_test_fixture", "pk_live_fixture");
  assert.equal(billingConfiguration().configured, false);
  assert.throws(paymentMode);
  configure("sandbox", "rk_test_fixture", "pk_live_fixture");
  assert.equal(billingConfiguration().configured, false, "browser payment flows stay closed");
  // Server-only work (webhooks) still knows its mode from the matching secret key.
  assert.deepEqual(paymentMode(), { mode: "sandbox", livemode: false });
});

test("Stripe retry parameters remain stable across repeated requests", () => {
  delete process.env.STRIPE_INTEGRATION_IDENTIFIER;
  const one = stripeIntegrationIdentifier("a77cc9c2-c927-41bc-a300-42245b3ccdf8");
  const retry = stripeIntegrationIdentifier("a77cc9c2-c927-41bc-a300-42245b3ccdf8");
  assert.equal(one, retry);
  assert.match(one, /^hb-checkout-[a-z]{8}$/);
  assert.notEqual(one, stripeIntegrationIdentifier("5e7c643e-d66e-4e99-9f0d-a5637fffc9a4"));
});

test("return URLs use the configured origin and reject insecure deployment URLs", () => {
  const original = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    process.env.NEXT_PUBLIC_SITE_URL = "https://haircutte.example/some/path";
    assert.equal(origin(new Request("https://untrusted.example/api/stripe/checkout")), "https://haircutte.example");
    process.env.NEXT_PUBLIC_SITE_URL = "http://untrusted.example";
    assert.throws(() => origin(new Request("https://haircutte.example")));
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    assert.equal(origin(new Request("https://haircutte.example")), "http://localhost:3000");
  } finally {
    if (original === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = original;
  }
});

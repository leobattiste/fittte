import test from "node:test";
import assert from "node:assert/strict";
import { safePath } from "../lib/safe-path";

test("return links stay inside Haircutte", () => {
  for (const ok of ["/bookings?b=1", "/@nancy10", "/dashboard?tab=reviews"]) assert.equal(safePath(ok), ok);
  for (const bad of [null, "", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "javascript:alert(1)"]) assert.equal(safePath(bad), null, String(bad));
});

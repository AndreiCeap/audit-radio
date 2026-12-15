// The one live test (ONECLAW_SMOKE=1). Read-only, 3 API calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tune } from "../src/radio.ts";

test("live: the last 50 events become notes and the chain verifies", { skip: process.env.ONECLAW_SMOKE !== "1" }, async () => {
  const s = await tune(50);
  assert.ok(s.notes.length > 0 && s.notes.length <= 50);
  assert.equal(s.chainValid, true);
});

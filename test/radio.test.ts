import { test } from "node:test";
import assert from "node:assert/strict";
import { mockApi } from "./mock.ts";
import { BAR, compose, gapSteps, instrumentFor, type AuditEvent } from "../src/score.ts";
import { RATE, render, wav } from "../src/synth.ts";
import { playerHtml } from "../src/player.ts";
import { parseLast, summary, tune } from "../src/radio.ts";

const T0 = Date.parse("2026-12-15T10:00:00Z");
const ev = (action: string, s: number, path?: string): AuditEvent => ({ action, timestamp: new Date(T0 + s * 1000).toISOString(), actor_id: "a", metadata: path ? { path } : {} });

test("every kind of event has an instrument, and trouble always wins", () => {
  const want = { "secret.read": "pluck", "secret.write": "bass", "auth.agent_token": "hat", "policy.create": "bell", "vault.delete": "brass", "share.create": "chime", "something.new": "chime", "policy.denied": "alarm", "auth.login_failed": "alarm", "vault.honeytoken_read": "alarm" };
  for (const [a, i] of Object.entries(want)) assert.equal(instrumentFor(a), i, a);
});

test("silence is compressed, long gaps land on a bar line", () => {
  assert.deepEqual([0, 5_000, 60_000].map((ms) => gapSteps(ms, 3)), [1, 2, 4]);
  assert.equal(3 + gapSteps(3_600_000, 3), 16);
  assert.equal(gapSteps(3_600_000, 16), 16);
});

test("compose: time order, same secret same chord tone, deterministic", () => {
  const s = compose([ev("secret.read", 2, "db"), ev("secret.read", 0, "db"), ev("secret.read", 1.5, "api")], true);
  assert.ok(s.notes.every((n, i) => !i || n.t > s.notes[i - 1].t));
  assert.equal(s.notes[0].midi, s.notes[2].midi);
  assert.deepEqual(s, compose([ev("secret.read", 0, "db"), ev("secret.read", 1.5, "api"), ev("secret.read", 2, "db")], true));
  assert.throws(() => compose([], true), /empty/);
  assert.throws(() => compose([{ action: "x", timestamp: "soon" }], true), /timestamp/);
});

test("an alarm makes its bar tense, and only its bar", () => {
  const s = compose([ev("secret.read", 0), ev("policy.denied", 600), ev("secret.read", 1200)], true);
  assert.deepEqual(s.bars.map((b) => b.tense), [false, true, false]);
});

test("the WAV is valid, not silent, never clips, and is reproducible", () => {
  const s = compose([ev("auth.agent_token", 0), ev("secret.read", 1), ev("policy.denied", 2), ev("vault.create", 3), ev("secret.write", 4), ev("policy.create", 5), ev("share.create", 6)], true);
  const audio = render(s), file = wav(audio);
  assert.equal(file.toString("latin1", 0, 4) + file.toString("latin1", 8, 12), "RIFFWAVE");
  assert.equal(file.length, 44 + audio[0].length * 4);
  assert.equal(file.readUInt32LE(40), file.length - 44);
  assert.ok(audio[0].length / RATE >= 3 * BAR);
  for (const ch of audio) { const peak = ch.reduce((m, x) => Math.max(m, Math.abs(x)), 0); assert.ok(peak > 0.3 && peak < 1, String(peak)); }
  assert.ok(file.equals(wav(render(s))));
});

test("a broken hash chain sounds and reads differently", () => {
  const e = [ev("secret.read", 0)];
  const good = compose(e, true), bad = compose(e, false);
  assert.ok(!wav(render(good)).equals(wav(render(bad))));
  assert.match(summary(bad), /BROKEN/);
});

test("the player page never contains secret paths or actor ids, and escapes markup", () => {
  const html = playerHtml(compose([{ ...ev("secret.read", 0, "prod/db-password"), actor_id: "actor-123" }, ev("</script><b>", 1)], true));
  assert.ok(!html.includes("db-password") && !html.includes("actor-123"));
  assert.equal(html.split("</script>").length, 2);
});

test("tune: two GETs, a missing verdict is not a pass, 402 stops", async () => {
  const events = [ev("secret.read", 0)];
  const calls = mockApi({ "GET /v1/audit/events": () => [200, { events, count: 1 }], "GET /v1/audit/verify": () => [200, {}] });
  assert.equal((await tune(10)).chainValid, false);
  assert.ok(calls.filter((c) => !c.key.includes("/auth/")).every((c) => c.key.startsWith("GET /v1/audit/")));
  mockApi({ "GET /v1/audit/events": () => [402, { detail: "quota" }] });
  await assert.rejects(tune(10), /402 quota or payment/);
});

test("--last is checked", () => {
  assert.equal(parseLast([]), 300);
  for (const bad of ["0", "1001", "x", "2.5"]) assert.throws(() => parseLast(["--last", bad]), /--last/);
});

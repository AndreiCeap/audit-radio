// audit-radio: hear your 1Claw audit log.   npm run radio [-- --last 300]
import { mkdirSync, writeFileSync } from "node:fs";
import { client, main, must } from "./lib.ts";
import { LANES, playerHtml } from "./player.ts";
import { compose, type AuditEvent, type Score } from "./score.ts";
import { render, wav } from "./synth.ts";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function parseLast(args: string[]): number {
  const i = args.indexOf("--last"), n = i < 0 ? 300 : Number(args[i + 1]);
  if (!Number.isInteger(n) || n < 1 || n > 1000) throw new Error("--last must be a whole number from 1 to 1000");
  return n;
}

/** Two GETs: the newest events, and 1Claw's own check of its hash chain. No secret value is ever requested. */
export async function tune(last: number): Promise<Score> {
  const c = client("ONECLAW_API_KEY");
  const { events } = must(await c.audit.query({ limit: last }), "read audit events");
  const { chain_valid } = must(await c.audit.verify({ limit: last }), "verify the hash chain");
  return compose(events as unknown as AuditEvent[], chain_valid === true);
}

export function summary(score: Score): string {
  const lines = Object.entries(LANES).map(([k, [name]]) => {
    const n = score.notes.filter((x) => x.instrument === k).length;
    return `  ${k.padEnd(6)} ${name.padEnd(16)} ${"█".repeat(Math.ceil((n / score.notes.length) * 40))} ${n}`;
  });
  const alarms = score.notes.filter((n) => n.instrument === "alarm");
  return [
    `${score.notes.length} events, ${clock(score.seconds)} of music`, ...lines,
    alarms.length ? `  ALARM at ${[...new Set(alarms.map((n) => clock(n.t)))].slice(0, 8).join(", ")}: ${[...new Set(alarms.map((n) => n.action))].join(", ")}` : "  no alarms in this one",
    `  hash chain ${score.chainValid ? "valid: ends on C major" : "BROKEN: ends on a horrible noise"}`,
  ].join("\n");
}

export async function run(args: string[], log: (s: string) => void = console.log): Promise<number> {
  const score = await tune(parseLast(args));
  mkdirSync("out", { recursive: true });
  writeFileSync("out/audit.wav", wav(render(score)));
  writeFileSync("out/index.html", playerHtml(score));
  log(`${summary(score)}\n  out/audit.wav, and open out/index.html to watch it`);
  return score.chainValid ? 0 : 1;
}

main(import.meta.url, run);

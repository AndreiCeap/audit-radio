// Audit events -> notes. Pure: the same log always gives the same tune.
export type AuditEvent = { action: string; timestamp: string; actor_id?: string | null; resource_id?: string | null; metadata?: unknown };
export type Instrument = "hat" | "pluck" | "bass" | "bell" | "brass" | "chime" | "alarm";
export type Note = { t: number; bar: number; instrument: Instrument; midi: number; pan: number; action: string };
export type Score = { notes: Note[]; bars: { chord: number[]; tense: boolean }[]; seconds: number; musicEnd: number; chainValid: boolean };

export const BPM = 104;
export const STEP = 60 / BPM / 4; // one 16th note, in seconds
export const BAR = STEP * 16;
const ENDING_BARS = 2;

const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const TENSE = [57, 60, 63]; // A diminished: the whole band notices
export const RESOLVED = [48, 55, 60, 64, 67, 72]; // C major, at last

export function instrumentFor(action: string): Instrument {
  if (/denied|fail|honeytoken|tamper/.test(action)) return "alarm";
  if (action.startsWith("auth.")) return "hat";
  if (action === "secret.read") return "pluck";
  if (action.startsWith("secret.")) return "bass";
  if (action.startsWith("policy.")) return "bell";
  if (/^(agent|vault)\./.test(action)) return "brass";
  return "chime"; // shares, automations, webhooks, anything 1Claw adds later
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Silence is compressed: a burst stays a burst, a coffee break becomes the next bar. */
export function gapSteps(ms: number, step: number): number {
  if (ms < 1_000) return 1;
  if (ms < 10_000) return 2;
  if (ms < 120_000) return 4;
  return 16 - (step % 16);
}

export function compose(events: AuditEvent[], chainValid: boolean): Score {
  if (!events.length) throw new Error("the audit log is empty: nothing to play");
  const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  let step = 0, last = Date.parse(sorted[0].timestamp);
  const placed = sorted.map((e, i) => {
    const now = Date.parse(e.timestamp);
    if (Number.isNaN(now)) throw new Error("an audit event has no valid timestamp");
    if (i) step += gapSteps(now - last, step);
    last = now;
    return { e, step, instrument: instrumentFor(e.action) };
  });

  const bars = Array.from({ length: Math.floor(step / 16) + 1 }, (_, b) => ({ chord: CHORDS[b % CHORDS.length], tense: false }));
  for (const p of placed) if (p.instrument === "alarm") bars[Math.floor(p.step / 16)] = { chord: TENSE, tense: true };

  const notes = placed.map(({ e, step, instrument }): Note => {
    const bar = Math.floor(step / 16), { chord } = bars[bar];
    // The same secret always picks the same chord tone, the same actor always stands in the same place.
    const path = (e.metadata as { path?: unknown } | null)?.path;
    const id = hash(typeof path === "string" ? path : `${e.resource_id ?? e.action}`);
    const tone = chord[id % chord.length];
    const midi = { hat: 0, pluck: tone + 12 + 12 * (id % 2), bass: chord[0] - 12 - (chord[0] > 52 ? 12 : 0), bell: tone + 24, brass: chord[0], chime: tone + 12, alarm: 75 }[instrument];
    return { t: step * STEP, bar, instrument, midi, pan: (hash(e.actor_id ?? "") % 100) / 62.5 - 0.8, action: e.action };
  });
  const musicEnd = bars.length * BAR;
  return { notes, bars, musicEnd, seconds: musicEnd + ENDING_BARS * BAR, chainValid };
}

// A small software synthesizer: Score -> 16-bit stereo WAV. No audio libraries, no samples.
import { BAR, RESOLVED, STEP, type Note, type Score } from "./score.ts";

export const RATE = 44_100;
const TAU = Math.PI * 2;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
type Voice = (t: number, f: number) => number; // t in seconds since the note started

let seed = 1; // fixed noise, so the same log renders the same bytes
const noise = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
const sin = (f: number, t: number) => Math.sin(TAU * f * t);
/** A few odd-and-even harmonics: a soft saw without the aliasing. */
const saw = (f: number, t: number, n: number) => { let s = 0; for (let k = 1; k <= n; k++) s += sin(f * k, t) / k; return s * 0.6; };

const VOICES: Record<Note["instrument"] | "kick" | "pad" | "final" | "broken", { len: number; gain: number; wet: number; v: Voice }> = {
  hat: { len: 0.07, gain: 0.12, wet: 0.1, v: (t) => noise() * Math.exp(-t * 70) },
  pluck: { len: 0.9, gain: 0.36, wet: 0.45, v: (t, f) => (sin(f, t) + 0.5 * sin(2 * f, t) * Math.exp(-t * 9) + 0.25 * sin(3 * f, t) * Math.exp(-t * 14)) * Math.exp(-t * 5) },
  bass: { len: 0.5, gain: 0.34, wet: 0.05, v: (t, f) => Math.tanh(1.6 * saw(f, t, 6)) * Math.exp(-t * 5) },
  bell: { len: 1.8, gain: 0.19, wet: 0.7, v: (t, f) => Math.sin(TAU * f * t + 2.2 * Math.exp(-t * 3) * sin(3.5 * f, t)) * Math.exp(-t * 2.8) },
  brass: { len: 0.7, gain: 0.15, wet: 0.35, v: (t, f) => (saw(f, t, 8) + saw(f * 1.5, t, 6) + saw(f * 2.004, t, 5)) * Math.min(1, t * 30) * Math.exp(-t * 4) },
  chime: { len: 1.4, gain: 0.14, wet: 0.6, v: (t, f) => (sin(f, t) + 0.6 * sin(f * 2.76, t) * Math.exp(-t * 4)) * Math.exp(-t * 3) },
  // Two tones a tritone apart, square-ish and dry. You are supposed to hate it.
  alarm: { len: 0.34, gain: 0.27, wet: 0.2, v: (t, f) => Math.tanh(3 * sin(t < 0.15 ? f : f * Math.SQRT1_2, t)) * Math.min(1, t * 200) * Math.min(1, (0.34 - t) * 30) },
  kick: { len: 0.3, gain: 0.42, wet: 0, v: (t) => Math.sin(TAU * (48 * t + 5.5 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11) },
  pad: { len: BAR + 0.4, gain: 0.024, wet: 0.5, v: (t, f) => (saw(f * 1.003, t, 4) + saw(f * 0.997, t, 4)) * Math.min(1, t * 4) * Math.min(1, (BAR + 0.4 - t) * 2.5) },
  final: { len: BAR * 2, gain: 0.13, wet: 0.6, v: (t, f) => (sin(f, t) + 0.4 * sin(2 * f, t) + 0.2 * sin(3 * f, t)) * Math.min(1, t * 60) * Math.exp(-t * 0.9) },
  broken: { len: BAR * 2, gain: 0.13, wet: 0.3, v: (t, f) => Math.tanh(2 * saw(f * (1 - 0.04 * t), t, 8)) * Math.min(1, t * 60) * Math.exp(-t * 0.9) },
};

export function render(score: Score): [Float32Array, Float32Array] {
  seed = 1;
  const size = Math.ceil((score.seconds + 0.5) * RATE);
  const dry = [new Float32Array(size), new Float32Array(size)], send = new Float32Array(size);
  const play = (name: keyof typeof VOICES, at: number, midi: number, pan = 0, level = 1) => {
    const { len, gain, wet, v } = VOICES[name];
    const start = Math.round(at * RATE), n = Math.min(Math.round(len * RATE), size - start);
    const l = Math.cos(((pan + 1) * Math.PI) / 4), r = Math.sin(((pan + 1) * Math.PI) / 4), f = hz(midi), g = gain * level;
    for (let i = 0; i < n; i++) {
      const s = v(i / RATE, f) * g;
      dry[0][start + i] += s * l; dry[1][start + i] += s * r; send[start + i] += s * wet;
    }
  };

  // The backing band: a pad on the bar's chord and a kick on the beat. During an attack the kick stops.
  score.bars.forEach(({ chord, tense }, b) => {
    for (const m of chord) play("pad", b * BAR, m, 0, tense ? 1.6 : 1);
    if (!tense) for (let q = 0; q < 4; q++) play("kick", b * BAR + q * 4 * STEP, 0);
  });
  for (const n of score.notes) play(n.instrument, n.t, n.midi, n.instrument === "alarm" ? n.pan / 2 : n.pan);
  // The last chord is the hash-chain verdict.
  if (score.chainValid) RESOLVED.forEach((m, i) => play("final", score.musicEnd + i * STEP, m, (i - 2.5) / 4));
  else [45, 46, 51, 57, 58].forEach((m, i) => play("broken", score.musicEnd, m, (i - 2) / 3));

  const out: [Float32Array, Float32Array] = [reverb(send, 0), reverb(send, 23)];
  let peak = 0;
  for (const c of [0, 1]) for (let i = 0; i < size; i++) peak = Math.max(peak, Math.abs((out[c][i] = Math.tanh(dry[c][i] + out[c][i] * 0.5))));
  const fade = 0.5 * RATE;
  for (const ch of out) for (let i = 0; i < size; i++) ch[i] *= (0.89 / peak) * Math.min(1, (size - i) / fade);
  return out;
}

/** Schroeder reverb: four combs in parallel, two allpasses in series. `spread` detunes the right ear. */
function reverb(input: Float32Array, spread: number): Float32Array {
  const out = new Float32Array(input.length);
  for (const d of [1557, 1617, 1491, 1422]) {
    const buf = new Float32Array(d + spread);
    for (let i = 0, p = 0, low = 0; i < input.length; i++, p = (p + 1) % buf.length) {
      const y = buf[p];
      low = y * 0.75 + low * 0.25;
      buf[p] = input[i] + low * 0.82;
      out[i] += y * 0.25;
    }
  }
  for (const d of [225, 556]) {
    const buf = new Float32Array(d + spread);
    for (let i = 0, p = 0; i < out.length; i++, p = (p + 1) % buf.length) {
      const y = buf[p], x = out[i];
      buf[p] = x + y * 0.5;
      out[i] = y - x * 0.5;
    }
  }
  return out;
}

export function wav([l, r]: [Float32Array, Float32Array]): Buffer {
  const data = l.length * 4, b = Buffer.alloc(44 + data);
  b.write("RIFF", 0); b.writeUInt32LE(36 + data, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(data, 40);
  for (let i = 0; i < l.length; i++) { b.writeInt16LE(Math.round(l[i] * 32767), 44 + i * 4); b.writeInt16LE(Math.round(r[i] * 32767), 46 + i * 4); }
  return b;
}

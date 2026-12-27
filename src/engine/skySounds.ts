/**
 * THE SOUND OF WHAT FORGE FILMS — two worlds that touch, a sun that bursts, the moon that breaks, a passage that opens,
 * a town whose current goes, a black hole. Each scene has a sound of its own, worked out from numbers (no recording, no
 * download), the same each time, and laid on the very instant the picture shows it (viz/instant). A phone gives nothing
 * under 250 Hz: every deep sound also carries what can be heard there (its crack, its breath, its stones).
 */
import type { Diagram } from '../types';
import { faint } from './loudness';
import { hashSeed, rng } from './rng';
import { darkFor, instantOf, skyEvent } from './viz/instant';

export type SkySound = 'gronde' | 'mondes' | 'eclat' | 'fend' | 'passage' | 'gouffre' | 'relais' | 'courant';
type Fill = (l: Float32Array, r: Float32Array, sr: number) => void;

const TAU = Math.PI * 2;
/** a smooth end, so that nothing stops on a click */
const close = (i: number, n: number, sr: number) => Math.min(1, (n - i) / (0.08 * sr));
/** noise through a band that moves: `lo` and `hi` in Hz at each instant (two one-pole filters, twice) */
function breath(out: Float32Array, sr: number, seed: string, lo: (t: number) => number, hi: (t: number) => number, gain: (t: number) => number) {
  const q = rng(hashSeed(seed)); let a = 0, b = 0, c = 0, d = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr, kh = 1 - Math.exp((-TAU * hi(t)) / sr), kl = 1 - Math.exp((-TAU * lo(t)) / sr), w = q() * 2 - 1;
    a = faint(a + kh * (w - a)); b = faint(b + kh * (a - b)); c = faint(c + kl * (b - c)); const v = b - c; d = faint(d + kl * (v - d)); out[i] += (v - d) * gain(t);
  }
}
/** a note that falls from one pitch to another */
function fall(out: Float32Array, sr: number, from: number, to: number, quick: number, long: number, g: number, at = 0) {
  let ph = 0;
  for (let i = Math.round(at * sr); i < out.length; i++) { const t = i / sr - at; ph += (TAU * (to + (from - to) * Math.exp(-t * quick))) / sr; out[i] += (Math.sin(ph) + 0.35 * Math.sin(ph * 2) * Math.exp(-t * 3) + 0.2 * Math.sin(ph * 3) * Math.exp(-t * 5)) * Math.exp(-t / long) * (1 - Math.exp(-t * 400)) * g; }
}
/** stones and splinters: short knocks, thick at first then rarer */
function stones(l: Float32Array, r: Float32Array, sr: number, seed: string, from: number, many: number, long: number, g: number, low = 260, high = 1500) {
  const q = rng(hashSeed(seed));
  for (let k = 0; k < many; k++) {
    const at = from - Math.log(1 - 0.98 * q()) * long, f = low * (high / low) ** q(), d = 0.006 + 0.05 * q() * (400 / f), side = 0.2 + 0.6 * q(), a = g * (0.25 + 0.75 * q() ** 2) * Math.exp(-(at - from) / (long * 2.2)), n = Math.min(l.length, Math.round((at + d * 7) * sr));
    let lp = 0;
    for (let i = Math.round(at * sr); i < n; i++) { const t = i / sr - at; lp += ((q() * 2 - 1) - lp) * 0.4; const v = (Math.sin(TAU * f * t) * 0.6 + lp * 0.9) * Math.exp(-t / d) * a; l[i] += v * (1 - side) * 1.6; r[i] += v * side * 1.6; }
  }
}
/** the two sides brought together: driven gently, and never above `top` */
function done(l: Float32Array, r: Float32Array, sr: number, drive: number, top = 0.92) {
  let most = 1e-6;
  for (const ch of [l, r]) for (let i = 0; i < ch.length; i++) { ch[i] = Math.tanh(ch[i] * drive) * close(i, ch.length, sr); most = Math.max(most, Math.abs(ch[i])); }
  const k = top / most; for (const ch of [l, r]) for (let i = 0; i < ch.length; i++) ch[i] *= k;
}
const both = (l: Float32Array, r: Float32Array, make: (o: Float32Array) => void) => { const o = new Float32Array(l.length); make(o); for (let i = 0; i < o.length; i++) { l[i] += o[i]; r[i] += o[i]; } };
const sides = (l: Float32Array, r: Float32Array, make: (o: Float32Array, side: string) => void) => { make(l, 'g'); make(r, 'd'); };

const SOUNDS: Record<SkySound, { sec: number; fill: Fill }> = {
  // what comes: it swells for 1.4 s and stops dead on the blow
  gronde: { sec: 1.4, fill: (l, r, sr) => {
    sides(l, r, (o, s) => breath(o, sr, 'gronde' + s, () => 45, (t) => 140 + 900 * (t / 1.4) ** 3, (t) => 5 * (t / 1.4) ** 2.2));
    both(l, r, (o) => { let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / sr; ph += (TAU * (34 + 30 * (t / 1.4) ** 2)) / sr; o[i] += Math.sin(ph) * 0.6 * (t / 1.4) ** 2; } });
    done(l, r, sr, 1.1, 0.7);
  } },
  // two worlds touch: the blow, the crust that gives way for three seconds, the rocks
  mondes: { sec: 4.2, fill: (l, r, sr) => {
    both(l, r, (o) => { fall(o, sr, 118, 27, 9, 1.15, 1.25); fall(o, sr, 210, 48, 16, 0.4, 0.7); });
    sides(l, r, (o, s) => { breath(o, sr, 'mondes' + s, () => 60, (t) => 260 + 3800 * Math.exp(-t * 5), (t) => 5 * Math.exp(-t * 1.25) * (1 - Math.exp(-t * 500))); breath(o, sr, 'croute' + s, () => 280, () => 1100, (t) => 2.2 * Math.exp(-t * 0.9) * (0.35 + 0.65 * Math.abs(Math.sin(t * 7.3 + Math.sin(t * 17)))) * Math.min(1, t * 9)); });
    stones(l, r, sr, 'mondes', 0.12, 150, 0.85, 0.55); done(l, r, sr, 1.25);
  } },
  // a star throws its envelope away: a white crack, then a great breath that widens and gets darker
  eclat: { sec: 4.4, fill: (l, r, sr) => {
    both(l, r, (o) => fall(o, sr, 90, 24, 5, 1.5, 1.1));
    sides(l, r, (o, s) => { breath(o, sr, 'eclat' + s, () => 180, (t) => 700 + 7000 * Math.exp(-t * 7), (t) => 5.5 * Math.exp(-t * 6) * (1 - Math.exp(-t * 900))); breath(o, sr, 'souffle' + s, (t) => 70 + 260 * Math.exp(-t), (t) => 420 + 1900 * Math.exp(-t * 0.9), (t) => 4.4 * Math.min(1, t * 5) * Math.exp(-t * 0.85)); });
    done(l, r, sr, 1.15);
  } },
  // rock that splits: three dry cracks, the deep blow, then the pieces
  fend: { sec: 3.8, fill: (l, r, sr) => {
    const q = rng(hashSeed('fend'));
    for (const [at, g, side] of [[0, 1, 0.5], [0.085, 0.7, 0.3], [0.21, 0.85, 0.7]] as const) { let lp = 0; for (let i = Math.round(at * sr); i < Math.min(l.length, (at + 0.4) * sr); i++) { const t = i / sr - at; lp += ((q() * 2 - 1) - lp) * 0.55; const v = lp * (Math.exp(-t * 55) + 0.28 * Math.exp(-t * 11)) * g * 2.6; l[i] += v * (1 - side) * 1.6; r[i] += v * side * 1.6; } }
    both(l, r, (o) => fall(o, sr, 135, 31, 11, 0.8, 1.15)); sides(l, r, (o, s) => breath(o, sr, 'poussiere' + s, () => 220, () => 900, (t) => 1.6 * Math.min(1, t * 6) * Math.exp(-t * 1.5)));
    stones(l, r, sr, 'lune', 0.1, 190, 0.7, 0.6, 320, 2600); done(l, r, sr, 1.2);
  } },
  // space that opens: the air drawn in, then a low chord that turns on itself
  passage: { sec: 3.6, fill: (l, r, sr) => {
    sides(l, r, (o, s) => breath(o, sr, 'passage' + s, (t) => 160 + 700 * Math.min(1, t / 0.7), (t) => 380 + 2600 * Math.min(1, t / 0.7) * Math.exp(-Math.max(0, t - 0.7) * 1.4), (t) => 4.2 * (t < 0.7 ? (t / 0.7) ** 1.8 : Math.exp(-(t - 0.7) * 1.7))));
    [55, 82.5, 110.3, 164.6, 220.9, 331].forEach((f, k) => sides(l, r, (o, s) => { const w = (s === 'g' ? 1 : -1) * 0.6; let ph = k; for (let i = 0; i < o.length; i++) { const t = i / sr; ph += (TAU * f * (0.86 + 0.14 * Math.min(1, t / 0.8) + 0.004 * Math.sin(TAU * 0.7 * t + k + w))) / sr; o[i] += Math.sin(ph) * (0.34 / (1 + k * 0.28)) * Math.min(1, (t / 0.75) ** 2) * Math.exp(-Math.max(0, t - 0.9) * 0.8) * (0.75 + 0.25 * Math.sin(TAU * (1.1 + k * 0.23) * t + w)); } }));
    both(l, r, (o) => fall(o, sr, 70, 36, 4, 0.7, 0.8, 0.62)); done(l, r, sr, 1.1, 0.85);
  } },
  // a black hole: a note too low for anything alive, that beats slowly, and the breath of what falls in
  gouffre: { sec: 5, fill: (l, r, sr) => {
    const env = (t: number) => Math.min(1, t / 1.2) * Math.min(1, Math.max(0, 5 - t) / 1.8);
    [38, 38.6, 57.2, 76.4, 114.9, 229].forEach((f, k) => sides(l, r, (o, s) => { for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] += Math.sin(TAU * f * t + k + (s === 'g' ? 0 : 0.7)) * (0.5 / (1 + k * 0.45)) * env(t) * (0.8 + 0.2 * Math.sin(TAU * 0.33 * t + k)); } }));
    sides(l, r, (o, s) => breath(o, sr, 'gouffre' + s, () => 200, (t) => 900 + 420 * Math.sin(TAU * 0.21 * t + (s === 'g' ? 0 : 1.4)), (t) => 3.6 * env(t))); done(l, r, sr, 1.1, 0.75);
  } },
  // one breaker that falls: a dry clack and the hall that answers
  relais: { sec: 0.7, fill: (l, r, sr) => {
    const q = rng(hashSeed('relais'));
    for (const [at, g] of [[0, 1], [0.028, 0.6]] as const) for (let i = Math.round(at * sr); i < l.length; i++) { const t = i / sr - at, v = ((q() * 2 - 1) * Math.exp(-t * 420) + Math.sin(TAU * 340 * t) * Math.exp(-t * 60) * 0.7 + Math.sin(TAU * 92 * t) * Math.exp(-t * 17)) * g; l[i] += v; r[i] += v; }
    sides(l, r, (o, s) => breath(o, sr, 'hall' + s, () => 200, () => 1300, (t) => 1.5 * Math.min(1, t * 60) * Math.exp(-t * 8))); done(l, r, sr, 1.2, 0.85);
  } },
  // the hum of the mains, that goes down and out
  courant: { sec: 3, fill: (l, r, sr) => {
    both(l, r, (o) => { let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / sr, k = Math.min(1, t / 2.8), f = 100 * (1 - 0.72 * k * k); ph += (TAU * f) / sr; let v = 0; for (let h = 1; h <= 9; h++) v += Math.sin(ph * h) / h ** 0.9; o[i] += v * 0.3 * Math.min(1, t * 12) * (1 - k) ** 1.3; } });
    done(l, r, sr, 1, 0.6);
  } },
};
export const skyOf = (kind: string): { sec: number; fill: Fill } | null => SOUNDS[kind as SkySound] ?? null;

/** the sounds of a filmed scene that lasts `dur` seconds, in seconds from its start */
export function skySounds(d: Diagram, dur: number): { t: number; kind: SkySound; gain: number; pan?: [number, number, number] }[] {
  const what = skyEvent(d); if (!what || dur < 0.8) return [];
  const at = instantOf(d, dur), rise = (g: number) => (at > 1.5 ? [{ t: at - 1.4, kind: 'gronde' as const, gain: g }] : []);
  if (what === 'trounoir') return [{ t: 0.05, kind: 'gouffre', gain: 0.8 }];
  if (what === 'portail') return [{ t: Math.max(0, at - 0.1), kind: 'passage', gain: 0.9 }];
  if (what === 'soleil') return [...rise(0.55), { t: at, kind: 'eclat', gain: 1.1 }];
  if (what === 'lune') return [...rise(0.4), { t: at, kind: 'fend', gain: 1.1 }];
  if (what === 'collision') return [...rise(0.6), { t: at, kind: 'mondes', gain: 1.15 }];
  // quarter after quarter: the breakers fall one by one, from one side to the other, closer and closer
  const off = darkFor(dur, at), n = Math.max(3, Math.round(off * 1.7));
  return [{ t: at, kind: 'courant', gain: 0.6 }, ...Array.from({ length: n }, (_, i) => { const x = i % 2 ? 0.55 : -0.55; return { t: +(at + off * (i / n) ** 0.85).toFixed(3), kind: 'relais' as const, gain: 0.75 - 0.3 * (i / n), pan: [x, x, 0.1] as [number, number, number] }; })];
}

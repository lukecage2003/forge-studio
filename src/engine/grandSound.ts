/**
 * THE SOUND OF A GREAT MOMENT (engine/grand) — a light that is heard rising, the blow on the very word, what falls after
 * it. Worked out from numbers, the same each time. Most people watch on a phone, whose speaker plays nothing under
 * 150 Hz: each blow has its weight below, and its teeth above (the same blow, saturated), so that it is felt on both.
 * Pure: two channels to fill.
 */
import type { GrandAct } from './grand';
import { faint } from './loudness';
import { hashSeed, rng } from './rng';

export type GrandSound = 'charge' | 'eclat' | 'choc' | 'lueur';
/** seconds of each one; the light stops being heard a breath before the word */
export const GRAND_SOUND: Record<GrandSound, number> = { charge: 1.1, eclat: 3.4, choc: 1.7, lueur: 3.2 };
export const soundOfAct = (a: GrandAct): Exclude<GrandSound, 'charge'> => (a === 'explose' ? 'eclat' : a === 'coup' ? 'choc' : 'lueur');

const T2 = 2 * Math.PI, sat = Math.tanh;
/** a band of sound around `f` (state variable filter); `f` may change at each sample */
const band = (q: number) => { let lo = 0, bp = 0; return (x: number, f: number, sr: number) => { const k = 2 * Math.sin(Math.min(1.2, (Math.PI * f) / sr)); lo = faint(lo + k * bp); const hi = x - lo - q * bp; bp = faint(bp + k * hi); return bp; }; };
const low = () => { let y = 0; return (x: number, f: number, sr: number) => (y = faint(y + (x - y) * (1 - Math.exp((-T2 * f) / sr)))); };

export function fillGrand(kind: GrandSound, l: Float32Array, r: Float32Array, sr: number, tonic = 9): void {
  const n = l.length, q = rng(hashSeed('grand ' + kind)), w = () => q() * 2 - 1;
  if (kind === 'charge') {
    // it swells and climbs, then nothing: the word falls in that silence
    const stop = n - Math.round(0.055 * sr); let ph = 0;
    for (const ch of [l, r]) { const b = band(0.55), c = band(0.8), s = low(); ph = 0; for (let i = 0; i < stop; i++) { const u = i / stop, up = u ** 2.6, x = w(); ph += (T2 * (46 + 70 * u * u)) / sr; ch[i] = (b(x, 260 + 2900 * u ** 2.2, sr) * 0.55 + c(x, 120 + 640 * u, sr) * 0.5 + s(x, 90, sr) * 1.6 + Math.sin(ph) * 0.16) * up * (0.82 + 0.18 * Math.sin(T2 * (5 * u + 9 * u * u))) * Math.min(1, (stop - i) / (0.012 * sr)); } }
    return finish(l, r, sr, 0.6);
  }
  const hard = kind !== 'lueur', long = kind === 'eclat' ? 1 : kind === 'choc' ? 2.1 : 0.8;
  /* the blow itself, the same in both ears: what a phone and a car play alike */
  const deep = new Float32Array(n), mid = low(), air = band(0.9), teeth = band(0.75), teeth2 = band(0.9), body = low(), body2 = low(), cut = low(), rid = (x: number, f: number, s: number) => x - cut(x, f, s); let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, hit = 1 - Math.exp(-t * (hard ? 900 : 60)), x = w();
    p1 += (T2 * (hard ? 33 + 74 * Math.exp(-t * 13) : 41 + 26 * Math.exp(-t * 7))) / sr; p2 += (T2 * (hard ? 66 + 170 * Math.exp(-t * 21) : 82 + 40 * Math.exp(-t * 9))) / sr;
    const sub = Math.sin(p1) * Math.exp(-t * 2.5 * long) + 0.5 * Math.sin(p2) * Math.exp(-t * 7.5 * long);
    const mass = rid(body2(body(x, 420 + 3200 * Math.exp(-t * 7 * long), sr), 700 + 4200 * Math.exp(-t * 8 * long), sr), 170, sr) * 6.2 * Math.exp(-t * 2.3 * long);
    const crack = (air(x, 2300 + 1400 * Math.exp(-t * 30), sr) * Math.exp(-t * 34) + 0.6 * x * Math.exp(-t * 130)) * (hard ? 1.25 : 0.12);
    const raw = (sub * (hard ? 0.72 : 0.6) + mass * (hard ? 1 : 0.4)) * hit + crack;
    // its teeth: the weight itself, pushed until it breaks up, kept where a small speaker plays
    const bite = teeth(sat(sub * 6), 340, sr) * 1.15 * Math.exp(-t * 2.4 * long) + teeth2(sat(mid(raw, 1100, sr) * 3.2), 820, sr) * 0.8 * Math.exp(-t * 3.6 * long);
    deep[i] = sat((raw + bite * (hard ? 1.35 : 0.8)) * 1.25);
  }
  for (let i = 0; i < n; i++) { l[i] = deep[i] * 0.86; r[i] = l[i]; }
  if (kind === 'lueur') {
    // a low chord held by brass that opens with the light, in the key of the music
    const root = 45 + ((((tonic - 9) % 12) + 12) % 12) - (((tonic - 9 + 120) % 12) > 6 ? 12 : 0), notes = [root - 12, root, root + 7, root + 12, root + 19], f = notes.map((m) => 440 * 2 ** ((m - 69) / 12));
    f.forEach((f0, k) => { for (const [ch, off] of [[l, -1], [r, 1]] as const) { const lp = low(), lp2 = low(); let ph = q(); const df = f0 * (1 + off * 0.0022 * (1 + k)); for (let i = 0; i < n; i++) { const t = i / sr, on = 1 - Math.exp(-t * 34), off_ = Math.exp(-Math.max(0, t - 0.5) * 1.15), open = 520 + 3600 * (1 - Math.exp(-t * 5)) * Math.exp(-t * 0.9); ph += df / sr; if (ph >= 1) ph -= 1; ch[i] += lp2(lp(sat((ph * 2 - 1) * 2.2), open, sr), open * 1.4, sr) * on * off_ * [0.3, 0.44, 0.34, 0.36, 0.2][k]; } } });
    // the dust in the light
    for (let k = 0; k < 70; k++) { const at = q() ** 1.4 * 2.3, i0 = Math.round(at * sr), f0 = 2600 + 5200 * q(), g = 0.05 * (1 - at / 2.6) * (0.3 + 0.7 * q()), side = q(); for (let i = i0; i < Math.min(n, i0 + sr * 0.35); i++) { const t = (i - i0) / sr, v = Math.sin(T2 * f0 * t) * Math.exp(-t * 14) * (1 - Math.exp(-t * 900)) * g; l[i] += v * (1 - side) * 1.6; r[i] += v * side * 1.6; } }
  } else {
    // what was thrown up comes down: stones, near and far, on both sides, fewer and fewer
    const many = kind === 'eclat' ? 64 : 12, span = kind === 'eclat' ? 2.5 : 0.8;
    for (let k = 0; k < many; k++) {
      const at = 0.10 + span * q() ** 1.25, i0 = Math.round(at * sr), big = q() ** 2, f0 = 260 + 1900 * (1 - big) * (0.4 + 0.6 * q()), g = (0.34 + 0.85 * big) * Math.exp(-at * 0.75) * (0.4 + 0.6 * q()), side = 0.12 + 0.76 * q(), long2 = 0.012 + 0.05 * big, b = band(0.35), grit = band(0.8);
      for (let i = i0; i < Math.min(n, i0 + Math.round(long2 * 7 * sr)); i++) { const t = (i - i0) / sr, x = w(), v = (b(x, f0 * (1 + 0.5 * Math.exp(-t * 90)), sr) * 1.5 + grit(x, 3400, sr) * 0.35 * Math.exp(-t * 60)) * Math.exp(-t / long2) * g; l[i] += v * (1 - side) * 1.7; r[i] += v * side * 1.7; }
    }
    // the rumble that rolls away, wider than the blow
    for (const ch of [l, r]) { const a = low(), b = low(); for (let i = 0; i < n; i++) { const t = i / sr; ch[i] += b(a(w(), 210, sr), 260, sr) * 2.2 * (1 - Math.exp(-t * 5)) * Math.exp(-t * (kind === 'eclat' ? 1.35 : 3.4)); } }
  }
  finish(l, r, sr, 0.93);
}
/** nothing above `top`, and an end that is never a click */
function finish(l: Float32Array, r: Float32Array, sr: number, top: number): void {
  const n = l.length; let m = 1e-6; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(l[i]), Math.abs(r[i]));
  for (let i = 0; i < n; i++) { const e = (top / m) * Math.min(1, (n - i) / (0.12 * sr)); l[i] *= e; r[i] *= e; }
}

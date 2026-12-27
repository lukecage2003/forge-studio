/**
 * THE MELODY OF THE VOICE — how much it goes up and down, and from loud to soft, along the take. A passage told on one note
 * for a long time loses the listener before the story does. Measured against the rest of the same take: a calm voice is not
 * a flat one, and a voice always even is told once, not on every sentence. Nothing is corrected: only the speaker can. Pure.
 */
import type { Word } from '../types';
import { pitchTrack } from './disguise';

export interface Tune { /** one value a second: semitones between the low and the high notes around it (10 % to 90 %), and how many dB between its soft and its loud syllables; −1 where nobody speaks */ range: number[]; swing: number[] }
const HOP = 0.01, WIN = 6, r2 = (v: number) => Math.round(v * 100) / 100;
const at = (a: number[], q: number) => a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))];

/** the pitch of a piece and the level of each of its hundredths of a second */
export function tuneParts(x: Float32Array, sr: number): { f0: Float32Array; db: Float32Array } {
  const f0 = pitchTrack(x, sr), h = Math.round(sr * HOP), db = new Float32Array(f0.length);
  for (let f = 0; f < db.length; f++) { let e = 0; for (let i = f * h; i < Math.min(x.length, (f + 1) * h); i++) e += x[i] * x[i]; db[f] = 10 * Math.log10(e / h + 1e-10); }
  return { f0, db };
}
export function tuneOf(f0: Float32Array, db: Float32Array): Tune {
  const n = Math.ceil(f0.length * HOP), range: number[] = [], swing: number[] = [], k = Math.round(WIN / 2 / HOP);
  for (let s = 0; s < n; s++) {
    const m = Math.round((s + 0.5) / HOP), st: number[] = [], lv: number[] = [];
    // the first and last instants of a voiced piece slide: they say nothing of the melody
    for (let f = Math.max(2, m - k); f < Math.min(f0.length - 2, m + k); f++) if (f0[f] && f0[f - 2] && f0[f + 2]) { st.push(12 * Math.log2(f0[f] / 100)); lv.push(db[f]); }
    if (st.length < (2 * k) / 6) { range.push(-1); swing.push(-1); continue; }
    st.sort((a, b) => a - b); lv.sort((a, b) => a - b); range.push(r2(at(st, 0.9) - at(st, 0.1))); swing.push(r2(at(lv, 0.9) - at(lv, 0.15)));
  }
  return { range, swing };
}
export interface Flat { s: number; e: number; /** semitones there, and in the lively half of the take */ range: number; usual: number }
/** under this many semitones a voice is heard as one note, whoever speaks */
export const ONE_NOTE = 3.6;
/** the passages told on one note, twelve seconds at least, the longest first */
export function flatParts(t: Tune, min = 12): Flat[] {
  const said = t.range.filter((v) => v >= 0).sort((a, b) => a - b); if (said.length < min) return [];
  const usual = at(said, 0.7), under = Math.max(ONE_NOTE, Math.min(5, usual * 0.64)), out: Flat[] = [];
  let a = -1, gap = 0;
  for (let i = 0; i <= t.range.length; i++) {
    const v = t.range[i] ?? 99, low = v >= 0 && v < under;
    if (low) { if (a < 0) a = i; gap = 0; continue; }
    // a silence, or one word higher than the others, does not break the monotony
    if (a >= 0 && i < t.range.length && (v < 0 || v < under * 1.12) && ++gap <= 2) continue;
    if (a >= 0) { const e = i - gap, l = t.range.slice(a, e).filter((q) => q >= 0); if (e - a >= min) out.push({ s: a, e, range: r2(l.reduce((n, q) => n + q, 0) / l.length), usual }); }
    a = -1; gap = 0;
  }
  return out.sort((p, q) => q.e - q.s - (p.e - p.s));
}
/** what to say about it: the sentence where it starts, in the words of the speaker */
export const flatText = (f: Flat, words: Word[]): string => { const l = words.filter((w) => w.s >= f.s - 0.3).slice(0, 6).map((w) => w.w).join(' '); return `Ta voix reste sur la même note pendant ${Math.round(f.e - f.s)} s${l ? ` à partir de « ${l}… »` : ''}. Relis ce passage en montant sur le mot important.`; };

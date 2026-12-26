/**
 * VOICE FIRST — is every sentence clearly above the music, and does the mix survive a phone? After pyloudnorm
 * (Christian Steinmetz, MIT: loudness measured the way the ear and the platforms do), applied sentence by sentence.
 * Where the music covers a sentence, its own curve is lowered there: the same project plays in the preview and in the
 * export. Pure functions.
 */
import type { Project } from '../types';
import { valueAt } from './audio';
import { Meter } from './loudness';

/** one-pole high-pass then low-pass, twice: the band where words are understood */
function speechBand(x: Float32Array, sr: number, lo = 300, hi = 4000): Float32Array {
  const y = x.slice(), kl = 1 - Math.exp((-2 * Math.PI * lo) / sr), kh = 1 - Math.exp((-2 * Math.PI * Math.min(hi, sr * 0.45)) / sr);
  for (let pass = 0; pass < 2; pass++) { let l = 0, h = 0; for (let i = 0; i < y.length; i++) { l += kl * (y[i] - l); h += kh * (y[i] - l - h); y[i] = h; } }
  return y;
}
export const bandDb = (x: Float32Array, sr: number) => { const y = speechBand(x, sr); let e = 0; for (const v of y) e += v * v; return 10 * Math.log10(e / Math.max(1, y.length) + 1e-12); };

export interface Heard { s: number; e: number; /** the voice above the music, dB, in the band of the words */ gap: number }
/** voice and music of the timeline, mono, for a stretch of it */
export type Reader = (kind: 'voice' | 'music', s: number, e: number) => Float32Array;
export function heard(phrases: { s: number; e: number }[], read: Reader, sr: number): Heard[] {
  return phrases.filter((f) => f.e - f.s >= 0.3).map((f) => ({ ...f, gap: bandDb(read('voice', f.s, f.e), sr) - bandDb(read('music', f.s, f.e), sr) }));
}
/** under this the ear has to look for the words; what a narration mix aims at */
export const LOW = 12, AIM = 15;

/** the music lowered under the sentences it covers (never by more than 9 dB: it stays a music) */
export function clearVoice(p: Project, h: Heard[]): { project: Project; helped: Heard[] } {
  const low = h.filter((x) => x.gap < LOW && Number.isFinite(x.gap));
  if (!low.length) return { project: p, helped: [] };
  let c: [number, number][] = p.musicCurve?.length ? [...p.musicCurve] : [[0, 1]];
  for (const x of low) {
    const k = 10 ** (-Math.min(9, AIM - x.gap) / 20), a = Math.max(0, x.s - 0.35), b = Math.max(0.01, x.s - 0.08), d = x.e + 0.05, z = x.e + 0.5, at = (t: number) => valueAt(c, t);
    const edge: [number, number][] = [[a, at(a)], [b, at(b) * k], [d, at(d) * k], [z, at(z)]];
    c = [...c.filter(([t]) => t < a || t > z), ...c.filter(([t]) => t > b && t < d).map(([t, v]): [number, number] => [t, v * k]), ...edge].sort((q, r) => q[0] - r[0]);
  }
  return { project: { ...p, musicCurve: c.map(([t, v]): [number, number] => [+t.toFixed(3), +v.toFixed(4)]) }, helped: low };
}

/** `onPhone` and the loudness itself, on a sound that comes in pieces */
export class PhoneMeter {
  private full: Meter; private cut: Meter; private one: Meter; private low: number[] = []; private k: number; private wide = false;
  constructor(sr: number) { this.full = new Meter(sr); this.cut = new Meter(sr); this.one = new Meter(sr); this.k = 1 - Math.exp((-2 * Math.PI * 250) / sr); }
  feed(ch: Float32Array[]) {
    const k = this.k; this.full.feed(ch);
    this.cut.feed(ch.map((c, i) => { let a = this.low[i * 2] ?? 0, b = this.low[i * 2 + 1] ?? 0; const y = new Float32Array(c.length); for (let j = 0; j < c.length; j++) { a += k * (c[j] - a); const v = c[j] - a; b += k * (v - b); y[j] = v - b; } this.low[i * 2] = a; this.low[i * 2 + 1] = b; return y; }));
    if (ch.length > 1) { this.wide = true; const m = ch[0].map((v, i) => (v + ch[1][i]) / 2); this.one.feed([m, m]); }
  }
  result(): { full: number; low: number; mono: number } {
    const full = this.full.result().integrated; if (!Number.isFinite(full)) return { full, low: 0, mono: 0 };
    return { full, low: full - this.cut.result().integrated, mono: this.wide ? full - this.one.result().integrated : 0 };
  }
}
/** what a phone speaker takes away: it gives nothing under 250 Hz or so, and plays both sides as one (dB lost) */
export function onPhone(ch: Float32Array[], sr: number): { low: number; mono: number } { const m = new PhoneMeter(sr); m.feed(ch); const { low, mono } = m.result(); return { low, mono }; }

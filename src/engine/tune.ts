/**
 * NOTES OF A MUSIC — its key, so that the impacts of the edit fall in tune, and the best place to loop it, so that no
 * join is heard. Written for Forge after librosa (chroma of a sound and key profiles, ISC) and PyMusicLooper (Hazem
 * Nabil, MIT: a loop joins two moments with the same notes at the same loudness). Pure functions, no randomness.
 */
import { fft } from './denoise';

const N = 4096;
/** about 11 kHz is enough for the notes of a chord, and four times quicker */
function thin(x: ArrayLike<number>, sr: number, from: number, to: number): { y: Float64Array; sr: number } {
  const k = Math.max(1, Math.floor(sr / 11025)), a = Math.max(0, Math.round(from * sr)), n = Math.max(0, Math.floor((Math.min(x.length, Math.round(to * sr)) - a) / k)), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[a + i * k + j]; y[i] = s / k; }
  return { y, sr: sr / k };
}
/** power spectrum of a stretch, averaged over its frames */
function spectrum(x: ArrayLike<number>, sr: number, from: number, to: number): { p: Float64Array; hz: number } {
  const { y, sr: r } = thin(x, sr, from, to), p = new Float64Array(N / 2);
  let frames = 0;
  for (let o = 0; o === 0 || o + N <= y.length; o += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N && o + i < y.length; i++) re[i] = y[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let i = 0; i < N / 2; i++) p[i] += re[i] * re[i] + im[i] * im[i];
    frames++;
  }
  for (let i = 0; i < p.length; i++) p[i] /= frames;
  return { p, hz: r / N };
}
/** how much of each of the twelve notes is heard (C first), sum 1 */
export function chroma(x: ArrayLike<number>, sr: number, from: number, to: number): number[] {
  const { p, hz } = spectrum(x, sr, from, to), c = new Array<number>(12).fill(0);
  // only the tops of the peaks: a drum spreads over every note, a chord does not
  for (let i = Math.max(2, Math.ceil(80 / hz)); i < Math.min(p.length - 1, 2000 / hz); i++) if (p[i] > p[i - 1] && p[i] >= p[i + 1]) {
    const f = (i + (0.5 * (p[i - 1] - p[i + 1])) / (p[i - 1] - 2 * p[i] + p[i + 1] || 1)) * hz, m = 69 + 12 * Math.log2(f / 440);
    c[((Math.round(m) % 12) + 12) % 12] += Math.sqrt(p[i]) * Math.max(0, 1 - 2 * Math.abs(m - Math.round(m)));
  }
  const s = c.reduce((a, b) => a + b, 0);
  return s ? c.map((v) => v / s) : c;
}
const corr = (a: number[], b: number[]) => { const ma = a.reduce((s, v) => s + v, 0) / a.length, mb = b.reduce((s, v) => s + v, 0) / b.length; let n = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return da && db ? n / Math.sqrt(da * db) : 0; };
// Krumhansl and Kessler: how well each note belongs to a major and to a minor key
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export interface Key { /** pitch class of the tonic, 0 = C */ tonic: number; minor: boolean; /** how much better than the next tonic */ sure: number }
export function keyOf(c: number[]): Key {
  const all = [...Array(12).keys()].flatMap((t) => [MAJOR, MINOR].map((prof, m) => ({ tonic: t, minor: m === 1, r: corr(c, c.map((_, i) => prof[(i - t + 12) % 12])) }))).sort((a, b) => b.r - a.r || a.tonic - b.tonic);
  return { tonic: all[0].tonic, minor: all[0].minor, sure: all[0].r > 0.45 ? all[0].r - all.find((k) => k.tonic !== all[0].tonic)!.r : 0 };
}
/** the low note of a drum hit or a boom, Hz; null when it has none */
export function lowNote(x: ArrayLike<number>, sr: number): number | null {
  const { p, hz } = spectrum(x, sr, 0, Math.min(x.length / sr, 0.75)), a = Math.ceil(30 / hz), b = Math.floor(170 / hz);
  let top = a, sum = 0;
  for (let i = a; i <= b; i++) { sum += p[i]; if (p[i] > p[top]) top = i; }
  const near = p[top - 1] + p[top] + p[top + 1];
  return sum && near / sum > 0.35 ? (top + (0.5 * (p[top - 1] - p[top + 1])) / (p[top - 1] - 2 * p[top] + p[top + 1] || 1)) * hz : null;
}
/** the speed that brings a low note onto the tonic or its fifth, whichever is nearer (three semitones and a half at most) */
export function tuneRate(note: number | null, tonic: number | undefined): number {
  if (!note || tonic == null) return 1;
  const m = 69 + 12 * Math.log2(note / 440);
  const to = (pc: number) => { let d = (((pc - m) % 12) + 12) % 12; if (d > 6) d -= 12; return d; };
  const a = to(tonic), b = to(tonic + 7), d = Math.abs(a) <= Math.abs(b) + 0.5 ? a : b;
  return 2 ** (d / 12);
}
const level = (x: ArrayLike<number>, sr: number, a: number, b: number) => { let e = 0, n = 0; for (let i = Math.max(0, Math.round(a * sr)); i < Math.min(x.length, Math.round(b * sr)); i += 4) { e += x[i] * x[i]; n++; } return 10 * Math.log10(e / Math.max(1, n) + 1e-10); };
/**
 * Where to come back in a track that ends its turn at `out` (seconds of the track): the first beat of a bar whose two
 * seconds sound most like the ones the track is leaving. `need`: what is still to be played from there.
 */
export function bestReturn(x: ArrayLike<number>, sr: number, bars: number[], out: number, need: number, over = 2): { at: number; like: number } | null {
  const c0 = chroma(x, sr, out - over, out), l0 = level(x, sr, out - over, out), end = x.length / sr;
  let best: { at: number; like: number } | null = null;
  const room = (b: number) => Math.min(1, (Math.min(end, out) - b) / Math.max(1, need));
  for (const b of bars) {
    // never the place it is leaving, and enough music left to be worth coming back to
    if (Math.abs(b + over - out) < 4 || b + over > end || room(b) < 0.6 && need > 8) continue;
    const c = chroma(x, sr, b, b + over);
    let dot = 0, n0 = 0, n1 = 0; for (let i = 0; i < 12; i++) { dot += c0[i] * c[i]; n0 += c0[i] ** 2; n1 += c[i] ** 2; }
    const like = (n0 && n1 ? dot / Math.sqrt(n0 * n1) : 0) - Math.abs(level(x, sr, b, b + over) - l0) / 24 + 0.1 * room(b);
    if (!best || like > best.like + 1e-9) best = { at: b, like };
  }
  return best;
}

/**
 * THE RADIO VOICE, taken further than the generic chain (engine/voicepro), for a take the user recorded alone:
 *  1. `closeGaps`: between two phrases there is only silence. Mouth clicks, breaths and handling noise before a
 *     phrase go; the attack and the tail of every word stay whole; a breath inside a phrase is only lowered.
 *  2. `tuneTone`: the EQ that brings THIS voice and mic to a broadcast curve, measured after the whole chain
 *     (compression changes the tone too) and corrected until it lands, instead of one guess before it.
 *  3. `enrich`: body and density. A little harmonic warmth on the low register, and a heavily compressed copy
 *     mixed under the voice: soft words come forward, loud ones are not squashed.
 * Pure, deterministic, measured. The recording itself is never changed.
 */
import { BANDS, measureBands, TARGET, voiceEqFilters } from './voiceMatch';
import { filter, polishVoice, rbj, type MicKind } from './voicepro';

const FR = 0.005;
const lin = (d: number) => Math.pow(10, d / 20);

export interface Gaps { /** where the voice is, seconds */ phrases: { s: number; e: number }[]; /** clicks taken out */ clicks: number[]; threshold: number }

/** where the voice really is: its level in the voice's own band, frame by frame, against the silence of the take */
export function findPhrases(x: Float32Array, sr: number): Gaps {
  // the real length of a frame: at 44.1 kHz it is 5.011 ms, and counting 5 ms closed the words 0.28 s early after two minutes
  const n = Math.round(sr * FR), fr = n / sr;
  let y = x;
  for (const q of [rbj('hp', 170, sr), rbj('hp', 170, sr), ...(sr > 24000 ? [rbj('lp', 11000, sr)] : [])]) y = filter(y, q);
  const L: number[] = [];
  for (let i = 0; i + n <= y.length; i += n) { let e = 0; for (let k = i; k < i + n; k++) e += y[k] * y[k]; L.push(10 * Math.log10(e / n + 1e-14)); }
  if (L.length < 60) return { phrases: [], clicks: [], threshold: -120 };
  const sorted = [...L].sort((a, b) => a - b), at = (q: number) => sorted[Math.floor((sorted.length - 1) * q)];
  // the silence: the quiet frames; a take with no pause at all has nothing to close
  const floor = Math.max(at(0.08), -110), loud = at(0.9);
  if (loud - floor < 18) return { phrases: [], clicks: [], threshold: -120 };
  const thr = Math.max(floor + 8, loud - 27), runs: [number, number][] = [];
  for (let i = 0; i < L.length; i++) {
    if (L[i] <= thr) continue;
    let j = i; while (j < L.length && L[j] > thr) j++;
    const last = runs[runs.length - 1];
    // a consonant's own silence (« p », « t ») is inside the word
    if (last && i - last[1] < 10) last[1] = j; else runs.push([i, j]);
    i = j;
  }
  // a click: short, alone, away from any word. A real short word (« à », « où ») is longer or touches its neighbours
  const clicks: number[] = [], kept: [number, number][] = [];
  const peak = (r: [number, number]) => Math.max(...L.slice(r[0], r[1]));
  runs.forEach((r, i) => {
    const before = i ? r[0] - runs[i - 1][1] : 1e9, after = i < runs.length - 1 ? runs[i + 1][0] - r[1] : 1e9, d = r[1] - r[0];
    // the release of a last « t » or « k », set apart by the closed mouth: it belongs to the word before it
    const release = before <= 32 && after > before && d < 30 && peak(r) > loud - 30;
    if (release) { kept.push(r); return; }
    if (d < 14 && before > 16 && after > 16) { clicks.push(+(r[0] * fr).toFixed(3)); return; }
    // a breath: a little longer, weak all along, set apart
    if (d < 90 && before > 16 && after > 8 && peak(r) < loud - 24) { clicks.push(+(r[0] * fr).toFixed(3)); return; }
    kept.push(r);
  });
  // a word dies away far below the threshold (« -e », « -s », the air of a last vowel): follow it down until it
  // reaches the silence, or until the sound rises again (a breath), 0.3 s at most
  const smooth = (i: number) => { const a = Math.max(0, i - 2), b = Math.min(L.length, i + 3); let v = 0; for (let k = a; k < b; k++) v += L[k]; return v / (b - a); };
  const tail = (from: number) => {
    const stop = Math.min(L.length, from + 60); let low = Infinity, at = from;
    for (let i = from; i < stop; i++) {
      const v = smooth(i);
      if (v < low) { low = v; at = i; }
      if (v > low + 6) {
        // a short puff right after the word (« ti-tre », « pos-te ») is its last syllable; a breath comes later or lasts
        let j = i; while (j < L.length && smooth(j) > low + 6) j++;
        if (i - from > 24 || j - i > 28) break;
        at = i = j; low = smooth(j); continue;
      }
      if (v < floor + 5 && i - from > 24) break;
    }
    return at;
  };
  return { phrases: kept.map((r) => ({ s: Math.max(0, r[0] * fr - 0.025), e: Math.min(x.length / sr, Math.max(r[1] * fr + 0.06, tail(r[1]) * fr + 0.03)) })), clicks, threshold: +thr.toFixed(1) };
}

/** silence between the phrases (a pause over 0.18 s), breaths inside them lowered by 14 dB, every edge faded */
export function closeGaps(ch: Float32Array[], sr: number): { channels: Float32Array[]; gaps: Gaps } {
  const gaps = findPhrases(ch[0], sr), ph = gaps.phrases;
  if (!ph.length) return { channels: ch, gaps };
  const len = ch[0].length, g = new Float32Array(len).fill(1);
  const duck = (s: number, e: number, to: number, fall: number, rise: number) => {
    const a = Math.max(0, Math.round(s * sr)), b = Math.min(len, Math.round(e * sr)), f = Math.max(1, Math.round(fall * sr)), r = Math.max(1, Math.round(rise * sr));
    for (let i = a; i < b; i++) {
      const down = a === 0 ? 1 : Math.min(1, (i - a) / f), up = b === len ? 1 : Math.min(1, (b - i) / r), k = Math.min(down, up);
      g[i] = 1 - (1 - to) * (0.5 - 0.5 * Math.cos(Math.PI * k));
    }
  };
  duck(0, ph[0].s, 0, 0.03, 0.006);
  for (let i = 1; i < ph.length; i++) { const s = ph[i - 1].e, e = ph[i].s; if (e - s > 0.095) duck(s, e, 0, 0.06, 0.006); else if (e - s > 0.03) duck(s, e, 0.2, 0.012, 0.006); }
  duck(ph[ph.length - 1].e, len / sr, 0, 0.06, 0.006);
  return { channels: ch.map((c) => { const y = new Float32Array(len); for (let i = 0; i < len; i++) y[i] = c[i] * g[i]; return y; }), gaps };
}

/** warmth on the low register and a dense copy under the voice */
export function enrich(ch: Float32Array[], sr: number): Float32Array[] {
  return ch.map((x) => {
    // the low register, driven gently: its harmonics carry the body on a phone speaker, where the real lows are lost
    const low = filter(filter(x, rbj('hp', 90, sr)), rbj('lp', 320, sr));
    const warm = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) { const v = low[i] * 3; warm[i] = Math.tanh(v + 0.25 * v * v) - v; }
    const harm = filter(filter(warm, rbj('hp', 180, sr)), rbj('lp', 1800, sr));
    // the dense copy: 6:1 from −30 dBFS, quick, level brought back up
    const ca = Math.exp(-1 / (sr * 0.004)), cr = Math.exp(-1 / (sr * 0.09)), y = new Float32Array(x.length);
    let env = 0;
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(x[i]); env = a > env ? ca * env + (1 - ca) * a : cr * env + (1 - cr) * a;
      const over = 20 * Math.log10(Math.max(env, 1e-9)) + 30, gr = over > 0 ? -over * (5 / 6) : 0;
      y[i] = x[i] * 0.72 + x[i] * lin(gr + 13) * 0.42 + harm[i] * 0.22;
    }
    return y;
  });
}

export interface Tuned { eq: { f: number; g: number }[]; before: number[]; after: number[] }
/** mean distance (dB) to the broadcast curve */
export const toneGap = (b: number[]) => { const d = b.map((v, i) => Math.abs(v - TARGET[i])).filter(Number.isFinite); return d.reduce((n, v) => n + v, 0) / Math.max(1, d.length); };

/** the EQ of this voice, corrected on what comes out of the whole chain; null when the take is too short to measure */
export function tuneTone(x: Float32Array, sr: number, mic: MicKind = 'studio'): Tuned | null {
  // 40 s of voice tell its tone; the rest would only take time
  const part = x.length > sr * 40 ? x.subarray(0, sr * 40) : x, before = measureBands(part, sr);
  if (!before) return null;
  // a phone recording at a low rate has no upper bands: they are neither measured nor corrected
  const has = BANDS.map((f, i) => f < sr * 0.45 && Number.isFinite(before[i]));
  const want = BANDS.map((_, i) => (has[i] ? TARGET[i] - before[i] : 0));
  let best: Tuned | null = null;
  for (let k = 0; k < 4; k++) {
    // a boost past +7 dB would bring up noise more than voice
    const eq = BANDS.map((f, i) => ({ f, g: +Math.max(-6, Math.min(7, want[i])).toFixed(1) })).filter((b) => b.f !== 200 && b.f !== 400 && Math.abs(b.g) >= 0.5);
    const after = measureBands(enrich(polishVoice([part], sr, 'radio', mic, voiceEqFilters(eq, sr)).channels, sr)[0], sr);
    if (!after) break;
    if (!best || toneGap(after) < toneGap(best.after)) best = { eq, before, after };
    BANDS.forEach((_, i) => { if (has[i] && Number.isFinite(after[i])) want[i] += (TARGET[i] - after[i]) * 0.8; });
  }
  return best;
}

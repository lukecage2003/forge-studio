/**
 * THE SPEAKER'S OWN VOICE — the tone of a take (voice + mic + room) measured octave by octave on the
 * spoken parts only, compared with the tone of a broadcast voice, and the difference corrected part of
 * the way (60 %, at most ±3 dB per band): a dull take gets its presence back, a boxy one loses its box,
 * a voice that is already right is left alone. Measured once on a real take, kept for the channel,
 * applied in the radio chain in place of the generic studio / lavalier EQ (engine/voicepro).
 */
import { filter, rbj, type Bq } from './voicepro';

export const BANDS = [100, 200, 400, 800, 1600, 3200, 6400, 12000];
/**
 * long-term spectrum of a broadcast voice per octave, dB relative to the 200–400 Hz body: the classic
 * speech curve (most energy around 250–500 Hz, falling about 4–5 dB per octave above 1 kHz), a little
 * brighter in the presence octaves as radio voices are
 */
export const TARGET = [-4, 0, 0, -2, -6, -8.5, -11, -16];

/** band levels (dB, relative to the 200–400 Hz body) of the spoken parts of a take */
export function measureBands(x: Float32Array, sr: number): number[] | null {
  // spoken parts: 20 ms frames well above the take's quiet frames
  const fr = Math.round(sr * 0.02), lv: number[] = [];
  for (let i = 0; i + fr <= x.length; i += fr) { let e = 0; for (let k = i; k < i + fr; k++) e += x[k] * x[k]; lv.push(10 * Math.log10(e / fr + 1e-12)); }
  if (lv.length < 50) return null;
  const sorted = [...lv].sort((a, b) => a - b), floor = sorted[Math.floor(sorted.length * 0.1)], loud = sorted[Math.floor(sorted.length * 0.95)];
  const thr = Math.max(floor + 12, loud - 30);
  const keep = lv.map((v, i) => (v > thr ? i : -1)).filter((i) => i >= 0);
  if (keep.length * 0.02 < 1.5) return null; // under 1.5 s of voice: nothing reliable
  const sp = new Float32Array(keep.length * fr);
  keep.forEach((i, k) => sp.set(x.subarray(i * fr, i * fr + fr), k * fr));
  const out = BANDS.map((f) => {
    const lo = f / Math.SQRT2, hi = Math.min(f * Math.SQRT2, sr * 0.45);
    let y: Float32Array = sp;
    for (const q of [rbj('hp', lo, sr), rbj('hp', lo, sr), rbj('lp', hi, sr), rbj('lp', hi, sr)]) y = filter(y, q);
    let e = 0; for (let i = 0; i < y.length; i++) e += y[i] * y[i];
    return 10 * Math.log10(e / y.length + 1e-15);
  });
  const ref = (out[1] + out[2]) / 2;
  return out.map((v) => +(v - ref).toFixed(2));
}

/** the correction for a measured take: 60 % of the gap to the broadcast curve, at most ±3 dB per band */
export function voiceCorrection(bands: number[]): { f: number; g: number }[] {
  return BANDS.map((f, i) => ({ f, g: +Math.max(-3, Math.min(3, (TARGET[i] - bands[i]) * 0.6)).toFixed(1) }))
    // the 200–400 Hz body is the reference: it never moves; tiny corrections are not worth a filter
    .filter((b) => b.f !== 200 && b.f !== 400 && Math.abs(b.g) >= 0.5);
}

/** the measure and the correction in one go (null when the take is too short or silent) */
export function matchVoice(x: Float32Array, sr: number): { bands: number[]; eq: { f: number; g: number }[] } | null {
  const bands = measureBands(x, sr);
  return bands ? { bands, eq: voiceCorrection(bands) } : null;
}

/** the filters of a correction, after the rumble high-pass (octave-wide bells; a shelf for the air band) */
export function voiceEqFilters(eq: { f: number; g: number }[], sr: number): Bq[] {
  const hp = [rbj('hp', 80, sr, 0.54), rbj('hp', 80, sr, 1.31)];
  return [...hp, ...eq.filter((b) => b.f < sr * 0.45).map((b) => (b.f >= 12000 ? rbj('hshelf', 9000, sr, 0.707, b.g) : rbj('peak', b.f, sr, 1.4, b.g)))];
}

/** a short French description of what the correction does, for the toast */
export function describeEq(eq: { f: number; g: number }[]): string {
  if (!eq.length) return 'ta voix est déjà équilibrée : aucune correction';
  const name = (f: number) => (f <= 100 ? 'graves' : f <= 800 ? (f === 800 ? 'son « en boîte » (800 Hz)' : 'bas-médium') : f <= 1600 ? 'médium' : f <= 3200 ? 'présence' : f <= 6400 ? 'clarté' : 'air');
  return eq.map((b) => `${name(b.f)} ${b.g > 0 ? '+' : ''}${b.g} dB`).join(', ');
}

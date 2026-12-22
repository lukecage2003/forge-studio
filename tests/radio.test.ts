import { describe, expect, it } from 'vitest';
import { closeGaps, enrich, findPhrases, toneGap, tuneTone } from '../src/engine/radio';
import { rng } from '../src/engine/rng';
import { filter, rbj, speechSpread } from '../src/engine/voicepro';

// takes are decoded at 48 kHz by the browser
const sr = 48000;
/** a voice-like take: harmonics of 120 Hz in syllables, over a very low room noise */
function take(phrases: [number, number][], T: number, clicks: number[] = []): Float32Array {
  const x = new Float32Array(T * sr), R = rng(7);
  for (let i = 0; i < x.length; i++) x[i] = (R() - 0.5) * 2e-4;
  for (const [a, b] of phrases) for (let i = Math.round(a * sr); i < b * sr; i++) {
    const t = i / sr, syl = 0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * (t - a)), edge = Math.min(1, (t - a) / 0.008, (b - t) / 0.02);
    let v = 0; for (let h = 1; h <= 40; h++) v += Math.sin(2 * Math.PI * 120 * h * t) / h; x[i] += 0.08 * v * syl * edge;
  }
  for (const c of clicks) for (let i = 0; i < 0.012 * sr; i++) x[Math.round(c * sr) + i] += 0.05 * Math.sin(2 * Math.PI * 2500 * i / sr) * Math.exp(-i / 120);
  return x;
}
const db = (x: Float32Array, a: number, b: number) => { let e = 0; const i0 = Math.round(a * sr), i1 = Math.round(b * sr); for (let i = i0; i < i1; i++) e += x[i] * x[i]; return 10 * Math.log10(e / (i1 - i0) + 1e-15); };

describe('voix d’antenne', () => {
  const P: [number, number][] = [[0.8, 2], [2.6, 4], [4.5, 6]], x = take(P, 7, [0.4, 2.3]);
  it('trouve chaque phrase à 30 ms près et le clic de bouche avant elle', () => {
    const g = findPhrases(x, sr);
    expect(g.phrases).toHaveLength(3);
    g.phrases.forEach((p, i) => { expect(Math.abs(p.s - P[i][0])).toBeLessThan(0.035); expect(p.e).toBeGreaterThanOrEqual(P[i][1] - 0.01); });
    expect(g.clicks.map((c) => +c.toFixed(1))).toEqual([0.4, 2.3]);
  });
  it('silence net avant la phrase, attaque et fin intactes', () => {
    const y = closeGaps([x], sr).channels[0];
    expect(db(y, 0.3, 0.7)).toBeLessThan(-120); expect(db(y, 2.2, 2.5)).toBeLessThan(-120);
    for (const [a, b] of P) { expect(Math.abs(db(y, a, a + 0.05) - db(x, a, a + 0.05))).toBeLessThan(0.1); expect(Math.abs(db(y, b - 0.1, b) - db(x, b - 0.1, b))).toBeLessThan(0.1); }
  });
  it('une prise sans silence (musique, foule) n’est pas découpée', () => {
    const full = take([[0, 6]], 6), y = closeGaps([full], sr).channels[0]; expect(Math.abs(db(y, 0.1, 5.9) - db(full, 0.1, 5.9))).toBeLessThan(0.01);
  });
  it('un timbre creux et sourd se rapproche de la courbe d’antenne, mesuré après toute la chaîne', () => {
    let dull = take([[0.3, 3], [3.4, 6], [6.4, 9]], 9.3);
    for (const f of [rbj('peak', 800, sr, 1.4, -6), rbj('peak', 1600, sr, 1.4, -5), rbj('lshelf', 130, sr, 0.7, -5)]) dull = filter(dull, f);
    const t = tuneTone(dull, sr, 'lav')!;
    expect(toneGap(t.after)).toBeLessThan(toneGap(t.before) * 0.6);
    expect(t.eq.every((b) => b.g <= 7 && b.g >= -6)).toBe(true);
    expect(tuneTone(new Float32Array(sr), sr)).toBeNull();
  }, 20_000);
  it('plus dense : l’écart entre phrases fortes et faibles se resserre', () => {
    const v = take([[0.3, 3], [3.4, 6], [6.4, 9]], 9.3); for (let i = 3.2 * sr; i < 6.2 * sr; i++) v[i] *= 0.3;
    expect(speechSpread(enrich([v], sr)[0], sr)).toBeLessThan(speechSpread(v, sr) - 1.5);
  });
});

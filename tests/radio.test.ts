import { describe, expect, it } from 'vitest';
import { closeGaps, enrich, findPhrases, toneGap, tuneTone } from '../src/engine/radio';
import { rng } from '../src/engine/rng';
import { filter, rbj, speechSpread } from '../src/engine/voicepro';

// the browser decodes at the rate of the sound card: 44.1 or 48 kHz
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
  it('à 44,1 kHz, la fin des mots reste entière même après deux minutes', () => {
    const r = 44100, T = 125, y = new Float32Array(T * r), R = rng(5);
    for (let i = 0; i < y.length; i++) { const t = i / r; y[i] = (R() - 0.5) * 2e-4 + (t % 2 < 1.2 ? 0.1 * Math.sin(2 * Math.PI * 300 * t) : 0); }
    const g = findPhrases(y, r); expect(g.phrases).toHaveLength(63);
    g.phrases.slice(0, -1).forEach((p, i) => { expect(p.e).toBeGreaterThanOrEqual(i * 2 + 1.2); expect(p.e).toBeLessThan(i * 2 + 1.4); expect(Math.abs(p.s - i * 2)).toBeLessThan(0.04); });
  });
  it('une fin douce qui s’éteint est gardée, le souffle qui suit non', () => {
    // a last vowel dying away over 0.25 s, then a breath 0.15 s later
    const y = take([[0.5, 2], [3.5, 5]], 6), R = rng(9);
    for (let i = 0; i < 0.25 * sr; i++) y[2 * sr + i] += 0.012 * Math.sin(2 * Math.PI * 400 * i / sr) * Math.exp(-i / (0.055 * sr));
    for (let i = 0; i < 0.3 * sr; i++) y[Math.round(2.45 * sr) + i] += (R() - 0.5) * 0.004 * Math.sin(Math.PI * i / (0.3 * sr));
    const z = closeGaps([y], sr).channels[0];
    expect(Math.abs(db(z, 2, 2.15) - db(y, 2, 2.15))).toBeLessThan(0.3); expect(db(z, 2.5, 2.7)).toBeLessThan(-100);
  });
  it('la dernière syllabe soufflée (« ti-tre ») reste dans le mot', () => {
    const y = take([[0.5, 2], [3.5, 5]], 6), R = rng(11);
    for (let i = 0; i < 0.08 * sr; i++) y[Math.round(2.07 * sr) + i] += (R() - 0.5) * 0.012 * Math.sin(Math.PI * i / (0.08 * sr));
    const z = closeGaps([y], sr).channels[0]; expect(Math.abs(db(z, 2.08, 2.14) - db(y, 2.08, 2.14))).toBeLessThan(0.3);
  });
  it('le « t » final, détaché du mot, n’est pas pris pour un clic', () => {
    const y = take([[0.5, 2], [3.5, 5]], 6), R = rng(3);
    for (let i = 0; i < 0.03 * sr; i++) y[Math.round(2.1 * sr) + i] += (R() - 0.5) * 0.12 * Math.exp(-i / (0.012 * sr));
    const z = closeGaps([y], sr).channels[0]; expect(Math.abs(db(z, 2.1, 2.13) - db(y, 2.1, 2.13))).toBeLessThan(0.3);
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

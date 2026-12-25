import { describe, it, expect } from 'vitest';
import { bestReturn, chroma, keyOf, lowNote, tuneRate } from '../src/engine/tune';
import { AIM, bandDb, clearVoice, heard, LOW, onPhone } from '../src/engine/mixCheck';
import { valueAt } from '../src/engine/audio';

const SR = 22050, hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** chords of one bar (2 s) each, notes as MIDI numbers */
const song = (bars: number[][], gain = (_: number) => 0.2) => { const x = new Float32Array(bars.length * 2 * SR); bars.forEach((c, b) => { for (let i = 0; i < 2 * SR; i++) { const t = i / SR; for (const m of c) x[b * 2 * SR + i] += gain(b) * (Math.sin(2 * Math.PI * hz(m) * t) + 0.3 * Math.sin(4 * Math.PI * hz(m) * t)) * Math.exp(-t * 0.6); } }); return x; };
const Am = [57, 60, 64], F = [53, 57, 60], C = [48, 52, 55], G = [55, 59, 62], E = [52, 56, 59], D = [50, 54, 57];

describe('notes de la musique', () => {
  it('trouve la tonalité', () => {
    expect(keyOf(chroma(song([Am, F, C, G, Am, F, C, G, Am]), SR, 0, 18))).toMatchObject({ tonic: expect.any(Number) });
    const a = keyOf(chroma(song([Am, D.map((m) => m - (m === 54 ? 1 : 0)), E, Am, Am, F, E, Am]), SR, 0, 16)); expect([a.tonic, a.minor]).toEqual([9, true]);
    const g = keyOf(chroma(song([G, C, D, G, G, D, C, G]), SR, 0, 16)); expect([g.tonic, g.minor]).toEqual([7, false]); expect(g.sure).toBeGreaterThan(0);
  });
  it('un coup de tambour est accordé d’au plus trois demi-tons et demi', () => {
    const boom = Float32Array.from({ length: SR }, (_, i) => Math.sin((2 * Math.PI * 58 * i) / SR) * Math.exp((-3 * i) / SR)), n = lowNote(boom, SR)!;
    expect(n).toBeGreaterThan(56); expect(n).toBeLessThan(60);
    for (let k = 0; k < 12; k++) {
      const r = tuneRate(n, k), pc = (((69 + 12 * Math.log2((n * r) / 440) - k) % 12) + 12) % 12;
      expect(Math.abs(12 * Math.log2(r))).toBeLessThanOrEqual(3.51);
      expect(Math.min(Math.abs(pc), Math.abs(pc - 7), Math.abs(pc - 12))).toBeLessThan(0.05);
    }
    expect(tuneRate(n, undefined)).toBe(1); expect(tuneRate(null, 3)).toBe(1);
    let s = 5; expect(lowNote(Float32Array.from({ length: SR }, () => (s = (s * 16807) % 2147483647) / 1073741823 - 1), SR)).toBeNull();
  });
  it('la boucle revient sur les mêmes notes, au même volume', () => {
    // it leaves on « F » (bar 7): the same chord is on bars 1 and 4, but bar 4 is far quieter
    const x = song([Am, F, C, G, F, C, Am, F], (b) => (b === 4 ? 0.02 : 0.2)), bars = [0, 2, 4, 6, 8, 10, 12, 14];
    expect(bestReturn(x, SR, bars, 16, 6)!.at).toBe(2);
  });
});

describe('la voix d’abord', () => {
  const sr = 16000, tone = (f: number, g: number) => (_: number, s: number, e: number) => Float32Array.from({ length: Math.round((e - s) * sr) }, (_, i) => g * Math.sin(2 * Math.PI * f * (s + i / sr)));
  const phrases = [{ s: 1, e: 3 }, { s: 4, e: 6 }, { s: 6.3, e: 8 }];
  // the music rises between 4 and 6 s
  const curve = (p: { musicCurve?: [number, number][] }, t: number) => (t >= 4 && t < 6 ? 1 : 0.2) * (p.musicCurve ? valueAt(p.musicCurve, t) : 1);
  const read = (p: { musicCurve?: [number, number][] }) => (kind: 'voice' | 'music', s: number, e: number) => { const x = tone(kind === 'voice' ? 900 : 700, kind === 'voice' ? 0.4 : 0.16)(0, s, e); return kind === 'voice' ? x : x.map((v, i) => v * curve(p, s + i / sr)); };
  it('baisse la musique sous la seule phrase couverte, et la rend ensuite', () => {
    const h = heard(phrases, read({}), sr);
    expect(h.map((x) => x.gap < LOW)).toEqual([false, true, false]);
    const { project, helped } = clearVoice({ musicCurve: [[0, 1]] } as never, h);
    expect(helped).toHaveLength(1);
    const after = heard(phrases, read(project), sr);
    expect(after[1].gap).toBeGreaterThan(AIM - 1); expect(Math.abs(after[0].gap - h[0].gap)).toBeLessThan(0.1);
    expect(valueAt(project.musicCurve!, 6.6)).toBeCloseTo(1, 2); expect(valueAt(project.musicCurve!, 2)).toBeCloseTo(1, 2);
    // a second pass finds nothing left to do
    expect(clearVoice(project, after).helped).toHaveLength(0);
  });
  it('ne compte que la bande des mots : une basse ne couvre rien', () => { expect(bandDb(tone(60, 0.3)(0, 0, 1), sr)).toBeLessThan(bandDb(tone(1000, 0.3)(0, 0, 1), sr) - 15); });
  it('ce qu’un téléphone enlève : les graves seuls, et une musique en opposition', () => {
    const lo = tone(80, 0.4)(0, 0, 3), mid = tone(1000, 0.3)(0, 0, 3);
    expect(onPhone([lo, lo], sr).low).toBeGreaterThan(10); expect(onPhone([mid, mid], sr).low).toBeLessThan(1.6);
    expect(onPhone([mid, mid.map((v) => -v)], sr).mono).toBeGreaterThan(20); expect(Math.abs(onPhone([mid, mid], sr).mono)).toBeLessThan(0.1);
  });
});

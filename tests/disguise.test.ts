import { describe, expect, it } from 'vitest';
import { disguise, DISGUISES, finish, pitchTrack, type Disguise } from '../src/engine/disguise';

const SR = 48000;
/** a synthetic vowel: pulses at `f0` through three resonances, said from 0.3 to 1.3 s, then a hiss */
function vowel(f0: number): Float32Array {
  const x = new Float32Array(SR * 2);
  for (let t = 0.3; t < 1.3; t += 1 / f0) for (const [f, a] of [[600, 1], [1100, 0.6], [2500, 0.3]]) {
    const at = Math.round(t * SR); for (let k = 0; k < SR * 0.02 && at + k < x.length; k++) x[at + k] += 0.12 * a * Math.exp(-k / SR * 260) * Math.sin((2 * Math.PI * f * k) / SR);
  }
  let r = 1; for (let i = Math.round(1.5 * SR); i < 1.7 * SR; i++) { r = (r * 16807) % 2147483647; x[i] = 0.05 * (r / 1073741823.5 - 1); }
  return x;
}
const median = (f: Float32Array) => { const v = [...f].filter(Boolean).sort((a, b) => a - b); return v[v.length >> 1] ?? 0; };
const power = (x: Float32Array, a: number, b: number) => { let e = 0; for (let i = Math.round(a * SR); i < b * SR; i++) e += x[i] ** 2; return Math.sqrt(e / ((b - a) * SR)); };
/** strength of one frequency */
const tone = (x: Float32Array, f: number) => { let c = 0, s = 0; for (let i = Math.round(0.4 * SR); i < 1.2 * SR; i++) { c += x[i] * Math.cos((2 * Math.PI * f * i) / SR); s += x[i] * Math.sin((2 * Math.PI * f * i) / SR); } return Math.hypot(c, s); };
const centre = (x: Float32Array, f0: number, lo: number, hi: number) => { let e = 0, m = 0; for (let h = Math.ceil(lo / f0); h * f0 < hi; h++) { const v = tone(x, h * f0) ** 2; e += v; m += v * h * f0; } return m / e; };

describe('voix masquée', () => {
  const x = vowel(125);
  it('la hauteur est mesurée juste', () => { expect(median(pitchTrack(x, SR))).toBeCloseTo(125, 0); expect(median(pitchTrack(vowel(210), SR)) / 210).toBeCloseTo(1, 1); });
  for (const k of Object.keys(DISGUISES) as Disguise[]) it(`${k} : même durée, mots à leur place, hauteur demandée, silences intacts`, () => {
    const [y] = disguise([x], SR, k), want = 125 * 2 ** (DISGUISES[k].pitch / 12);
    expect(y.length).toBe(x.length); expect(y.every(Number.isFinite)).toBe(true);
    expect(median(pitchTrack(y, SR)) / want).toBeGreaterThan(0.97); expect(median(pitchTrack(y, SR)) / want).toBeLessThan(1.03);
    expect(power(y, 0, 0.25)).toBeLessThan(0.0005); expect(power(y, 1.36, 1.47)).toBeLessThan(0.002);
    expect(power(y, 0.4, 1.2) / power(x, 0.4, 1.2)).toBeGreaterThan(0.7); expect(power(y, 1.52, 1.68)).toBeGreaterThan(power(x, 1.52, 1.68) * 0.5);
  });
  it('le timbre bouge dans le sens demandé, et le résultat est toujours le même', () => {
    const f = (k: Disguise) => centre(disguise([x], SR, k)[0], 125 * 2 ** (DISGUISES[k].pitch / 12), 350, 850), was = centre(x, 125, 350, 850);
    expect(f('grave')).toBeLessThan(was - 30); expect(f('masquee')).toBeGreaterThan(was + 20);
    expect(disguise([x], SR, 'grave')[0]).toEqual(disguise([x], SR, 'grave')[0]);
  });
  it('la finition donne du poids aux graves et de la présence, sans saturer ni dépendre du volume de la prise', () => {
    const y = disguise([x], SR, 'grave')[0], z = finish([y], SR, 'grave')[0], f = 125 * 2 ** (DISGUISES.grave.pitch / 12), h = Math.round(300 / f) * f, p = Math.round(2500 / f) * f;
    expect(tone(z, f) / tone(z, h)).toBeGreaterThan((tone(y, f) / tone(y, h)) * 1.3); expect(tone(z, p) / tone(z, h)).toBeGreaterThan((tone(y, p) / tone(y, h)) * 2);
    expect(z.length).toBe(y.length); expect(z.every((v) => Number.isFinite(v) && Math.abs(v) < 1)).toBe(true);
    const soft = finish([y.map((v) => v / 4)], SR, 'grave')[0]; expect(power(soft, 0.4, 1.2) * 4 / power(z, 0.4, 1.2)).toBeCloseTo(1, 1);
    expect(finish([new Float32Array(SR)], SR, 'grave')[0].every((v) => v === 0)).toBe(true);
  });
  it('un silence, une prise trop courte et la stéréo passent sans dégât', () => {
    expect(disguise([new Float32Array(SR)], SR, 'grave')[0].every((v) => v === 0)).toBe(true);
    expect(disguise([new Float32Array(10)], SR, 'grave')[0]).toHaveLength(10);
    const [l, r] = disguise([x, x.map((v) => v / 2)], SR, 'grave'); expect(l).toHaveLength(r.length);
  });
});

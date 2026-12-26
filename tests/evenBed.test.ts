import { describe, expect, it } from 'vitest';
import { evenBed, levels } from '../src/engine/evenBed';
import { wavOf } from '../src/engine/wav';

const SR = 8000;
/** a tone whose level changes: [seconds, dB] */
const piece = (parts: [number, number][]) => { const out: number[] = []; for (const [s, db] of parts) for (let i = 0; i < s * SR; i++) out.push(Math.sin(i * 0.3) * Math.pow(10, db / 20)); return new Float32Array(out); };
const mean = (l: number[], a: number, b: number) => l.slice(a * 4, b * 4).reduce((x, y) => x + y, 0) / ((b - a) * 4);

describe('a created piece can be heard under a voice', () => {
  const x = piece([[8, -56], [12, -20], [10, -48], [20, -10], [8, -70]]), r = evenBed([x, x], SR), l = levels(r.channels, SR);
  it('starts and ends with music: the silent ends are cut', () => {
    expect(r.cut[0]).toBeGreaterThan(6.5); expect(r.cut[1]).toBeGreaterThan(6.5);
    expect(l[2]).toBeGreaterThan(-30);
  });
  it('brings the quiet part up, leaves the strong one alone, and still rises', () => {
    const quiet = mean(l, 15, 19), strong = mean(l, 26, 36);
    expect(strong).toBeGreaterThan(-13.6); expect(strong).toBeLessThan(-12.4);
    expect(quiet).toBeGreaterThan(-35); expect(quiet).toBeLessThan(strong - 8);
    expect(r.holes).toBeLessThan(2.5); // only the moment before the strong part comes back
  });
  it('says when nothing was played for a while, and never clips', () => {
    const h = evenBed([piece([[10, -12], [10, -90], [10, -12]])], SR);
    expect(h.holes).toBeGreaterThan(6);
    for (const c of r.channels) expect(c.every((v) => Math.abs(v) <= 0.98)).toBe(true);
  });
  it('leaves an even piece as it is', () => {
    const y = piece([[20, -14]]), e = evenBed([y], SR);
    expect(e.raised).toBe(0); expect(e.cut).toEqual([0, 0]); expect(e.channels[0].length).toBe(y.length); expect(e.channels[0][5000]).toBeCloseTo(y[5000], 6);
  });
  it('writes a stereo file that reads back', async () => {
    const b = wavOf([new Float32Array([0, 0.5]), new Float32Array([-0.5, 1])], 48000), v = new DataView(await b.arrayBuffer());
    expect([v.getUint16(22, true), v.getUint32(24, true), v.getUint32(40, true), v.byteLength]).toEqual([2, 48000, 8, 52]);
    expect([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, -16383, 16383, 32767]);
  });
});

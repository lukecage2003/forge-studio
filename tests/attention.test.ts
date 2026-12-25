import { describe, it, expect } from 'vitest';
import { bestFrame, lookOf } from '../src/engine/attention';

/** a small picture: a background, then a square of another colour with ink on it */
const paint = (w: number, h: number, bg: (x: number, y: number) => number[], at?: { x: number; y: number; s: number; c: number[] }) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inS = at && x >= at.x && x < at.x + at.s && y >= at.y && y < at.y + at.s;
    const c = inS ? ((x + y) % 4 === 0 ? [20, 10, 10] : at.c) : bg(x, y), i = (y * w + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
};
const centre = (f: ReturnType<typeof bestFrame>) => f!.x + f!.w / 2;

describe('où va le regard dans une case sans visage', () => {
  it('cadre ce qui se détache du fond', () => {
    for (const x of [14, 62]) {
      const f = bestFrame(lookOf(paint(96, 32, () => [40, 60, 90], { x, y: 8, s: 16, c: [220, 90, 60] }), 96, 32), 9 / 16)!;
      expect(centre(f) * 96).toBeGreaterThan(x); expect(centre(f) * 96).toBeLessThan(x + 16);
    }
  });
  it('ne se laisse pas attirer par un feuillage fin contre le bord', () => {
    const leaves = (x: number, y: number) => (x > 70 ? ((x * 7 + y * 13) % 3 ? [40, 70, 40] : [25, 50, 28]) : [60, 90, 60]);
    const f = bestFrame(lookOf(paint(96, 32, leaves, { x: 34, y: 8, s: 14, c: [210, 180, 60] }), 96, 32), 9 / 16)!;
    expect(centre(f) * 96).toBeGreaterThan(30); expect(centre(f) * 96).toBeLessThan(54);
  });
  it('rien ne dépasse : rien n’est choisi', () => expect(bestFrame(lookOf(paint(96, 32, () => [80, 120, 200]), 96, 32), 9 / 16)).toBeNull());
  it('évite de couper une bulle en deux', () => {
    const l = lookOf(paint(96, 32, () => [40, 60, 90], { x: 40, y: 8, s: 16, c: [220, 90, 60] }), 96, 32);
    const word = { x: 0.56, y: 0.1, w: 0.12, h: 0.6 }, cut = (f: { x: number; w: number }) => { const a = Math.max(0, Math.min(f.x + f.w, word.x + word.w) - Math.max(f.x, word.x)) / word.w; return a * (1 - a); };
    expect(cut(bestFrame(l, 9 / 16, [word])!)).toBeLessThanOrEqual(cut(bestFrame(l, 9 / 16)!));
  });
});

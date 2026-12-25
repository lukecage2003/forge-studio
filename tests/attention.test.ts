import { describe, it, expect } from 'vitest';
import { bestFrame, lookOf } from '../src/engine/attention';
import { holdTable } from '../src/engine/attention';
import { busyIn, placeCaptions, type CapItem } from '../src/engine/capPlace';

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

describe('les sous-titres et ce qui retient l’œil', () => {
  it('la table lit le poids d’un rectangle, 0 dans le vide et fort sur le sujet', () => {
    const w = 40, h = 60, v = new Float32Array(w * h);
    for (let y = 35; y < 50; y++) for (let x = 10; x < 30; x++) v[y * w + x] = 1;
    const d = holdTable({ w, h, v }, 400), at = (x: number, y: number, a: number, b: number) => busyIn(d, { x, y, w: a, h: b });
    expect(at(120, 380, 160, 80)).toBeGreaterThan(0.95); expect(at(50, 50, 200, 100)).toBe(0); expect(at(-500, -500, 100, 100)).toBe(0);
  });
  it('les mots quittent le sujet, jamais pour une bulle, et restent quand rien ne les gêne', () => {
    const item = (over: Partial<CapItem>): CapItem => ({ run: 'a', w: 500, h: 160, seen: [[]], y0: 0.72, ...over }), on = (y0: number, y1: number) => (b: { y: number; h: number }) => Math.max(0, Math.min(b.y + b.h, y1) - Math.max(b.y, y0)) / b.h;
    const subject = on(1200, 1700), at = (o: Partial<CapItem>) => placeCaptions([item(o)], 1080, 1920)[0];
    expect(at({}).y).toBeCloseTo(0.72, 2);
    const s = at({ holds: subject }); expect(s.subject).toBeLessThan(0.2); expect(Math.abs(s.y - 0.72)).toBeGreaterThan(0.1);
    // the whole room above is a balloon: better on the drawing than on the words of the page
    expect(at({ holds: subject, seen: [[{ kind: 'text', x: 0, y: 0, w: 1080, h: 1150 }]] }).text).toBeLessThan(0.05);
    // a place chosen by hand holds
    expect(at({ holds: subject, still: true }).y).toBeCloseTo(0.72, 2);
  });
});

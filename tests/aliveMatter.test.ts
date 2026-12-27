import { describe, expect, it } from 'vitest';
import { aliveAt, blinkAt, punchAt, PUNCH_TIME, talkAt, type AliveParts } from '../src/engine/alive';
import { axisOf, capeLike, capePoints, cutClean, fromHeart, headOf, othersOf, spotsOf, lipLine, matterOf, mouthOf, opened, settle, shares, wayOf } from '../src/engine/aliveMatter';
import type { Rect } from '../src/types';

const N = 64;
/** n × n pixels, each cell painted by `f` */
const paint = (f: (x: number, y: number) => [number, number, number], w = N, h = N) => { const o = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o.set([...f(x, y), 255], (y * w + x) * 4); return o; };
const none = new Float32Array(N * N), inside = (x: number, y: number, r: Rect) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const calm = { 'fire and flames': -0.05, 'an explosion': -0.05, smoke: -0.05, 'the sea or a river': -0.05, lightning: -0.05, 'a glowing beam of energy': -0.05, 'clouds in the sky': -0.05, 'a calm face': -0.05, 'people talking': -0.05, 'a forest': 0, 'a building': -0.05, 'a fist': -0.05, 'a weapon': -0.05, 'a spaceship': -0.05, 'an airplane': -0.05, 'the sun shining': -0.05, 'a portrait with bright light behind': -0.05 };

describe('ce qui bouge dans le dessin', () => {
  it('le feu, l’eau et la fumée : il faut que l’image et ses couleurs soient d’accord', () => {
    const seen = { hot: 0.2, pale: 0.2, blue: 0.3, bright: 0.05, light: 0.02 };
    expect(settle({ ...calm }, seen)).toMatchObject({ flow: null, spark: false });
    expect(settle({ ...calm, 'fire and flames': 0 }, seen).flow).toBe('feu'); expect(settle({ ...calm, 'fire and flames': 0 }, { ...seen, hot: 0.01 }).flow).toBeNull();
    expect(settle({ ...calm, 'the sea or a river': 0 }, seen).flow).toBe('eau'); expect(settle({ ...calm, smoke: 0 }, seen).flow).toBe('fumee'); expect(settle({ ...calm, smoke: 0 }, { ...seen, pale: 0 }).flow).toBeNull();
  });
  it('l’éclair : jamais un visage calme, ni un soleil, ni une page toute blanche', () => {
    const seen = { hot: 0, pale: 0, blue: 0, bright: 0.05, light: 0.02 }, bolt = { ...calm, lightning: 0 };
    expect(settle(bolt, seen).spark).toBe(true); expect(settle({ ...bolt, 'a calm face': 0.004 }, seen).spark).toBe(false); expect(settle({ ...bolt, 'the sun shining': 0.004 }, seen).spark).toBe(false);
    expect(settle(bolt, { ...seen, light: 0.3 }).sure).toBeGreaterThan(settle(bolt, seen).sure * 2); expect(settle(bolt, { ...seen, bright: 0.001 }).spark).toBe(false);
  });
  it('les flammes sont trouvées, pas la nuit autour, ni ce qui est caché par un personnage', () => {
    const px = paint((x, y) => (inside(x, y, { x: 10, y: 30, w: 24, h: 30 }) ? [250, 170, 30] : [16, 18, 40])), l = matterOf(px, N, none), at = (x: number, y: number) => l.hot[y * N + x];
    expect(at(22, 45)).toBeGreaterThan(0.9); expect(at(50, 45)).toBe(0); expect(shares(l).hot).toBeGreaterThan(0.1); expect(shares(l).blue).toBeLessThan(0.02);
    const off = new Float32Array(N * N).fill(1); expect(shares(matterOf(px, N, off)).hot).toBe(0);
  });
  it('un trait de lumière au cœur blanc crépite ; un nuage et une bulle enfermée dans l’encre, non', () => {
    const beam = paint((x, y) => (Math.abs(y - 32) < 1 ? [255, 255, 255] : Math.abs(y - 32) < 5 ? [70, 150, 240] : [30, 40, 90])), l = matterOf(beam, N, none); expect(l.bright[32 * N + 20]).toBeGreaterThan(0.5);
    const lum = new Float32Array(N * N).fill(0.5), m = new Float32Array(N * N); for (let y = 20; y < 30; y++) for (let x = 20; x < 30; x++) { m[y * N + x] = 1; lum[y * N + x] = 0.88; }
    expect(fromHeart(m, lum, N).some((v) => v > 0)).toBe(false);
    for (let i = 0; i < m.length; i++) if (m[i]) lum[i] = 0.99; expect(fromHeart(m, lum, N)[25 * N + 25]).toBe(1);
    for (let i = 0; i < m.length; i++) if (!m[i]) lum[i] = 0.02; expect(fromHeart(m, lum, N).some((v) => v > 0)).toBe(false);
  });
  it('le vaisseau part dans sa longueur, vers le côté libre', () => {
    const m = new Float32Array(N * N); for (let y = 30; y < 34; y++) for (let x = 4; x < 24; x++) m[y * N + x] = 1;
    const a = axisOf(m, N); expect(Math.abs(a.dx)).toBeGreaterThan(0.99); expect(a.long).toBeGreaterThan(3); expect(a.x).toBeCloseTo(14 / N, 1); expect(wayOf(a) * a.dx).toBeGreaterThan(0); expect(wayOf({ ...a, x: 0.8 }) * a.dx).toBeLessThan(0);
  });
});

describe('le visage', () => {
  const face: Rect = { x: 0.3, y: 0.2, w: 0.4, h: 0.5 };
  it('la bouche : dans le bas du visage, pas plus large que lui', () => {
    const good = { x: 0.42, y: 0.55, w: 0.16, h: 0.06, s: 0.6 };
    expect(mouthOf([{ x: 0.42, y: 0.25, w: 0.16, h: 0.06, s: 0.9 }, { x: 0.1, y: 0.5, w: 0.8, h: 0.1, s: 0.95 }, good], face)).toMatchObject({ x: 0.42, y: 0.55 });
    expect(mouthOf([{ ...good, s: 0.2 }], face)).toBeNull();
  });
  it('la ligne des lèvres est le trait le plus sombre', () => {
    const px = paint((_x, y) => (y === 37 ? [30, 10, 10] : [200, 140, 120])); expect(lipLine(px, N, N, { x: 0.4, y: 0.5, w: 0.2, h: 0.15 })).toBeCloseTo(37.5 / N, 5);
  });
  it('un œil ouvert cligne ; une fente dans le noir ou un gros sourcil au-dessus, non', () => {
    const W = 200, eye: Rect = { x: 0.3, y: 0.4, w: 0.3, h: 0.2 }, draw = (brow: boolean, lit: boolean) => paint((x, y) => { const u = x / W, v = y / W; if (brow && inside(u, v, { x: 0.28, y: 0.3, w: 0.34, h: 0.1 })) return [10, 10, 10]; if (Math.hypot(u - 0.45, v - 0.5) < 0.05) return [20, 20, 20]; if (lit && inside(u, v, eye)) return [235, 235, 235]; return lit ? [200, 150, 130] : [22, 22, 22]; }, W, W);
    expect(opened(draw(false, true), W, W, eye)).toBe(true); expect(opened(draw(true, true), W, W, eye)).toBe(false); expect(opened(draw(false, false), W, W, eye)).toBe(false);
  });
  it('la cape : à côté des épaules, derrière la poitrine ; un bras devant n’en est pas une', () => {
    const f: Rect = { x: 0.42, y: 0.15, w: 0.16, h: 0.24 }, body = new Float32Array(N * N), near = new Float32Array(N * N).fill(0.7), left = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (y > 25) body[i] = 1; if (x < 18 && y > 26) { left[i] = 1; near[i] = 0.4; } }
    const pts = capePoints(f, body, N); expect(pts.length).toBeGreaterThan(3); expect(pts.some((p) => p.x < 0.35)).toBe(true); expect(pts.some((p) => p.x > 0.65)).toBe(true); for (const p of pts) expect(p.y).toBeGreaterThan(f.y + f.h * 0.85);
    expect(capeLike(left, N, f, near, N)).toBe(true); expect(capeLike(left, N, f, new Float32Array(N * N).fill(0.7), N)).toBe(false); expect(capeLike(body, N, f, near, N)).toBe(false);
  });
});

describe('les gestes', () => {
  it('les yeux clignent de temps en temps, vite, et jamais deux personnages ensemble', () => {
    const shut = (seed: number) => Array.from({ length: 600 }, (_, i) => blinkAt(i / 60, seed)), a = shut(0.2), b = shut(0.7), part = a.filter((v) => v > 0.5).length / a.length;
    expect(Math.max(...a)).toBeGreaterThan(0.95); expect(part).toBeGreaterThan(0.005); expect(part).toBeLessThan(0.12); expect(a).not.toEqual(b); expect(shut(0.2)).toEqual(a); for (const v of a) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('la bouche ne s’ouvre que sur les mots', () => {
    const w = [{ s: 1, e: 1.4 }, { s: 1.45, e: 1.8 }]; expect(talkAt(w, 0.5)).toBe(0); expect(talkAt(w, 2.6)).toBe(0); expect(Math.max(...Array.from({ length: 40 }, (_, i) => talkAt(w, 1 + i * 0.02)))).toBeGreaterThan(0.5);
  });
  it('le coup : un élan, l’impact, puis il revient', () => {
    expect(punchAt(-1)).toBe(0); expect(punchAt(-PUNCH_TIME.back / 2)).toBeLessThan(0); expect(punchAt(PUNCH_TIME.out + 0.02)).toBeGreaterThan(0.9); expect(punchAt(3)).toBeCloseTo(0, 5);
  });
  it('rien ne bouge de ce qui n’a pas été trouvé', () => {
    const A = { more: null, floats: false, eyes: [], w: 100, h: 100, face: { x: 0.5, y: 0.4, r: 0.2 } } as unknown as AliveParts, L = aliveAt(A, 1.3, 4, { punch: 1.2, talk: 1 }); expect([L.blink, L.talk, L.punch]).toEqual([0, 0, 0]);
  });
  it('chaque lumière forte est une tache à part, la plus grande d’abord', () => {
    const m = new Float32Array(N * N); for (let y = 4; y < 20; y++) for (let x = 4; x < 20; x++) m[y * N + x] = 1; for (let y = 50; y < 54; y++) for (let x = 40; x < 44; x++) m[y * N + x] = 1;
    const s = spotsOf(m, N); expect(s.map((q) => q.cells.length)).toEqual([256, 16]); expect(s[0].x).toBeCloseTo(4 / N, 5); expect(s[1].w).toBeCloseTo(4 / N, 5);
  });
  it('un héros aux bras écartés a les visages des autres dans son cadre : ils restent à eux', () => {
    const hero = { x: 0.45, y: 0.1, w: 0.12, h: 0.25 }, left = { x: 0.02, y: 0.18, w: 0.1, h: 0.17 }, right = { x: 0.86, y: 0.15, w: 0.1, h: 0.15 }, wide = { x: 0.02, y: 0.06, w: 0.94, h: 0.94 };
    expect(headOf(hero, wide)).toBe(true); expect(headOf(left, wide)).toBe(false);
    const o = othersOf(hero, [hero, left, right], [wide]); expect(o.length).toBe(2); expect(o.map((q) => q.face)).toEqual([left, right]); for (const q of o) { expect(q.x).toBeGreaterThanOrEqual(0); expect(q.x + q.w).toBeLessThanOrEqual(1.0001); }
    // a body whose head was seen is one character, not two
    expect(othersOf(hero, [hero, left], [wide, { x: 0, y: 0.15, w: 0.16, h: 0.7 }]).length).toBe(1);
  });
  it('ce qui vole n’emporte pas de ciel sur ses bords', () => {
    const W = 256, H = 256, px = paint((x, y) => (x > 118 && x < 138 && y > 100 && y < 156 ? [40, 30, 50] : [235, 230, 245]), W, H), m = new Float32Array(N * N);
    for (let y = 24; y < 40; y++) for (let x = 28; x < 36; x++) m[y * N + x] = 1; // the outline is wider than the drawing
    const c = cutClean(px, W, H, m, N), a = (x: number, y: number) => c[(y * W + x) * 4 + 3];
    expect(a(128, 128)).toBeGreaterThan(240); expect(a(114, 128)).toBeLessThan(12); expect(a(128, 97)).toBeLessThan(12); expect(a(10, 10)).toBe(0);
  });
  it('un trait dessiné dans un nuage ne se dédouble pas', () => {
    const sky = matterOf(paint((_x, y) => (y === 32 ? [130, 130, 140] : [210, 210, 220])), N, none).pale; expect(sky[32 * N + 30]).toBeLessThan(0.2); expect(sky[8 * N + 30]).toBeGreaterThan(0.9);
  });
});

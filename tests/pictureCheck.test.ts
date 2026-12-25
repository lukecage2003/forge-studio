import { describe, it, expect } from 'vitest';
import { differ, flashes, frozenRuns, restless, sharpness, ssim } from '../src/engine/pictureCheck';
import { Eta, leftText } from '../src/engine/eta';
import { lightEvents } from '../src/engine/export';
import { rng } from '../src/engine/rng';

const W = 32, H = 56;
const flat = (v: number, share = 1, back = 20) => { const p = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const c = i < W * H * share ? v : back; p.set([c, c, c, 255], i * 4); } return p; };
const run = (at: (t: number) => Uint8ClampedArray, sec = 2) => Array.from({ length: sec * 30 }, (_, i) => ({ t: i / 30, px: at(i / 30) }));

describe('image du fichier fini', () => {
  it('un stroboscope est signalé, une coupe ou un seul flash non', () => {
    expect(flashes(run((t) => flat(Math.floor(t * 10) % 2 ? 240 : 10))).at.length).toBeGreaterThan(0);
    expect(flashes(run((t) => flat(t < 1 ? 200 : 30))).at).toEqual([]);
    expect(flashes(run((t) => flat(Math.abs(t - 1) < 0.05 ? 250 : 40)))).toMatchObject({ at: [], most: 1 });
  });
  it('un petit coin qui clignote ne compte pas (moins d’un quart de l’écran)', () => {
    expect(flashes(run((t) => flat(Math.floor(t * 10) % 2 ? 240 : 10, 0.15))).at).toEqual([]);
    expect(flashes(run((t) => flat(Math.floor(t * 10) % 2 ? 240 : 10, 0.4))).at.length).toBeGreaterThan(0);
  });
  it('un dessin qui file sous la caméra n’est pas un stroboscope', () => {
    // panels of any light and size, sliding by two pixels an image, then a single white flash
    const r = rng(7), page: number[] = [];
    while (page.length < 400) { const v = Math.floor(r() * 256), n = 2 + Math.floor(r() * 9); for (let i = 0; i < n; i++) page.push(v); }
    const slide = (t: number) => { const p = new Uint8ClampedArray(W * H * 4), off = Math.round(t * 60); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = Math.abs(t - 1.2) < 0.05 ? 250 : page[off + y + (x > 15 ? 90 : 0)]; p.set([c, c, c, 255], (y * W + x) * 4); } return p; };
    expect(flashes(run(slide, 3)).at).toEqual([]);
  });
  it('les vrais clignotements restent vus : au milieu, en opposition, en rouge, à cinq par seconde ; pas à deux', () => {
    const on = (t: number, hz: number) => Math.floor(t * hz * 2) % 2 === 1;
    const draw = (f: (x: number, y: number) => [number, number, number]) => { const p = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p.set([...f(x, y), 255], (y * W + x) * 4); return p; };
    const grey = (v: number): [number, number, number] => [v, v, v];
    const middle = (hz: number) => run((t) => draw((x, y) => grey(x >= 6 && x < 27 && y >= 13 && y < 42 && on(t, hz) ? 230 : 15)));
    expect(flashes(middle(5)).at.length).toBeGreaterThan(0);
    expect(flashes(middle(2)).at).toEqual([]);
    expect(flashes(run((t) => draw((_, y) => grey(y < 28 === on(t, 5) ? 230 : 15)))).at.length).toBeGreaterThan(0);
    expect(flashes(run((t) => draw(() => (on(t, 5) ? [255, 0, 0] : [40, 0, 0])))).at.length).toBeGreaterThan(0);
  });
  it('un fondu lent n’est pas un flash', () => { expect(flashes(run((t) => flat(20 + 200 * Math.abs(Math.sin(t * 1.5))))).most).toBeLessThan(2); });
  it('seuls les moments agités sont regardés image par image', () => {
    const on = restless([0, 3, 6, 6.3, 6.6, 12], 20);
    expect([on(3), on(6.2), on(12)]).toEqual([false, true, false]);
  });
  it('ressemblance : 1 pour la même image, encore haute avec un léger grain, basse pour une autre', () => {
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const a = new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : 128 + 90 * Math.sin(((i >> 2) % W) / 3) * Math.cos((i >> 2) / W / 4)));
    const grain = a.map((v, i) => (i % 4 === 3 ? 255 : v + (r() - 0.5) * 6)), other = a.map((v, i) => (i % 4 === 3 ? 255 : 255 - v));
    expect(ssim(a, a, W, H)).toBeCloseTo(1, 5); expect(ssim(a, grain, W, H)).toBeGreaterThan(0.9); expect(ssim(a, other, W, H)).toBeLessThan(0.3);
  });
  it('image immobile : quatre secondes sans rien qui bouge', () => {
    const steps = Array.from({ length: 50 }, (_, i) => ({ t: (i + 1) * 0.2, diff: i >= 10 && i < 35 ? 0.01 : 2 }));
    expect(frozenRuns(steps, 0.2)).toHaveLength(1); expect(frozenRuns(steps, 0.2)[0].s).toBeCloseTo(2, 1); expect(frozenRuns(steps, 0.2, 6)).toEqual([]);
    expect(differ(flat(10), flat(12))).toBeCloseTo(2, 3);
  });
  it('la plus nette : le trait net bat le trait flou, le noir ne vaut rien', () => {
    const line = (soft: number) => { const p = flat(230); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 230 - 200 * Math.max(0, 1 - Math.abs(x - 16) / soft); p.set([v, v, v, 255], (y * W + x) * 4); } return p; };
    expect(sharpness(line(1), W, H)).toBeGreaterThan(sharpness(line(6), W, H)); expect(sharpness(flat(4), W, H)).toBe(0);
  });
  it('les sauts de lumière viennent des coupes et des effets', () => {
    const shot = (id: string, transition: string) => ({ id, duration: 2, transition, caption: { text: '' } });
    expect(lightEvents({ shots: [shot('a', 'cut'), shot('b', 'flash')], fx: [{ kind: 'punch', start: 1, duration: 0.4 }], pages: [], audio: [], subtitles: [] } as never).length).toBe(6);
  });
});

describe('temps restant', () => {
  it('se cale sur la dernière demi-minute', () => {
    const e = new Eta(); expect(e.left(0, 0)).toBeNull();
    for (let i = 1; i <= 10; i++) e.left(i * 0.05, i * 1000);
    expect(e.left(0.5, 10_000)).toBeCloseTo(10, 0);
    for (let i = 1; i <= 60; i++) e.left(0.5 + i * 0.002, 10_000 + i * 1000);
    expect(e.left(0.62, 70_000)).toBeGreaterThan(150);
  });
  it('se dit simplement', () => { expect([leftText(null), leftText(3), leftText(22), leftText(170), leftText(4000)]).toEqual(['', 'presque fini', 'encore 30 s', 'encore 3 min', 'encore 1 h 07']); });
});

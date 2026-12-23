import { describe, expect, it } from 'vitest';
import { promptsFor, together } from '../src/engine/figure';
import { arrange, gridOfBars, liftAt, mapMusic } from '../src/engine/musicMap';
import { panelOf, phase, pinsOf, reliefAt, withRelief } from '../src/engine/relief';
import { explain, parseScene, playScene, whenSaid } from '../src/engine/sceneScript';
import { withoutStaging, withStaging } from '../src/engine/staging';
import { returns } from '../src/lib/musicStory';
import { layoutShots } from '../src/engine/timeline';
import type { Shot } from '../src/types';
import { edit } from './stagedEdit';

const staged = () => withStaging(edit(), 'cinema');

describe('relief', () => {
  it('puts the figure in relief on staged shots, and takes it off with the staging', () => {
    const p = staged(), up = p.shots.filter((s) => s.relief);
    expect(up.length).toBeGreaterThan(0);
    for (const s of up) { expect(s.path?.length).toBeTruthy(); expect(s.duration).toBeGreaterThanOrEqual(1.1); }
    expect(withoutStaging(p).shots.some((s) => s.relief)).toBe(false);
  });
  it('keeps what was set by hand, and does nothing when relief is off', () => {
    const p = staged(), i = p.shots.findIndex((s) => s.relief), flat = { ...p, shots: p.shots.map((s, k) => (k === i ? { ...s, relief: null } : s)) };
    expect(withRelief(flat).shots[i].relief).toBeNull();
    const bare = { ...p, shots: p.shots.map((s) => ({ ...s, relief: undefined })), look: { ...p.look, parallax: false } };
    expect(withRelief(bare).shots.some((s) => s.relief)).toBe(false);
  });
  it('the figure is exactly on the drawing where two shots follow on', () => {
    expect(phase(0, 1)).toBe(0); expect(phase(1, 2)).toBe(0); expect(phase(0, 3)).toBe(0); expect(phase(1, 3)).toBeCloseTo(0, 9);
    const mk = (id: string, a: number, b: number) => ({ id, pageId: 'p', duration: 2, path: [{ t: 0, cx: a, cy: 500, vw: 400 }, { t: 1, cx: b, cy: 500, vw: 400 }] }) as unknown as Shot;
    const A = mk('a', 300, 500), B = mk('b', 500, 700), pins = pinsOf([A, B]), r = { rect: { x: 0, y: 0, w: 900, h: 900 }, k: 1, blur: 1 };
    expect([pins.get('a'), pins.get('b')]).toEqual([2, 1]);
    for (const m of [reliefAt(A, r, 1, 2), reliefAt(B, r, 0, 1)]) { expect(Math.abs(m.dx)).toBe(0); expect(m.s).toBe(1); expect(m.blur).toBe(0); }
    // against the camera, and never by more than 2.6 % of the frame
    const mid = reliefAt(B, r, 1, 1); expect(mid.dx).toBeLessThan(0); expect(Math.abs(mid.dx)).toBeLessThanOrEqual(400 * 0.026 + 1e-9); expect(mid.s).toBeGreaterThan(1);
  });
  it('a panel the camera only crosses stays flat', () => {
    const p = staged(), pg = { ...p.pages[0], panels: [{ x: 0, y: 0, w: 200, h: 200 }] };
    expect(panelOf({ path: [{ t: 0, cx: 100, cy: 100, vw: 200 }, { t: 1, cx: 900, cy: 1500, vw: 600 }] } as Shot, pg, 9 / 16)).toBeNull();
  });
});

describe('figure of a panel', () => {
  const r = { x: 100, y: 100, w: 1000, h: 800 };
  it('takes the faces of the front row, in the panel only', () => {
    const f = (x: number, y: number, h: number) => ({ x, y, w: h * 0.8, h, s: 0.9, n: 1 });
    const q = promptsFor([f(300, 200, 200), f(700, 250, 180), f(900, 300, 60), f(2000, 300, 300)], r);
    expect(q).toHaveLength(2);
    for (const g of q) { expect(g.box!.x).toBeGreaterThanOrEqual(0); expect(g.box!.y + g.box!.h).toBeLessThanOrEqual(1 + 1e-9); expect(g.points.every((o) => o.keep && o.y < 1)).toBe(true); }
    expect(promptsFor([f(500, 400, 20)], r)).toHaveLength(0);
  });
  it('refuses a mask that is a speck or the whole panel', () => {
    const m = (k: number) => Float32Array.from({ length: 100 }, (_, i) => (i < k ? 1 : 0));
    expect(together([m(1)])).toBeNull(); expect(together([m(95)])).toBeNull(); expect(together([m(30), m(2)])).not.toBeNull();
  });
});

/** 40 bars of 2 s: quiet, then full from bar 16, quiet from 28 to 32, full again */
const sr = 4000, loud = (b: number) => (b < 16 || (b >= 28 && b < 32) ? 0.05 : 0.5);
const track = Float32Array.from({ length: sr * 80 }, (_, i) => Math.sin((2 * Math.PI * 80 * i) / sr) * loud(Math.floor(i / sr / 2)));
const downs = Array.from({ length: 40 }, (_, i) => i * 2);

describe('music on the story', () => {
  const m = mapMusic(track, sr, downs)!;
  it('finds where the track takes off', () => {
    expect(m.bar).toBeCloseTo(2, 3);
    expect(liftAt(m, 16)).toBeGreaterThan(6); expect(liftAt(m, 32)).toBeGreaterThan(6); expect(Math.abs(liftAt(m, 8))).toBeLessThan(0.5);
  });
  it('starts calm, and takes off on each strong moment, on a first beat', () => {
    const s = arrange(m, 40, [14, 26])!;
    expect(s.map((q) => q.start)).toEqual([0, 14, 26]);
    expect(s[0].offset).toBeLessThan(18); expect([32, 64]).toContain(s[1].offset); expect([32, 64]).toContain(s[2].offset); expect(s[1].offset).not.toBe(s[2].offset);
    expect(s.reduce((n, q) => n + q.duration, 0)).toBeCloseTo(40, 6);
    for (const q of s) expect(q.offset + q.duration).toBeLessThanOrEqual(80.01);
  });
  it('leaves alone an even track, irregular bars, or a story with no strong moment', () => {
    const even = mapMusic(track.map(() => 0.3), sr, downs)!;
    expect(arrange(even, 40, [14, 26])).toBeNull();
    expect(mapMusic(track, sr, downs.map((t, i) => t + (i % 2 ? 0.7 : 0)))).toBeNull();
    expect(arrange(m, 40, [])).toBeNull();
  });
  it('a first beat heard twice counts once', () => {
    const twice = mapMusic(track, sr, downs.flatMap((t, i) => (i % 3 === 1 ? [t - 0.12, t] : i % 3 === 2 ? [t, t + 0.12] : [t])))!;
    expect(twice.bars.map((b) => b.t)).toEqual(downs);
  });
  it('keeps the steady part of a track that ends freely, whatever was missed or halved on the way', () => {
    const steady = Array.from({ length: 30 }, (_, i) => i * 2.76).flatMap((t, i) => (i === 11 ? [] : i % 7 === 3 ? [t, t + 1.38] : [t]));
    const g = gridOfBars([...steady, 83.6, 84.1, 86.9, 87.7, 89.9, 91, 93.4, 94.1])!;
    expect(g.bar).toBeCloseTo(2.76, 2); expect(g.bars[0]).toBe(0); expect(g.bars[11]).toBeCloseTo(11 * 2.76, 1); expect(g.bars.length).toBeGreaterThanOrEqual(29); expect(g.bars.length).toBeLessThanOrEqual(32);
  });
  it('« repart » brings the music back up, even after it was lowered', () => {
    const p = staged(), x = playScene({ ...p, musicCurve: [[0, 0.3]] }, parseScene('« une planète géante » : la musique repart')).project;
    expect(returns(x)).toHaveLength(1);
  });
  it('reads the silences the music comes back from', () => {
    expect(returns({ musicCurve: [[0, 1], [9.15, 1], [9.3, 0.06], [9.98, 0.06], [10.1, 1]] } as never)).toEqual([10]);
  });
});

describe('director language', () => {
  it('understands the example of an intention, in order', () => {
    const s = parseScene('Une planète apparaît pour la première fois. La caméra doit révéler progressivement son immensité. La musique monte, les illustrations prennent de la profondeur. Puis le silence accompagne la révélation de son visage.');
    expect(s.moments[0]).toMatchObject({ camera: 'rise', pace: 'slow' });
    expect(s.moments[1]).toMatchObject({ music: ['up'], relief: true });
    expect(s.moments[2]).toMatchObject({ music: ['silence'], camera: 'face' });
    expect(s.unread).toEqual(['Une planète apparaît pour la première fois.']);
  });
  it('tells a title from words of the voice, and obeys a negation', () => {
    const [m] = parseScene('« une planète géante » : titre « Sakaar », sans brume, avance vite, onde de choc').moments;
    expect(m).toMatchObject({ at: 'une planète géante', title: 'Sakaar', camera: 'push', pace: 'fast', fx: ['shock'] });
    expect(explain(m)).toContain('onde de choc');
  });
  it('finds the moment in the voice, or says it is not there', () => {
    const p = staged(), w = p.audio[0].words!, planet = w.find((x) => x.w === 'planète')!;
    expect(Math.abs(whenSaid(w, 'une planète géante')! - planet.s)).toBeLessThan(0.7);
    expect(whenSaid(w, 'licorne violette')).toBeNull();
    expect(playScene(p, parseScene('« licorne violette » : avance')).missed).toHaveLength(1);
  });
  it('changes only the shot it names; the same text always gives the same edit', () => {
    const p = staged(), sc = parseScene('« une planète géante » : silence, révèle lentement, en profondeur, impact'), a = playScene(p, sc), b = playScene(p, sc);
    expect(a).toEqual(b); expect(a.done).toHaveLength(1);
    const i = p.shots.indexOf(layoutShots(p).find((q) => a.done[0].t < q.end - 0.12)!.shot);
    a.project.shots.forEach((s, k) => { if (k !== i) expect(s).toBe(p.shots[k]); expect([s.pageId, s.duration]).toEqual([p.shots[k].pageId, p.shots[k].duration]); });
    expect(a.project.shots[i].sfx).toBe('impact');
    expect(returns(a.project).length).toBeGreaterThanOrEqual(1);
    // played again on its own result: nothing piles up
    const again = playScene(a.project, sc).project; expect(again.fx).toEqual(a.project.fx); expect(again.shots).toEqual(a.project.shots);
  });
  it('every camera stays inside its page', () => {
    const p = staged();
    for (const c of ['révèle', 'avance', 'recule', 'glisse', 'immense', 'visage', 'plan fixe']) for (const q of ['une planète géante', 'Imagine deux mondes', 'Leur refuge']) {
      for (const s of playScene(p, parseScene(`« ${q} » : ${c}`)).project.shots) for (const k of s.path ?? []) { const pg = p.pages.find((x) => x.id === s.pageId)!; expect(k.cx - k.vw / 2).toBeGreaterThanOrEqual(-1); expect(k.cx + k.vw / 2).toBeLessThanOrEqual(pg.width + 1); }
    }
  });
});

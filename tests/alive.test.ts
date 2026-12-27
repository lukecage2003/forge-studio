import { describe, expect, it } from 'vitest';
import { aliveAt, blur, DARK_TIME, EYES_TIME, fieldOf, hold, OUT_TIME, skull, widen } from '../src/engine/alive';
import { carried, eyesOf, hairOf, hairPoints, lightSide, longHair, solid, someone, sure } from '../src/engine/alivePrep';
import { sfxEvents } from '../src/engine/sfx';
import { calm, withAlive, withMoment } from '../src/engine/moments';
import { withMoments, withStagedFinish } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import type { Project, Rect } from '../src/types';
import { edit } from './stagedEdit';

const N = 32, at = (x: number, y: number) => y * N + x, box = (r: Rect) => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x >= r.x * N && x < (r.x + r.w) * N && y >= r.y * N && y < (r.y + r.h) * N) o[at(x, y)] = 1; return o; };
const face: Rect = { x: 0.4, y: 0.2, w: 0.25, h: 0.4 };

describe('case vivante : ce qui flotte', () => {
  it('rien à la racine, tout à la pointe, et la mèche suit son chemin', () => {
    // a lock that goes left, then down: its tip is far by the lock, not as the crow flies
    const lock = box({ x: 0.1, y: 0.1, w: 0.6, h: 0.12 }), down = box({ x: 0.1, y: 0.1, w: 0.12, h: 0.7 }), part = lock.map((v, i) => Math.max(v, down[i])), root = box({ x: 0.6, y: 0.1, w: 0.1, h: 0.12 });
    const f = fieldOf(part, root, N, 1 / N, 1 / N);
    expect(f.s[at(21, 5)]).toBeLessThan(f.s[at(5, 24)] * 0.25); expect(f.s[at(5, 24)]).toBeGreaterThan(f.s[at(5, 5)] + 0.3); expect(f.s[at(5, 5)]).toBeGreaterThan(f.s[at(14, 5)]);
    // it moves across itself: up and down where it lies flat, sideways where it hangs
    expect(Math.abs(f.ny[at(13, 5)])).toBeGreaterThan(Math.abs(f.nx[at(13, 5)])); expect(Math.abs(f.nx[at(5, 20)])).toBeGreaterThan(Math.abs(f.ny[at(5, 20)]));
    // one cell to the next, never a tear
    for (let i = 1; i < N * N; i++) if (i % N) expect(Math.abs(f.s[i] - f.s[i - 1])).toBeLessThan(0.12);
  });
  it('une cape tient là où elle touche le corps, ou par le haut si le corps est caché', () => {
    const cape = box({ x: 0.6, y: 0.3, w: 0.35, h: 0.5 }), body = box({ x: 0.2, y: 0.3, w: 0.4, h: 0.7 }), h = hold(cape, body, N), alone = hold(cape, new Float32Array(N * N), N);
    expect(h[at(19, 14)] + h[at(20, 14)]).toBeGreaterThan(0); expect(h[at(29, 14)]).toBe(0);
    expect(alone[at(24, 10)]).toBe(1); expect(alone[at(24, 22)]).toBe(0);
  });
  it('des cheveux longs flottent ; un crâne ras ou un sourcil, non', () => {
    const long = box({ x: 0.05, y: 0.05, w: 0.6, h: 0.4 }), short = skull(face, N).map((v, i) => (Math.floor(i / N) < N * 0.3 ? v : 0)), brow = box({ x: 0.44, y: 0.32, w: 0.08, h: 0.03 });
    expect(longHair(long, face, N)).toBe(true); expect(longHair(short, face, N)).toBe(false); expect(longHair(brow, face, N)).toBe(false);
  });
  it('un masque hésitant devient franc : trous bouchés, miettes retirées, mèches gardées', () => {
    const m = box({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }).map((v) => v * 0.7); m[at(12, 12)] = 0; m[at(13, 12)] = 0.1; m[at(28, 28)] = 1; for (let x = 0; x < 7; x++) m[at(x, 10)] = 0.8;
    const s = solid(m, N); expect([s[at(12, 12)], s[at(13, 12)], s[at(28, 28)], s[at(2, 10)], s[at(15, 15)], s[at(30, 2)]]).toEqual([1, 1, 0, 1, 1, 0]);
  });
  it('les points montrés pour les cheveux sont autour du visage, jamais dessus', () => {
    const l = hairPoints(face, { x: 0, y: 0, w: 0.95, h: 0.75 }, null, N), on = l.filter((p) => p.keep);
    expect(on.length).toBeGreaterThanOrEqual(3); expect(l.some((p) => !p.keep)).toBe(true);
    for (const p of on) expect(p.x < face.x || p.x > face.x + face.w || p.y < face.y + 0.01).toBe(true);
  });
  it('sous les cheveux, le corps continue ; à côté, c’est le décor', () => {
    const body = box({ x: 0.3, y: 0.5, w: 0.4, h: 0.5 }), hair = box({ x: 0.1, y: 0.3, w: 0.8, h: 0.35 }), rest = body.map((v, i) => Math.min(v, 1 - hair[i])), c = carried(rest, hair, N);
    expect(c[at(16, 19)]).toBeGreaterThan(0.5); expect(c[at(4, 14)]).toBeLessThan(0.3);
  });
});

describe('case vivante : ce que le détecteur montre', () => {
  it('les yeux de ce visage, deux au plus, de la taille d’un œil', () => {
    const e = eyesOf([{ x: 0.44, y: 0.33, w: 0.06, h: 0.04, s: 0.5 }, { x: 0.55, y: 0.33, w: 0.06, h: 0.04, s: 0.45 }, { x: 0.43, y: 0.32, w: 0.07, h: 0.05, s: 0.4 }, { x: 0.9, y: 0.3, w: 0.05, h: 0.04, s: 0.6 }, { x: 0.4, y: 0.2, w: 0.25, h: 0.4, s: 0.7 }], face);
    expect(e.map((q) => q.x)).toEqual([0.44, 0.55]);
    // both framed at once: one on each side
    const two = eyesOf([{ x: 0.42, y: 0.32, w: 0.2, h: 0.05, s: 0.6 }], face); expect(two).toHaveLength(2); expect(two[1].x).toBeGreaterThan(two[0].x + 0.05);
    expect(eyesOf([{ x: 0.44, y: 0.33, w: 0.06, h: 0.04, s: 0.1 }], face)).toEqual([]);
  });
  it('un contour n’est gardé que s’il est celui de quelqu’un : ni toute la case, ni une miette, ni à côté du visage', () => {
    const M = 256, mask = (on: (x: number, y: number) => boolean) => Float32Array.from({ length: M * M }, (_, i) => (on((i % M) / M, Math.floor(i / M) / M) ? 1 : 0)), f = { x: 0.7, y: 0.2, w: 0.2, h: 0.4 };
    expect(someone(mask((x) => x > 0.65), f)).toBe(true); expect(someone(mask(() => true), f)).toBe(false); expect(someone(mask((x, y) => x > 0.75 && x < 0.85 && y < 0.3), f)).toBe(false); expect(someone(mask((x) => x < 0.5), f)).toBe(false); expect(someone(mask((x) => x < 0.5), null)).toBe(true);
  });
  it('des cheveux hésitants ne flottent pas : un visage pris pour des cheveux ondulerait', () => {
    const at = (v: number, w: number) => Float32Array.from({ length: 1000 }, (_, i) => (i < w ? v : 0));
    expect(sure(at(0.95, 300))).toBe(true); expect(sure(at(0.55, 300))).toBe(false); expect(sure(new Float32Array(1000))).toBe(false);
  });
  it('l’ombre se pose sur le côté éclairé du visage, au milieu quand il l’est partout', () => {
    const W = 100, H = 80, px = (lit: (x: number) => boolean) => { const o = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) if (lit(i % W)) o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = 230; return o; };
    expect(lightSide(px(() => true), W, H, face)).toBeCloseTo(0.525, 1); expect(lightSide(px((x) => x > 53), W, H, face)).toBeGreaterThan(0.57); expect(lightSide(px(() => false), W, H, face)).toBeCloseTo(0.525, 5);
  });
  it('les cheveux de ce visage, pas ceux d’une autre au bord de la case', () => {
    expect(hairOf([{ x: 0.82, y: 0.25, w: 0.18, h: 0.56, s: 0.6 }, { x: 0.1, y: 0, w: 0.6, h: 0.6, s: 0.5 }], face)).toEqual({ x: 0.1, y: 0, w: 0.6, h: 0.6 });
    expect(hairOf([{ x: 0.82, y: 0.25, w: 0.18, h: 0.56, s: 0.6 }], face)).toBeNull(); expect(hairOf([{ x: 0, y: 0, w: 1, h: 1, s: 0.8 }], face)).toBeNull();
  });
});

describe('case vivante : l’instant', () => {
  const A = { light: 1, floats: true, eyes: [{ x: 0.5, y: 0.3, rx: 0.05, ry: 0.03 }], w: 1300, h: 1000, face: { x: 0.5, y: 0.35 } };
  it('les yeux s’allument à leur mot puis s’éteignent ; sans yeux trouvés, rien', () => {
    const eye = (t: number, B = A) => aliveAt(B, t, 8, { eyes: 3 }).eye, all = EYES_TIME.up + EYES_TIME.hold + EYES_TIME.down;
    expect([eye(0), eye(2.99), eye(3 + EYES_TIME.up + 0.3), eye(3 + all + 0.01)]).toEqual([0, 0, 1, 0]); expect(eye(4, { ...A, eyes: [] })).toBe(0);
  });
  it('sort du noir, finit en lumière, et la lumière monte avec une ombre qui grandit', () => {
    expect(aliveAt(A, 0, 5, { from: 'dark' }).rise).toBe(0); expect(aliveAt(A, DARK_TIME, 5, { from: 'dark' }).rise).toBe(1); expect(aliveAt(A, 1, 5).rise).toBe(1);
    expect(aliveAt(A, 5 - OUT_TIME, 5, { out: true }).burst).toBeCloseTo(0, 5); expect(aliveAt(A, 5, 5, { out: true }).burst).toBe(1); expect(aliveAt(A, 0, 5, { from: 'light' }).burst).toBe(1);
    const a = aliveAt(A, 1.5, 5, { light: 1 }), b = aliveAt(A, 4.8, 5, { light: 1 });
    expect(aliveAt(A, 0.9, 5, { light: 1 }).lit).toBe(0); expect(b.front).toBeLessThan(a.front); expect(b.shade[1]).toBeLessThan(a.shade[1]); expect(b.shade[2]).toBeGreaterThan(a.shade[2]);
  });
  it('le même instant donne toujours la même image, et rien ne saute d’une image à l’autre', () => {
    const cue = { light: 1, out: true, eyes: 1.2, from: 'dark' as const, seed: 0.4 };
    expect(aliveAt(A, 2.345, 5, cue)).toEqual(aliveAt(A, 2.345, 5, cue));
    for (let t = 0; t < 5; t += 1 / 30) { const a = aliveAt(A, t, 5, cue), b = aliveAt(A, t + 1 / 30, 5, cue); for (const k of ['eye', 'lit', 'rise', 'burst', 'front'] as const) expect(Math.abs(a[k] - b[k]), `${k} à ${t.toFixed(2)} s`).toBeLessThan(0.2); }
  });
  it('flou et élargissement gardent la mesure', () => {
    const m = box({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }), sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
    expect(sum(blur(m, N, 1))).toBeCloseTo(sum(m), 1); expect(sum(widen(m, N, 1))).toBeGreaterThan(sum(m));
  });
});

describe('case vivante : dans le montage', () => {
  // a large face in every panel
  const faced = (p: Project): Project => ({ ...p, pages: p.pages.map((g) => ({ ...g, faces: g.panels!.map((r) => ({ x: r.x + r.w * 0.4, y: r.y + r.h * 0.2, w: Math.min(r.w, r.h) * 0.3, h: r.h * 0.35, s: 0.9 })) })) as Project['pages'] });
  const base = withStagedFinish({ ...faced(edit()), moments: 0, effects: 'riches' }, 'cases'), lone = base.shots.find((s, i) => i > 0 && !s.stage?.mix && s.stage?.plain)!;
  it('à la main : sur la case choisie, réglable, et retirable', () => {
    const p = withMoment(base, lone.id, 'vit')!, s = (q: Project) => q.shots.find((x) => x.id === lone.id)!;
    expect(s(p).stage!.moment).toMatchObject({ kind: 'vit', own: true });
    const lit = withAlive(p, lone.id, { eyes: 1.2, light: 0.5, taps: [{ x: 10, y: 20 }] }); expect(s(lit).stage!.moment!.alive).toEqual({ eyes: 1.2, light: 0.5, taps: [{ x: 10, y: 20 }] });
    expect(s(withAlive(lit, lone.id, { eyes: null, taps: null })).stage!.moment!.alive).toEqual({ light: 0.5 });
    expect(s(withMoment(lit, lone.id, null)!).stage!.moment).toBeUndefined(); expect(calm(s(lit)).transition).toBe(s(base).transition);
    // nobody there: its light, its smoke and its depth live all the same
    expect(s(withMoment({ ...base, pages: base.pages.map((g) => ({ ...g, faces: [], bodies: [] })) }, lone.id, 'vit')!).stage!.moment).toMatchObject({ kind: 'vit' });
  });
  it('tout seul : jamais plus d’une toutes les trente secondes environ, et elle dit pourquoi', () => {
    // a camera that stays put, a long calm phrase on each panel
    const still = { ...base, shots: base.shots.map((s) => (s.stage?.mix || !s.path ? s : { ...s, duration: Math.max(2.8, s.duration), path: s.path.map((k) => ({ ...s.path![0], t: k.t })) })) };
    let seen = 0;
    for (let k = 0; k < 12; k++) {
      const x = withMoments({ ...still, id: 'projet' + k, moments: 2 }), total = layoutShots(x).at(-1)!.end, l = x.shots.filter((s) => s.stage?.moment?.kind === 'vit' && s.stage.moment.alive?.from !== 'light');
      expect(l.length).toBeLessThanOrEqual(Math.max(1, Math.round(total / 30))); seen += l.length;
      for (const s of l) { expect(s.why).toMatch(/prend vie|bouge|vers l’écran|lumière rouge|néon/); const e = s.stage!.moment!.alive?.eyes; if (e !== undefined) { expect(e).toBeGreaterThan(0); expect(e).toBeLessThan(s.duration); } }
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('la lumière qui monte s’entend, et celle qui la suit aussi', () => {
    const p = withAlive(withMoment(base, lone.id, 'vit')!, lone.id, { light: 0.2, out: true }), long = { ...p, shots: p.shots.map((s) => (s.id === lone.id ? { ...s, duration: 4 } : s)) }, start = layoutShots(long).find((t) => t.shot.id === lone.id)!.start;
    expect(sfxEvents(long).some((e) => e.kind === 'riser' && Math.abs(e.t - start - 2) < 0.6)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { aloneRect, aloneView, isAlone, withPanelsAlone, withoutBlurryPages } from '../src/engine/alone';
import { newProject, newShot } from '../src/store';
import type { Page, Project, Rect, Shot } from '../src/types';

const A = 9 / 16, SHARP = 675;
const page = (id: string, over: Partial<Page> = {}) => ({ id, name: `${id}.jpg`, mediaId: id, width: 1988, height: 3056, kind: 'story', ...over }) as Page;
const auto = { duration: 2, motion: 'zoom-in' } as unknown as Shot['auto'];
const inside = (v: { cx: number; cy: number; vw: number }, r: Rect) => v.cx - v.vw / 2 >= r.x - 0.01 && v.cx + v.vw / 2 <= r.x + r.w + 0.01 && v.cy - v.vw / A / 2 >= r.y - 0.01 && v.cy + v.vw / A / 2 <= r.y + r.h + 0.01;

describe('case seule : la caméra reste dans la case', () => {
  it('une grande case remplit l’écran, sans jamais en sortir', () => {
    const r = { x: 100, y: 200, w: 900, h: 1500 };
    for (const cx of [-500, 100, 550, 3000]) for (const vw of [400, 844, 2000]) {
      const v = aloneView({ cx, cy: 900, vw }, r, A, SHARP, 2000);
      expect(inside(v, r)).toBe(true);
      expect(v.vw).toBeGreaterThanOrEqual(SHARP);
    }
  });
  it('un bandeau large garde au moins la moitié de sa largeur, une petite case n’est jamais agrandie au-delà du net', () => {
    expect(aloneView({ cx: 900, cy: 300, vw: 900 }, { x: 0, y: 0, w: 1900, h: 500 }, A, SHARP).vw).toBeGreaterThanOrEqual(950);
    const small = { x: 0, y: 0, w: 700, h: 700 };
    const v = aloneView({ cx: 350, cy: 350, vw: 300 }, small, A, SHARP);
    expect(v.vw).toBeGreaterThanOrEqual(SHARP); expect(v.cy).toBe(350);
  });
  it('un déplacement garde son sens, d’un bout à l’autre de la case', () => {
    const r = { x: 0, y: 0, w: 1900, h: 1400 };
    const a = aloneView({ cx: 500, cy: 700, vw: 1000 }, r, A, SHARP), b = aloneView({ cx: 1400, cy: 700, vw: 1000 }, r, A, SHARP);
    expect(a.cx).toBeLessThan(b.cx); expect(inside(a, { ...r, y: -1e4, h: 3e4 }) && inside(b, { ...r, y: -1e4, h: 3e4 })).toBe(true);
  });
});

describe('case seule : le projet', () => {
  const base = newProject();
  const s = (id: string, over: Partial<Shot> = {}) => newShot(base, { id, pageId: 'a', rect: { x: 0, y: 0, w: 900, h: 1400 }, duration: 2, auto, ...over });
  const proj = (over: Partial<Project>): Project => ({ ...base, pages: [page('a')], ...over });

  it('la composition faite à la main n’est pas touchée', () => {
    const p = proj({ alone: true });
    expect(isAlone(p, s('x', { shared: true }))).toBe(true);
    expect(isAlone(p, s('x', { shared: true, auto: undefined }))).toBe(false);
    expect(isAlone({ ...p, alone: false }, s('x'))).toBe(false);
  });
  it('un gros plan reste dans sa case', () => {
    const big = { x: 0, y: 0, w: 900, h: 1400 };
    const p = proj({ pages: [page('a', { panels: [big, { x: 950, y: 0, w: 900, h: 1400 }] })] });
    expect(aloneRect(p, s('x_cu', { rect: { x: 100, y: 100, w: 400, h: 500 } }))).toEqual(big);
  });
  it('la planche entière et les grilles s’en vont, la durée totale ne bouge pas', () => {
    const p = withPanelsAlone(proj({ shots: [s('1'), s('2_page', { duration: 1.3, transition: 'fade' }), s('2', { duration: 3 }), s('3', { layout: 'grid', group: [] }), s('4', { layout: 'page' }), s('5', { layout: 'page', auto: undefined })] }));
    expect(p.shots.map((x) => x.id)).toEqual(['1', '2', '3', '4', '5']);
    expect(p.shots.reduce((n, x) => n + x.duration, 0)).toBeCloseTo(12.3);
    expect(p.shots[1].transition).toBe('fade'); expect(p.shots.map((x) => x.layout)).toEqual(['full', 'full', 'full', 'full', 'page']);
  });
  it('les pages floues sont écartées une seule fois, jamais toutes, jamais une page citée par le script', () => {
    const one = withoutBlurryPages(proj({ pages: [page('a'), page('b', { width: 900 }), page('c', { width: 900 })], scriptCues: [{ page: 'c.jpg' }] as unknown as Project['scriptCues'] }));
    expect(one.out.map((x) => x.id)).toEqual(['b']); expect(one.project.pages[1].skip).toBe(true);
    const back = { ...one.project, pages: one.project.pages.map((x) => ({ ...x, skip: false })) };
    expect(withoutBlurryPages(back).out).toEqual([]);
    const all = withoutBlurryPages(proj({ pages: [page('a', { width: 900 })] }));
    expect(all.out).toEqual([]); expect(all.kept).toBe(1);
  });

  it('un numéro entier en 1431 px avec une double page plus large : aucune page n’est écartée', () => {
    const small = Array.from({ length: 24 }, (_, i) => page(`p${i}`, { width: 1431, height: 2200 }));
    const r = withoutBlurryPages(proj({ pages: [...small, page('titre', { width: 2200, height: 1691 })] }));
    expect(r.out).toEqual([]); expect(r.project.pages.some((x) => x.skip)).toBe(false); expect(r.kept).toBe(24);
  });
});

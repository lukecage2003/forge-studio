import { describe, expect, it } from 'vitest';
import { trimmed } from '../src/engine/alone';
import { caseWidth } from '../src/engine/cases';
import { evalPath } from '../src/engine/camerapath';
import { CARD } from '../src/engine/ground';
import { fullView } from '../src/engine/render';
import { smallPanels, withFormat, withLargerPages } from '../src/engine/staging';
import { CLOSER, copyScale, partOf } from '../src/engine/upscale';
import type { Page, Project, Shot } from '../src/types';

/** a scan 1000 pixels wide: a small panel, an ordinary one, a small one whose camera the user set */
const A = 9 / 16, small = { x: 40, y: 40, w: 300, h: 320 }, plain = { x: 40, y: 400, w: 900, h: 560 }, hand = { x: 380, y: 40, w: 300, h: 320 };
const page = { id: 'pg', name: 'p', mediaId: 'm', width: 1000, height: 1540, kind: 'story', panels: [small, plain, hand], faces: [], letters: [] } as unknown as Page;
const shot = (id: string, rect: typeof small, more: Partial<Shot> = {}) => {
  const vw = Math.max(1080 / 2.2, rect.w * 0.8), key = { cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2, vw, ease: 'smooth' as const };
  return { id, pageId: 'pg', rect, duration: 2, layout: 'full', framing: 'fit', motion: 'auto', transition: 'cut', transitionDur: 0, shake: 0, sfx: 'none', caption: { text: '' }, stage: { treat: 'push', plain: true, aim: rect }, auto: { duration: 2, layout: 'full', motion: 'auto', style: 'x' }, path: [{ t: 0, ...key }, { t: 1, ...key }], ...more } as unknown as Shot;
};
const p = { id: 'essai', name: 'essai', format: '9:16', pages: [page], shots: [shot('a', small), shot('b', plain), shot('c', hand, { auto: undefined })], fx: [], overlays: [], staging: 'cases', effects: 'riches', background: 'chaine', autoSfx: { on: true, volume: 0.5 }, look: {}, subtitleStyle: { y: 0.72, mode: 'vivant', preset: 'tiktok' }, audio: [], subtitles: [] } as unknown as Project;
const sharp = (x: Project, more: Partial<Page> = {}): Project => ({ ...x, pages: x.pages.map((g) => ({ ...g, fine: 'f', ...more })) });
/** the share of the frame's width the panel takes on screen, half way through the shot */
const share = (x: Project, id: string) => { const s = x.shots.find((q) => q.id === id)!; return (s.rect.w / fullView(x, s, 0.5, A).vw) * CARD; };

describe('des cases grandes à l’écran', () => {
  it('à la verticale, une case large occupe plus du tiers de la hauteur et se voit en grande partie ; en 16:9 rien ne change', () => {
    const r = { x: 0, y: 0, w: 1400, h: 500 };
    expect(r.h / (caseWidth(r, A, 100) / A)).toBeCloseTo(0.35, 2);
    expect(r.h / (caseWidth({ ...r, w: 2400 }, 16 / 9, 100) / (16 / 9))).toBeCloseTo(0.55, 2);
    expect(CARD).toBe(0.95);
  });
  it('une petite case reste petite tant que sa page est petite, puis grandit quand la page est agrandie', () => {
    expect(share(p, 'a')).toBeLessThan(0.65);
    const x = withLargerPages(sharp(p, { closer: CLOSER }))!;
    expect(x.closer).toBe(1); expect(x.more).toBe(0); expect(share(x.project, 'a')).toBeGreaterThan(0.9);
    // the others keep their framing: the one that was not held back, and the one the user framed
    expect(x.project.shots.slice(1)).toEqual(p.shots.slice(1));
    // its time, its panel and its order are the same, and asking again changes nothing more
    expect(x.project.shots.map((s) => [s.id, s.duration, s.rect])).toEqual(p.shots.map((s) => [s.id, s.duration, s.rect])); expect(withLargerPages(x.project)).toBeNull();
    for (let q = 0; q <= 1; q += 0.1) expect(evalPath(x.project.shots[0].path!, q).vw).toBeLessThan(330);
  });
  it('la page pas encore agrandie, ou une autre mise en scène : rien ne bouge', () => {
    expect(withLargerPages(p)).toBeNull(); expect(withLargerPages({ ...sharp(p, { closer: CLOSER }), staging: 'classique' } as unknown as Project)).toBeNull();
  });
  it('seules les petites cases du montage sont redessinées une deuxième fois', () => {
    expect(smallPanels(p, page)).toEqual([small, hand]);
    // on a page scanned large the same drawing holds more pixels: once is enough
    const L = (r: typeof small) => ({ x: r.x * 3, y: r.y * 3, w: r.w * 3, h: r.h * 3 });
    expect(smallPanels({ ...p, shots: p.shots.map((s) => ({ ...s, rect: L(s.rect) })) }, { ...page, width: 3000, height: 4620 })).toEqual([]);
    expect(smallPanels(withFormat(p, '16:9'), page).length).toBeGreaterThan(0);
  });
  it('la copie est gardée jusqu’à trois fois plus grande, sans dépasser ce qu’un petit ordinateur peut tenir', () => {
    expect(copyScale(900, 1400)).toBe(3); expect(copyScale(2400, 3600)).toBe(2);
    for (const [w, h] of [[1200, 1850], [1431, 2200], [1750, 2690]]) { const k = copyScale(w, h); expect(k).toBeGreaterThanOrEqual(2); expect(k).toBeLessThanOrEqual(3); expect(k === 2 || w * k * h * k <= 16.01e6).toBe(true); }
    expect(partOf({ x: 1.5, y: 2, w: 100, h: 50 }, 102, 400)).toEqual({ x: 0, y: 0, w: 102, h: 56 });
  });
});

describe('le bord d’une case découpée', () => {
  const lone = shot('t', plain), at = (letters: Page['letters']) => trimmed({ ...p, pages: [{ ...page, letters }], shots: [lone] }, lone), e = at([]).x - plain.x;
  it('un fil de papier est rogné des quatre côtés, moins là où une bulle touche presque le trait', () => {
    expect(e).toBeGreaterThan(5); expect(at([]).w).toBeCloseTo(plain.w - 2 * e, 5);
    const r = at([{ x: plain.x + plain.w - 204, y: 600, w: 200, h: 90 }]);
    expect(r.x + r.w).toBeCloseTo(plain.x + plain.w - 4, 5); expect([r.x, r.y, r.h]).toEqual([at([]).x, at([]).y, at([]).h]);
    // a balloon in the middle, or one of another panel, changes nothing
    expect(at([{ x: 400, y: 600, w: 120, h: 90 }, { x: 960, y: 600, w: 30, h: 90 }])).toEqual(at([]));
  });
});

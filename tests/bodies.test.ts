import { describe, expect, it } from 'vitest';
import { inPanels, readBodies } from '../src/engine/bodies';
import { heroFocus } from '../src/engine/pageFaces';
import { caseCamera, partOf } from '../src/engine/cases';
import { hides, placeCaptions } from '../src/engine/capPlace';
import type { Rect } from '../src/types';

const page: Rect = { x: 0, y: 0, w: 1000, h: 1500 }, logit = (p: number) => Math.log(p / (1 - p));
/** the network's two tables for a few characters: [cx, cy, w, h, probability] */
const answer = (l: number[][], kind = 3) => ({ dets: l.flatMap((q) => q.slice(0, 4)), labels: l.flatMap((q) => [0, 1, 2, 3, 4].map((k) => (k === kind ? logit(q[4]) : -9))) });

describe('personnages entiers', () => {
  it('les réponses du réseau deviennent des cadres sur la page, un par personnage', () => {
    const a = answer([[0.5, 0.5, 0.2, 0.4, 0.9], [0.505, 0.5, 0.2, 0.4, 0.7], [0.1, 0.1, 0.1, 0.1, 0.3]]), l = readBodies(a.dets, a.labels, page);
    expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ x: 400, y: 450 }); expect(l[0].w).toBeCloseTo(200); expect(l[0].h).toBeCloseTo(600); expect(l[0].s).toBeCloseTo(0.9);
    // seen in one panel only: placed on the page; a panel or a text of the same network is not a character
    expect(readBodies(a.dets, a.labels, { x: 100, y: 200, w: 500, h: 500 })[0]).toMatchObject({ x: 300, y: 350 });
    const t = answer([[0.5, 0.5, 0.2, 0.4, 0.9]], 1); expect(readBodies(t.dets, t.labels, page)).toEqual([]);
  });
  it('un personnage reste dans la case qui le montre le plus', () => {
    const [b] = inPanels([{ x: 300, y: 400, w: 300, h: 400, s: 0.912 }], [{ x: 0, y: 0, w: 1000, h: 500 }, { x: 0, y: 520, w: 1000, h: 900 }], 1000, 1500);
    expect(b).toEqual({ x: 300, y: 520, w: 300, h: 280, s: 0.91 });
    expect(inPanels([{ x: -40, y: 10, w: 200, h: 300, s: 0.6 }], [], 1000, 1500)[0]).toMatchObject({ x: 0, w: 160 });
  });
  const r = { x: 0, y: 0, w: 1000, h: 1000 }, face = (x: number, y: number, w: number) => ({ x, y, w, h: w, s: 0.9, n: 1 });
  it('la caméra vise le héros masqué, sauf quand quelqu’un d’aussi grand montre son visage', () => {
    const mask = { x: 600, y: 100, w: 350, h: 900 }, small = { x: 100, y: 700, w: 80, h: 200 };
    expect(heroFocus(r, { bodies: [mask, small] })).toMatchObject({ x: 0.775, y: 0.205 });
    expect(heroFocus(r, { faces: [face(120, 710, 40)], bodies: [mask, small] })!.x).toBeCloseTo(0.775);
    const f = heroFocus(r, { faces: [face(200, 200, 150)], bodies: [mask, { x: 100, y: 180, w: 380, h: 800 }] })!;
    expect(f.face).toBeTruthy(); expect(f.x).toBeCloseTo(0.275);
    expect(heroFocus(r, { bodies: [] })).toBeNull(); expect(heroFocus(r)).toBeNull();
  });
  it('un personnage n’est pas coupé en deux quand il tient dans l’image', () => {
    const wide = { x: 0, y: 0, w: 2000, h: 1000 }, him = [{ x: 700, y: 100, w: 260, h: 880 }], cutIn = (v: Rect) => v.x > him[0].x + 14 && v.x < him[0].x + him[0].w - 14;
    expect(cutIn(partOf(wide, 0.6, { x: 0.56, y: 0.5 }))).toBe(true);
    const v = partOf(wide, 0.6, { x: 0.56, y: 0.5 }, [], [], undefined, him); expect(cutIn(v)).toBe(false); expect(v.x).toBeLessThanOrEqual(713);
    const look = { aspect: 9 / 16, tight: 400, d: 3, letters: [], faces: [] }, end = (b?: Rect[]) => caseCamera(wide, 'avance', { x: 0.5, y: 0.5 }, { x: 0.62, y: 0.5 }, { ...look, bodies: b })[1];
    // without anyone, nothing changes
    expect(end([])).toEqual(end(undefined)); const k = end(him); expect(k.cx - k.vw / 2).toBeLessThanOrEqual(713);
  });
  it('les mots évitent le corps, sans fuir un personnage qui remplit l’image', () => {
    const W = 1080, H = 1920, it1 = (seen: Rect[]) => ({ run: 'a', w: 600, h: 200, y0: 0.6, seen: [seen.map((q) => ({ ...q, kind: 'body' as const }))] });
    expect(hides({ x: 0, y: 0, w: 100, h: 100 }, [[{ kind: 'body', x: 50, y: 0, w: 900, h: 900 }]])).toEqual({ text: 0, face: 0, body: 0.5 });
    const away = placeCaptions([it1([{ x: 200, y: 700, w: 700, h: 600 }])], W, H)[0], stays = placeCaptions([it1([{ x: 0, y: 0, w: W, h: H }])], W, H)[0];
    expect(Math.abs(away.y * H - 1000)).toBeGreaterThan(300); expect(stays.y).toBe(0.6);
  });
});

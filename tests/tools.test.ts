import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { interestCrops } from '../src/engine/pro';
import { gutterAt, mergeShots, reframe, splitAxis, splitRect, unionRect } from '../src/engine/panelEdit';
import { rollCut, voiceWordTimes, layoutShots } from '../src/engine/timeline';
import { fnv } from '../src/lib/analysisCache';
import { videoBitrate } from '../src/engine/export';
import type { AudioClip } from '../src/types';

const p0 = newProject();

describe('gros plans du rythme', () => {
  it('le premier gros plan vise le visage dessiné, le deuxième la bulle', () => {
    const s = newShot(p0, { rect: { x: 0, y: 0, w: 1000, h: 600 }, balloons: [{ x: 50, y: 40, w: 200, h: 120 }] });
    const c = interestCrops(s, [{ x: 700, y: 300, w: 120, h: 120, s: 0.95, n: 2 }]);
    expect(c[0].x).toBeGreaterThan(400); // face on the right
    expect(c[1].x).toBe(0); // balloon on the left, crop held inside the panel
    expect(c.every((r) => r.x >= 0 && r.x + r.w <= 1000 + 1e-6 && r.y >= 0 && r.y + r.h <= 600 + 1e-6)).toBe(true);
  });
  it('rien de connu dans la case : les tiers (gauche, droite, haut)', () => {
    const c = interestCrops(newShot(p0, { rect: { x: 0, y: 0, w: 1000, h: 1000 } }));
    expect(c).toHaveLength(3);
  });
});

describe('correction des cases à la main', () => {
  it('fusion : le cadre réunit les deux, les durées s’additionnent (la suite reste sur la voix)', () => {
    const a = newShot(p0, { rect: { x: 0, y: 0, w: 400, h: 300 }, duration: 3, motion: 'pan-right', caption: { ...p0.defaultCaption, text: 'One' }, shape: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] });
    const b = newShot(p0, { rect: { x: 420, y: 0, w: 380, h: 300 }, duration: 2.5, caption: { ...p0.defaultCaption, text: 'two' }, balloons: [{ x: 500, y: 20, w: 80, h: 60 }] });
    const m = mergeShots(a, b);
    expect(m.rect).toEqual(unionRect(a.rect, b.rect));
    expect(m.rect).toEqual({ x: 0, y: 0, w: 800, h: 300 });
    expect(m.duration).toBe(5.5);
    expect(m.motion).toBe('pan-right');
    expect(m.caption.text).toBe('One two');
    expect(m.shape).toBeUndefined();
    expect(m.balloons).toHaveLength(1);
  });
  it('coupe : une case large se coupe verticalement, une haute horizontalement', () => {
    expect(splitAxis({ x: 0, y: 0, w: 900, h: 300 })).toBe('v');
    expect(splitAxis({ x: 0, y: 0, w: 300, h: 900 })).toBe('h');
    const [t, b] = splitRect({ x: 10, y: 20, w: 300, h: 600 }, 'h', 300);
    expect(t).toEqual({ x: 10, y: 20, w: 300, h: 280 });
    expect(b).toEqual({ x: 10, y: 300, w: 300, h: 320 });
  });
  it('la coupe suit la gouttière du dessin, pas le milieu', () => {
    // 100×100 grey page with noise, a white gutter at row 62
    const w = 100, h = 100, data = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = y === 62 || y === 63 ? 255 : ((x * 37 + y * 91) % 160) + 20;
    const at = gutterAt({ x: 0, y: 0, w: 100, h: 100 }, 'h', { data, w, h, scale: 1 });
    expect(at === 62 || at === 63).toBe(true);
    expect(gutterAt({ x: 0, y: 0, w: 100, h: 100 }, 'h')).toBe(50);
  });
  it('recadrer garde mouvement et durée, efface forme, trajet et point visé, garde les bulles dedans', () => {
    const s = newShot(p0, { rect: { x: 0, y: 0, w: 500, h: 500 }, duration: 4.2, motion: 'zoom-out', focus: { x: 0.2, y: 0.2 }, path: [{ t: 0, cx: 1, cy: 1, vw: 1 }], balloons: [{ x: 10, y: 10, w: 50, h: 50 }, { x: 400, y: 400, w: 50, h: 50 }] });
    const r = reframe(s, { x: 0, y: 0, w: 200, h: 200 });
    expect([r.duration, r.motion, r.focus, r.path]).toEqual([4.2, 'zoom-out', undefined, undefined]);
    expect(r.balloons).toEqual([{ x: 10, y: 10, w: 50, h: 50 }]);
  });
});

describe('timeline', () => {
  it('roll : la coupe bouge, les coupes suivantes restent à leur place', () => {
    const p = { ...p0, shots: [newShot(p0, { duration: 3 }), newShot(p0, { duration: 2 }), newShot(p0, { duration: 4 })] };
    const before = layoutShots(p).map((t) => t.end);
    const shots = rollCut(p.shots, 0, 0.6);
    const after = layoutShots({ ...p, shots }).map((t) => t.end);
    expect(after[0]).toBeCloseTo(before[0] + 0.6);
    expect(after[1]).toBeCloseTo(before[1]);
    expect(after[2]).toBeCloseTo(before[2]);
    // never below the minimum length
    expect(rollCut(p.shots, 0, 5)[1].duration).toBeCloseTo(0.4);
  });
  it('aimant sur les mots : temps de la timeline, hors mots parasites et hors partie coupée', () => {
    const clip = { id: 'v', kind: 'voice', name: 'v', mediaId: 'm', start: 10, offset: 2, duration: 5, sourceDuration: 20, volume: 1, fadeIn: 0, fadeOut: 0,
      words: [{ w: 'cut', s: 1, e: 1.5 }, { w: 'Galactus', s: 2.5, e: 3 }, { w: 'uh', s: 3.2, e: 3.4, filler: true }, { w: 'ate', s: 4, e: 4.3 }, { w: 'late', s: 9, e: 9.5 }] } as AudioClip;
    expect(voiceWordTimes({ ...p0, audio: [clip] })).toEqual([10.5, 12]);
  });
});

describe('vitesse', () => {
  it('signature d’analyse : la même image donne la même clé, une autre image une autre clé', () => {
    const a = Array.from({ length: 1024 }, (_, i) => i % 255), b = [...a]; b[500] = 3;
    expect(fnv(a)).toBe(fnv([...a]));
    expect(fnv(a)).not.toBe(fnv(b));
  });
  it('« Publication » : fichier environ deux fois plus léger que « Haute »', () => {
    const pub = videoBitrate(1080, 1920, 30, 'publish'), high = videoBitrate(1080, 1920, 30, 'high');
    expect(pub).toBeLessThan(high);
    expect(pub / high).toBeCloseTo(0.5, 1);
  });
});

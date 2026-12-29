import { describe, expect, it } from 'vitest';
import type { Project } from '../src/types';
import { guardIssues, longSilences, offCentre, withCentred } from '../src/engine/exportGuards';
import { withTightening } from '../src/engine/tighten';
import { openPause } from '../src/engine/pauses';
import { checkProject } from '../src/engine/qc';
import { fullView } from '../src/engine/render';
import { videoDuration } from '../src/engine/timeline';
import { newShot } from '../src/store';
import { edit } from './stagedEdit';

/** the edit with one pause of the voice made `more` seconds longer, before the word at `i` */
function held(i: number, more: number): Project {
  const p = edit(), words = p.audio[0].words!.map((w, k) => (k < i ? w : { ...w, s: +(w.s + more).toFixed(3), e: +(w.e + more).toFixed(3) }));
  const T = +(p.audio[0].duration + more).toFixed(3);
  return { ...p, audio: [{ ...p.audio[0], words, duration: T, sourceDuration: T }], subtitles: [{ ...p.subtitles[0], e: T, words }], shots: p.shots.map((s, k) => (k === p.shots.length - 1 ? { ...s, duration: +(s.duration + more).toFixed(3) } : s)) };
}
const firstOfSecond = (p: Project) => p.audio[0].words!.findIndex((w, i, a) => i > 0 && /[.]$/.test(a[i - 1].w));

describe('silences trop longs avant l’export', () => {
  it('une voix au rythme naturel ne reçoit aucune remarque', () => expect(longSilences(edit())).toEqual([]));
  it('le silence de 1,5 s de la partie 4 est vu, dit et raccourci', () => {
    const p = held(firstOfSecond(edit()), 1.1), found = longSilences(p);
    expect(found).toHaveLength(1);
    const said = checkProject(p).find((i) => i.fix?.label === 'Raccourcir ces silences')!;
    expect(said.text).toMatch(/^1 silence trop long dans la voix/);
    const q = said.fix!.apply(p);
    expect(longSilences(q)).toEqual([]);
    expect(videoDuration(p) - videoDuration(q)).toBeCloseTo(found[0].d, 1);
    expect(q.subtitles.flatMap((s) => s.words)).toHaveLength(p.subtitles[0].words.length);
  });
  it('une pause voulue par le montage n’est pas une faute', () => {
    const p = edit(), end = p.shots[0].duration - 0.05;
    const q = openPause({ ...p, shots: p.shots.map((s, i) => (i ? s : { ...s, stage: { treat: 'push', aim: s.rect, mix: { style: 'vote' } } as unknown as typeof s.stage })) }, 's0', end, 1.5);
    expect(q).not.toBe(p);
    expect(longSilences(q)).toEqual([]);
    expect(withTightening(q, longSilences(q))).toEqual(q);
  });
});

describe('personnage hors du centre avant l’export', () => {
  /** one wide panel, one face at `x` (part of the panel), the camera on `cam` (part of the panel) */
  const scene = (x: number, cam: number, extra: Partial<Project['pages'][0]> = {}): Project => {
    const p = edit(), rect = { x: 0, y: 200, w: 3000, h: 1100 }, vw = 700;
    p.pages = [{ ...p.pages[0], id: 'w', width: 3000, height: 1600, panels: [rect], faces: [{ x: 3000 * x - 80, y: 500, w: 160, h: 200, s: 0.9, n: 1 }], ...extra }] as Project['pages'];
    p.alone = false;
    p.shots = [{ ...newShot(p, { id: 'a', pageId: 'w', rect, duration: 4, layout: 'full', motion: 'none' }), path: [{ t: 0, cx: 3000 * cam, cy: 700, vw }, { t: 1, cx: 3000 * cam, cy: 700, vw: vw * 0.95 }] }];
    return p;
  };
  const at = (p: Project) => { const v = fullView(p, p.shots[0], 0.5, 9 / 16), f = p.pages[0].faces![0]; return (f.x + f.w / 2 - v.cx) / v.vw; };
  it('un visage au centre ne reçoit aucune remarque', () => expect(offCentre(scene(0.5, 0.5))).toEqual([]));
  it('un visage trop à droite est vu, dit et ramené au centre', () => {
    const p = scene(0.58, 0.5), off = offCentre(p);
    expect(off).toHaveLength(1);
    expect(guardIssues(p).find((i) => i.fix?.label === 'Recentrer')!.text).toContain('trop à droite');
    const q = withCentred(p);
    expect(Math.abs(at(q))).toBeLessThan(0.03);
    expect(offCentre(q)).toEqual([]);
  });
  it('à gauche aussi', () => { const p = scene(0.42, 0.5); expect(offCentre(p)[0].by).toBeLessThan(0); expect(Math.abs(at(withCentred(p)))).toBeLessThan(0.03); });
  it('la caméra ne sort jamais du dessin', () => {
    const q = withCentred(scene(0.96, 0.87)), v = fullView(q, q.shots[0], 0.15, 9 / 16);
    expect(v.cx + v.vw / 2).toBeLessThanOrEqual(3000.5);
  });
  it('deux visages, ou une bulle au milieu : un choix, laissé tel quel', () => {
    const two = scene(0.58, 0.5); two.pages[0].faces!.push({ x: 1250, y: 500, w: 160, h: 200, s: 0.9, n: 1 });
    expect(offCentre(two)).toEqual([]);
    expect(offCentre(scene(0.58, 0.5, { letters: [{ x: 1450, y: 620, w: 100, h: 120 }] }))).toEqual([]);
  });
});

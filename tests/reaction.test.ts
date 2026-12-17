import { describe, expect, it } from 'vitest';
import { planReactions, reactionAt, reactionBox, subtitleShift } from '../src/engine/reaction';
import { mediaRefs } from '../src/lib/projectFile';
import { newProject, newShot } from '../src/store';
import type { Project } from '../src/types';

/** 30 s of shots cut every 2.5 s, and one subtitle line per given phrase */
function project(lines: [number, string][], poses = ['normal']): Project {
  const p = newProject();
  p.shots = Array.from({ length: 12 }, (_, i) => newShot(p, { id: 's' + i, duration: 2.5 }));
  p.subtitles = lines.map(([s, text]) => {
    const ws = text.split(' ');
    return { s, e: s + ws.length * 0.4, text, words: ws.map((w, i) => ({ w, s: s + i * 0.4, e: s + i * 0.4 + 0.35 })) };
  });
  p.reaction = { poses: poses.map((label, i) => ({ mediaId: 'm_rx' + i, label })), side: 'right', size: 0.5, moments: [] };
  return p;
}

describe('personnage qui réagit', () => {
  it('apparaît sur le mot familier, à la coupe toute proche, et part avec la coupe suivante', () => {
    const p = project([[4.8, 'Mais Hulk il s’en bat les couilles carrément']]);
    const m = planReactions(p);
    expect(m).toHaveLength(1);
    // « bat les couilles » starts at 6.4 s: no cut just before (5.0 is too far), so just before the words;
    // it leaves with the next cut (7.5 s)
    expect(m[0].start).toBeCloseTo(6.35, 2);
    expect(m[0].start + m[0].duration).toBeCloseTo(7.5, 2);
    expect(m[0].why).toBe('« bat les couilles » : mot familier');
    expect(m[0].auto).toBe(true);
  });

  it('se cale sur une coupe quand elle tombe juste avant le mot', () => {
    const p = project([[7.6, 'carrément']]);
    const [m] = planReactions(p);
    expect(m.start).toBeCloseTo(7.5);
    expect(m.start + m.duration).toBeCloseTo(10);
  });

  it('reste rare : jamais dans l’accroche, au moins 8 s entre deux, environ une fois par 12 s', () => {
    const p = project([[0.5, 'franchement'], [5, 'carrément'], [7, 'sérieusement'], [16, 'ridicule'], [25, 'abusé']]);
    const m = planReactions(p);
    // 0.5 s: the hook; 7 s: too close to 5 s; 5 s and 25 s fall on a cut, 16 s does not
    expect(m.map((x) => x.start)).toEqual([5, 15.95, 25]);
    for (let i = 1; i < m.length; i++) expect(m[i].start - m[i - 1].start).toBeGreaterThanOrEqual(8);
  });

  it('prend la pose « bras croisés » pour l’appel aux commentaires', () => {
    const p = project([[20.1, 'dites-le-moi en commentaire']], ['normal', 'bras croisés']);
    expect(planReactions(p)[0].pose).toBe(1);
  });

  it('garde les apparitions ajoutées à la main et n’en met pas à côté', () => {
    const p = project([[6.7, 'carrément'], [20, 'ridicule']]);
    p.reaction!.moments = [{ id: 'mine', start: 5, duration: 1.7 }, { id: 'old', start: 12, duration: 1, auto: true }];
    const m = planReactions(p);
    expect(m.map((x) => x.id)).toContain('mine');
    expect(m.map((x) => x.id)).not.toContain('old');
    expect(m.filter((x) => x.auto)).toHaveLength(1);
    expect(m.find((x) => x.auto)!.start).toBeGreaterThan(19);
  });

  it('ne place rien sans image ni sans mot qui s’y prête', () => {
    const p = project([[5, 'Le chapitre commence avec Iron Man']]);
    expect(planReactions(p)).toHaveLength(0);
    p.reaction!.poses = [];
    p.subtitles = project([[5, 'carrément']]).subtitles;
    expect(planReactions(p)).toHaveLength(0);
  });

  it('entre à 110 % et se pose en 0,1 s, en pied à droite, la moitié de la hauteur', () => {
    const W = 1080, H = 1920;
    const a = reactionBox(0.35, W, H, { side: 'right', size: 0.5 }, 0);
    expect(a.scale).toBeCloseTo(1.1);
    expect(a.h).toBeCloseTo(960);
    expect(a.cx / W).toBeCloseTo(0.78, 2);
    expect(a.feet / H).toBeGreaterThan(0.99);
    expect(reactionBox(0.5, W, H, { side: 'right', size: 0.5 }, 0.1).scale).toBeCloseTo(1);
    // a sway of a hair while it stays
    for (const t of [0.3, 0.7, 1.2]) expect(Math.abs(reactionBox(0.5, W, H, { side: 'right', size: 0.5 }, t).angle)).toBeLessThan(0.022);
    // a wide picture is made smaller, never cut, and stays in the frame
    const wide = reactionBox(2, W, H, { side: 'left', size: 0.8 }, 1);
    expect(wide.w).toBeCloseTo(W * 0.45);
    expect(wide.cx - wide.w / 2).toBeGreaterThan(0);
  });

  it('écarte les sous-titres pendant qu’il est là, et seulement là', () => {
    const p = project([]);
    p.reaction!.moments = [{ id: 'a', start: 5, duration: 1.5 }];
    expect(reactionAt(p.reaction, 5.5)?.id).toBe('a');
    expect(subtitleShift(p, 5.5, 1000)).toBeCloseTo(-120);
    expect(subtitleShift(p, 7, 1000)).toBe(0);
    p.reaction!.side = 'left';
    expect(subtitleShift(p, 5.5, 1000)).toBeCloseTo(120);
  });

  it('ses images font partie des médias du projet (enregistrées, jamais nettoyées)', () => {
    const p = project([], ['normal', 'bras croisés']);
    expect(mediaRefs(p)).toEqual(expect.arrayContaining([{ id: 'm_rx0', kind: 'image' }, { id: 'm_rx1', kind: 'image' }]));
  });
});

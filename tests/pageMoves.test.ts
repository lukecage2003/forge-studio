import { describe, expect, it } from 'vitest';
import { APART, followsOnPage, framingMode, withFramingMode, withStoryReveals, withStoryTravels } from '../src/engine/pageMoves';
import { isAlone } from '../src/engine/alone';
import { layoutShots } from '../src/engine/timeline';
import { newProject, newShot } from '../src/store';
import type { Page, Project, Shot } from '../src/types';

const R = [{ x: 0, y: 0, w: 900, h: 1400 }, { x: 950, y: 0, w: 900, h: 1400 }, { x: 0, y: 1450, w: 1850, h: 1400 }];
const page = (id: string) => ({ id, name: id, mediaId: id, width: 1988, height: 3056, kind: 'story', panels: R }) as Page;
const base = newProject();
const shot = (id: string, pageId: string, k: number, sentence: string, over: Partial<Shot> = {}): Shot => {
  const s = newShot(base, { id, pageId, rect: R[k], duration: 3, motion: 'zoom-in', transition: 'cut', match: { sentence, conf: 1, alts: [] } as unknown as Shot['match'], ...over });
  return { ...s, auto: { duration: s.duration, motion: s.motion, layout: s.layout } as Shot['auto'] };
};
const proj = (shots: Shot[], type: string, over: Partial<Project> = {}): Project => ({ ...base, alone: true, pages: [page('a'), page('b')], shots, direction: { profile: 'premium', sequences: [{ type, treatment: '', label: '', from: 0, to: shots.length - 1, start: 0 }] }, ...over });
const moves = (p: Project) => p.shots.filter((s) => s.inPage).map((s) => s.id);

describe('la caméra voyage dans la page quand l’histoire s’y prête', () => {
  it('une confrontation passe d’une case à l’autre, et le plan dit pourquoi', () => {
    const p = withStoryTravels(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'a', 1, 'Galactus le regarde.')], 'confrontation'));
    expect(moves(p)).toEqual(['2']);
    expect(p.shots[1].transition).toBe('glide'); expect(p.shots[1].why).toMatch(/adversaire/);
    expect(isAlone(p, p.shots[0])).toBe(true); expect(isAlone(p, p.shots[1])).toBe(false);
  });
  it('un moment fort reste sur la case seule', () => {
    expect(moves(withStoryTravels(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'a', 1, 'Il a trahi son maître.')], 'confrontation')))).toEqual([]);
    expect(moves(withStoryTravels(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'a', 1, 'Regarde.')], 'revelation')))).toEqual([]);
  });
  it('sans raison dans le récit, pas de voyage ; un mot de liaison en donne une', () => {
    expect(moves(withStoryTravels(proj([shot('1', 'a', 0, 'Voici Reed.'), shot('2', 'a', 1, 'Voici Sue.')], 'personnage')))).toEqual([]);
    expect(moves(withStoryTravels(proj([shot('1', 'a', 0, 'Voici Reed.'), shot('2', 'a', 1, 'Puis Sue bondit.')], 'personnage')))).toEqual(['2']);
  });
  it('« regarde cette case » y emmène la caméra ; une question au public ou une émotion restent sur la case', () => {
    const one = (t: string, type = 'explication') => moves(withStoryTravels(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'a', 1, t)], type)));
    expect(one('Regarde bien cette case.')).toEqual(['2']);
    expect(one('Alors, tu aurais fait pareil ?', 'confrontation')).toEqual([]);
    expect(one('Pour la première fois, il a peur.', 'confrontation')).toEqual([]);
  });
  it('les voyages sont espacés et jamais à l’envers', () => {
    const long = Array.from({ length: 12 }, (_, i) => shot(String(i), 'a', i % 3, 'Il attaque.'));
    const p = withStoryTravels(proj(long, 'confrontation')), at = layoutShots(p).filter((t) => t.shot.inPage).map((t) => t.start);
    expect(at.length).toBeGreaterThan(1);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(APART);
    expect(followsOnPage(R[2], R[0], page('a'))).toBe(false);
    expect(followsOnPage(R[0], { x: 200, y: 200, w: 300, h: 400 }, page('a'))).toBe(false);
    expect(followsOnPage(R[1], R[0], page('a'), true)).toBe(true);
  });
  it('un nouveau lieu ouvre sur la planche entière, sans changer la durée', () => {
    const p0 = proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'b', 0, 'Pendant ce temps, la ville brûle.', { duration: 4 })], 'explication');
    const p = withStoryReveals(p0);
    expect(p.shots.map((s) => s.inPage)).toEqual([undefined, 'reveal', undefined]);
    expect(p.shots.reduce((n, s) => n + s.duration, 0)).toBeCloseTo(7);
    expect(moves(withStoryReveals(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'b', 0, 'Il hésite.', { duration: 4 })], 'explication')))).toEqual([]);
  });
  it('pas de vignette automatique collée sur un voyage ; celles de l’utilisateur restent', () => {
    const ov = (id: string, start: number, auto?: boolean) => ({ id, start, duration: 1, track: 0, auto }) as unknown as NonNullable<Project['overlays']>[number];
    const p = withStoryTravels(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'a', 1, 'Galactus le regarde.')], 'confrontation', { overlays: [ov('a', 3.5, true), ov('b', 3.5), ov('c', 0.5, true)] }));
    expect(p.overlays!.map((o) => o.id)).toEqual(['b', 'c']);
  });
  it('les trois cadrages : on passe de l’un à l’autre', () => {
    const p = withFramingMode(proj([shot('1', 'a', 0, 'Reed avance.'), shot('2', 'a', 1, 'Galactus le regarde.')], 'confrontation'), 'story');
    expect(framingMode(p)).toBe('story'); expect(moves(p)).toEqual(['2']);
    const q = withFramingMode(p, 'alone');
    expect(framingMode(q)).toBe('alone'); expect(moves(q)).toEqual([]); expect(isAlone(q, q.shots[1])).toBe(true);
    expect(framingMode(withFramingMode(q, 'page'))).toBe('page');
    expect(moves(withFramingMode(q, 'story'))).toEqual(['2']);
  });
});

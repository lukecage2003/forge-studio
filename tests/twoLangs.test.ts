import { describe, expect, it } from 'vitest';
import { fillCalendar, gapAhead, isLate, keepSlots, monthDays, readCalendar, toCome, type Planned } from '../src/engine/calendar';
import { hides } from '../src/engine/capPlace';
import { captionPlaces } from '../src/engine/render';
import { toIcs, weekPlan } from '../src/engine/schedule';
import { tidy } from '../src/engine/translate';
import { otherOf, parseLines, pieces, secondFor, secondLines, secondSrt, untranslated } from '../src/engine/twoLangs';
import { validateProject } from '../src/engine/validate';
import type { Project } from '../src/types';
import { edit } from './stagedEdit';

describe('sous-titres en deux langues', () => {
  const p = edit(), todo = untranslated(p), two: Project = { ...p, twoLangs: { lang: 'en', lines: todo.map((of) => ({ of, text: `The other words of this sentence, which are a little longer than one line of ${of.length}` })) } };
  it('chaque phrase est à traduire une fois, puis plus aucune', () => { expect(todo.length).toBeGreaterThan(3); expect(new Set(todo).size).toBe(todo.length); expect(untranslated(two)).toEqual([]); expect(otherOf(p)).toBe('en'); expect(otherOf({ lang: 'en' })).toBe('fr'); expect(secondLines(p)).toEqual([]); });
  it('des morceaux d’une ligne qui suivent la voix, dans l’ordre', () => { const l = secondLines(two); expect(l.length).toBeGreaterThan(todo.length); for (const x of l) expect(x.text.length).toBeLessThanOrEqual(40); for (let i = 1; i < l.length; i++) expect(l[i].s).toBeGreaterThanOrEqual(l[i - 1].e - 0.01); expect(secondFor(l, l[2].s, l[2].e)).toBe(l[2].text); expect(secondFor(l, 9999, 10000)).toBeNull(); expect(secondSrt(two)).toMatch(/^1\n00:00:\d\d,\d{3} --> /); });
  it('coupés où la voix respire, sans petit mot seul au bout', () => {
    const l = pieces('He has two hours to save the Earth, but the king refuses to open the gate of the city.'); expect(l.join(' ')).toBe('He has two hours to save the Earth, but the king refuses to open the gate of the city.'); expect(l[0]).toBe('He has two hours to save the Earth,');
    for (const x of l) { expect(x.split(' ').length).toBeGreaterThan(1); expect(x).not.toMatch(/ (the|to|of|but)$/); } expect(pieces('Short.')).toEqual(['Short.']);
  });
  it('une phrase redite autrement ne montre pas l’ancienne traduction', () => { const less = { ...two, twoLangs: { lang: 'en' as const, lines: two.twoLangs!.lines.slice(1) } }; expect(untranslated(less)).toEqual([todo[0]]); expect(secondLines(less)[0].s).toBeGreaterThan(secondLines(two)[0].s); });
  it('le bloc reste au-dessus des boutons avec sa deuxième ligne, et le projet la garde', () => { const a = captionPlaces(two).spots, H = 1920; expect(a.length).toBeGreaterThan(3); for (const s of a) { expect(s.h!).toBeGreaterThan(0); expect(s.y + (s.h! * s.scale) / 2 / H).toBeLessThan(0.81); } expect(validateProject(two).project.twoLangs).toEqual(two.twoLangs); });
  it('la réponse d’une IA : une ligne par phrase, sinon refusée', () => { expect(parseLines('1. One\n2) Two', 2)).toEqual(['One', 'Two']); expect(parseLines('One', 2)).toBeNull(); expect(parseLines('```\nOne\nTwo\n```', 2)).toEqual(['One', 'Two']); });
  it('les ratés connus du petit traducteur', () => { expect(tidy('He finally comes on her, but it is late.', 'en')).toBe('He finally reaches her, but it is late.'); expect(tidy('He runs and runs and runs and runs and falls', 'en')).toBe('He runs and'); expect(tidy('No, no, he said.', 'en')).toBe('No, no, he said.'); });
  it('un visage qui ne fait que passer compte moins qu’un visage qui reste', () => { const b = { x: 0, y: 0, w: 100, h: 100 }, f = { kind: 'face' as const, x: 0, y: 0, w: 60, h: 60 }; expect(hides(b, [[{ ...f, brief: 0.45 }]]).face).toBeCloseTo(hides(b, [[f]]).face * 0.45, 5); });
});

describe('calendrier', () => {
  const have: Planned[] = [{ id: 'a', name: 'Idée', date: '2026-03-03', time: '18:00', lang: 'fr' }, { id: 'p_1', project: '1', name: 'Vue', date: '2026-03-01', time: '18:00', lang: 'fr', done: true }], start = new Date(2026, 2, 2), h = { fr: '18:00', en: '21:00' };
  it('un mois en semaines entières, du lundi au dimanche', () => { const d = monthDays(2026, 1); expect(d.length).toBe(35); expect(d[0].date).toBe('2026-01-26'); const m = monthDays(2026, 2); expect(m.length % 7).toBe(0); expect(m.filter((x) => !x.out).length).toBe(31); expect(new Date(`${m[0].date}T12:00`).getDay()).toBe(1); expect(monthDays(2026, 12)[4].date).toBe('2027-01-01'); });
  it('les projets sans date vont sur les jours libres, sans toucher à ce qui est posé', () => { const l = fillCalendar(have, [{ id: '1', name: 'Vue' }, { id: '2', name: 'Deux' }, { id: '3', name: 'Trois' }], start, h, () => 'fr'); expect(l.filter((p) => p.project).map((p) => [p.project, p.date])).toEqual([['1', '2026-03-01'], ['2', '2026-03-02'], ['3', '2026-03-04']]); expect(l.find((p) => p.id === 'a')).toEqual(have[0]); expect(fillCalendar(l, [{ id: '2', name: 'Deux' }], start, h, () => 'fr')).toBe(l); });
  it('garder une semaine préparée déplace la vidéo, sauf si elle est publiée', () => { const w = weekPlan([{ id: '1', name: 'Vue' }, { id: '2', name: 'Deux' }], start, h, () => 'fr'), l = keepSlots(keepSlots(have, w), w.map((s) => ({ ...s, date: '2026-03-09' }))); expect(l.filter((p) => p.project === '1')).toEqual([have[1]]); expect(l.filter((p) => p.project === '2').map((p) => p.date)).toEqual(['2026-03-09']); });
  it('retard, trou et agenda', () => { const now = new Date(2026, 2, 3, 19, 0); expect(isLate(have[0], now)).toBe(true); expect(isLate(have[1], now)).toBe(false); const l = [...have, { ...have[0], id: 'b', date: '2026-03-12' }]; expect(gapAhead(l, now)).toEqual({ days: 8, from: '2026-03-03' }); expect(gapAhead(have, now)).toBeNull(); const c = toCome(l, now); expect(c.map((s) => s.id)).toEqual(['b']); expect(toIcs(c, '20260301T000000Z')).toContain('DTSTART:20260312T180000'); });
  it('un enregistrement abîmé ne vide pas le reste', () => { expect(readCalendar([{ id: 'x' }, null, ...have]).length).toBe(2); expect(readCalendar('?')).toEqual([]); expect(readCalendar([{ id: 'z', name: 'Z', date: '2026-02-01', time: 'x' }])[0].time).toBe('18:00'); });
});

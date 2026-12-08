import { describe, expect, it } from 'vitest';
import { clipsFromTake, cutSummary, keptSegments, retryCuts, sentencesOf, shouldAdvance, takesFromMarks } from '../src/engine/takes';

describe('voix off au prompteur', () => {
  it('le script devient une phrase par ligne', () => {
    expect(sentencesOf('In 1985, heroes are outlawed. Rorschach keeps going! Who killed the Comedian?')).toEqual(['In 1985, heroes are outlawed.', 'Rorschach keeps going!', 'Who killed the Comedian?']);
  });
  it('« reprendre la phrase » coupe la prise ratée, de son début au bouton', () => {
    const c = retryCuts([{ t: 0.2, i: 0, kind: 'start' }, { t: 4, i: 1, kind: 'start' }, { t: 6.5, i: 1, kind: 'retry' }, { t: 11, i: 2, kind: 'start' }]);
    expect(c).toEqual([{ s: 4, e: 6.5, reason: 'retake', on: true, label: 'phrase reprise (bouton)' }]);
  });
  it('ce qui reste : l’enregistrement moins les coupes, morceaux posés bout à bout avec leurs mots', () => {
    const cuts = [{ s: 0, e: 0.5, reason: 'silence' as const, on: true }, { s: 4, e: 6.5, reason: 'retake' as const, on: true }, { s: 6, e: 7, reason: 'filler' as const, on: true }, { s: 9, e: 9.3, reason: 'hesitation' as const, on: false }];
    const segs = keptSegments(cuts, 10);
    expect(segs).toEqual([{ s: 0.5, e: 4 }, { s: 7, e: 10 }]);
    const words = [{ w: 'In', s: 0.6, e: 0.8 }, { w: 'um', s: 6.1, e: 6.5 }, { w: 'Rorschach', s: 7.2, e: 7.8 }];
    const clips = clipsFromTake('m', 'Voix', segs, 2, 10, words, (i) => 'c' + i);
    expect(clips.map((c) => [c.start, c.offset, c.duration])).toEqual([[2, 0.5, 3.5], [5.5, 7, 3]]);
    expect(clips[0].words!.map((w) => w.w)).toEqual(['In']);
    expect(clips[1].words!.map((w) => w.w)).toEqual(['Rorschach']);
    expect(cutSummary(cuts)).toMatchObject({ silence: 1, retake: 1, filler: 1, hesitation: 0 });
  });
  it('le prompteur avance après la phrase dite et une vraie pause, pas avant', () => {
    const s = 'Rorschach keeps fighting alone in the dark streets.';
    expect(shouldAdvance(0.5, 1, s)).toBe(false);
    expect(shouldAdvance(2.2, 0.3, s)).toBe(false);
    expect(shouldAdvance(2.2, 0.8, s)).toBe(true);
  });
});
describe('prises tirées des marques', () => {
  it('« Reprendre » après que le prompteur est passé à la suite : la prise de la phrase reprise échoue, le « uh » d’après est jeté', () => {
    const t = takesFromMarks([{ t: 0, i: 0, kind: 'start' }, { t: 5.2, i: 1, kind: 'start' }, { t: 9.5, i: 2, kind: 'start' }, { t: 10.7, i: 1, kind: 'retry' }, { t: 14.7, i: 2, kind: 'start' }], 25);
    expect(t.map((x) => [x.i, x.s, x.e, x.failed])).toEqual([[0, 0, 5.2, false], [1, 5.2, 9.5, true], [1, 10.7, 14.7, false], [2, 14.7, 25, false]]);
  });
});

import { describe, expect, it } from 'vitest';
import type { Marked, Project, Rect, Shot } from '../src/types';
import { strokesOf } from '../src/engine/handMarks';
import { calledAt, formOf, marksFor, pointsIn, textFor } from '../src/engine/pointing';
import { rivals, pickThing, wantedMarks } from '../src/engine/findThing';
import { showOf } from '../src/claude/tools';
import { withStagedFinish } from '../src/engine/staging';
import { fullView } from '../src/engine/render';
import { layoutShots } from '../src/engine/timeline';
import { newProject } from '../src/store';

const say = (t: string, at = 0) => t.split(' ').map((w, i) => ({ w, s: at + i * 0.4, e: at + i * 0.4 + 0.35 }));
const things = (t: string, theory = false) => pointsIn(say(t), theory).map((q) => q.thing ?? q.text ?? '?');

describe('what the voice points at', () => {
  it('hears « regarde », « tu vois », « fais attention à »', () => {
    expect(things('Regarde bien sa main')).toEqual(['hand']);
    expect(things('Si tu regardes ce symbole de près')).toEqual(['symbol']);
    expect(things('Fais attention à la bague rouge')).toEqual(['red ring']);
  });
  it('leaves an ordinary sentence alone, except in a theory', () => {
    expect(things('Le roi regarde sa main')).toEqual([]);
    expect(things('Et là, regarde sa main')).toEqual(['hand']);
    expect(things('Il prend son épée et il part')).toEqual([]);
    expect(things('Cette épée change tout')).toEqual([]);
    expect(things('Cette épée change tout', true)).toEqual(['sword']);
  });
  it('hears what is denied', () => { expect(things('Il ne regarde pas son épée')).toEqual([]); });
});

describe('where it is in the panel', () => {
  const near = (q: Rect | null, e: Rect) => (['x', 'y', 'w', 'h'] as const).forEach((k) => expect(q![k]).toBeCloseTo(e[k], 6));
  const b = (s: number, x: number, y: number, w: number, h: number) => ({ s, x, y, w, h });
  it('takes a sure box, nothing below', () => {
    near(pickThing([b(0.7, 0.4, 0.1, 0.2, 0.3)], 'spear'), { x: 0.4, y: 0.1, w: 0.2, h: 0.3 });
    expect(pickThing([b(0.37, 0.4, 0.1, 0.2, 0.3)], 'spear')).toBeNull();
    expect(pickThing([b(0.53, 0.4, 0.1, 0.2, 0.3)], 'planet')).toBeNull();
    expect(pickThing([b(0.9, 0, 0, 0.9, 0.9)], 'spear')).toBeNull();
  });
  it('refuses a balloon and a whole character', () => {
    expect(pickThing([b(0.55, 0.4, 0.1, 0.2, 0.1)], 'mask', { text: [{ x: 0.42, y: 0.12, w: 0.15, h: 0.04 }] })).toBeNull();
    const man = { x: 0.1, y: 0.2, w: 0.3, h: 0.7 };
    expect(pickThing([b(0.55, 0.1, 0.2, 0.3, 0.68)], 'spear', { bodies: [man] })).toBeNull();
    expect(pickThing([b(0.55, 0.1, 0.2, 0.3, 0.68)], 'soldier', { bodies: [man] })).not.toBeNull();
  });
  it('compares it with what a panel is full of, not with what holds it', () => { expect(rivals('long white hair')).not.toContain('a woman'); expect(rivals('long white hair')).toContain('a tree'); expect(rivals('sword')).not.toContain('a weapon'); expect(rivals('sword')).toContain('a person'); expect(rivals('tree')).not.toContain('a tree'); });
  it('does not choose between two as sure', () => { expect(pickThing([b(0.5, 0.1, 0.1, 0.1, 0.1), b(0.49, 0.7, 0.1, 0.1, 0.1)], 'helmet')).toBeNull(); });
  it('makes the frame of someone who looked exact, and keeps it otherwise', () => {
    const hint = { x: 0.5, y: 0.1, w: 0.2, h: 0.2 };
    near(pickThing([b(0.35, 0.52, 0.1, 0.17, 0.19)], 'ring', {}, hint), { x: 0.52, y: 0.1, w: 0.17, h: 0.19 });
    expect(pickThing([b(0.8, 0.1, 0.7, 0.1, 0.1)], 'ring', {}, hint)).toEqual(hint);
  });
  it('finds the words written in the panel', () => {
    const l = [{ text: 'YEAR 2015', conf: 1, x: 100, y: 100, w: 200, h: 40 }, { text: 'BOOM', conf: 1, x: 900, y: 100, w: 200, h: 40 }], r = textFor(l, { x: 0, y: 0, w: 500, h: 500 }, '2015', true);
    expect(r && r.x).toBeGreaterThanOrEqual(100); expect(r!.x + r!.w).toBeLessThanOrEqual(300);
    expect(textFor(l, { x: 0, y: 0, w: 500, h: 500 }, 'boom', false)).toBeNull();
  });
});

describe('the marks of the edit', () => {
  const panel = { x: 100, y: 200, w: 900, h: 600 }, ring = { x: 700, y: 450, w: 90, h: 80 };
  const shot = (o: Partial<Shot> = {}): Shot => ({ id: 's1', pageId: 'p', rect: panel, layout: 'full', framing: 'fit', motion: 'auto', intensity: 0.6, duration: 4, transition: 'cut', transitionDur: 0.3, shake: 0, caption: { text: '', ...newProject().defaultCaption }, match: { sentence: 'Regarde bien sa bague', conf: 0.9, alts: [], source: 'local' }, ...o } as Shot);
  const project = (shots: Shot[]): Project => ({ ...newProject(), pages: [{ id: 'p', mediaId: 'm', name: 'p', width: 1200, height: 1800, panels: [panel] } as never], shots, audio: [{ id: 'a', kind: 'voice', mediaId: 'v', name: 'v', start: 0, duration: 8, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, words: say('Regarde bien sa bague', 0.4) } as never] });
  const mark = { pageId: 'p', rect: ring, form: 'cercle' as const, said: 'sa bague' };
  it('are asked where the voice points, never on a shot already drawn on', () => {
    expect(wantedMarks(project([shot()])).map((o) => [o.thing, o.ids])).toEqual([['ring', ['s1']]]);
    expect(wantedMarks(project([shot({ point: [mark] })]))).toEqual([]);
  });
  it('start at the word, on the shot that shows the detail', () => {
    const p = project([shot({ point: [mark] })]), m = marksFor(p, fullView, 9 / 16).get('s1')!;
    expect(m).toHaveLength(1); expect(m[0].at).toBeCloseTo(calledAt(mark, p.audio[0].words!)! - 0.1, 1);
    expect(marksFor(project([shot({ point: [{ ...mark, rect: { x: 100, y: 1200, w: 90, h: 80 } }] })]), fullView, 9 / 16).size).toBe(0);
    expect(marksFor(project([shot({ point: [{ ...mark, said: 'son épée' }] })]), fullView, 9 / 16).size).toBe(0);
  });
  it('stay on the next piece of the same panel, and follow a cut moved by hand', () => {
    const p = project([shot({ point: [mark], duration: 2.4 }), shot({ id: 's2', point: [mark], duration: 2 })]), m = marksFor(p, fullView, 9 / 16);
    expect(m.get('s1')).toHaveLength(1); expect(m.get('s2')?.[0].at).toBe(-9);
    const later = marksFor({ ...p, shots: [{ ...p.shots[0], duration: 0.9 }, p.shots[1]] }, fullView, 9 / 16); expect(later.get('s1')).toBeUndefined(); expect(later.get('s2')?.[0].at).toBeGreaterThan(0);
  });
  it('bring the camera to the detail when it is named', () => {
    const small = { x: 850, y: 420, w: 60, h: 50 }, p = withStagedFinish(project(['s1', 's2', 's3'].map((id) => shot({ id, auto: {} as Shot['auto'], point: [{ ...mark, rect: small }], duration: 2 }))), 'cases'), t = layoutShots(p).find((q) => marksFor(p, fullView, 9 / 16).has(q.shot.id))!, at = marksFor(p, fullView, 9 / 16).get(t.shot.id)![0].at, a = fullView(p, t.shot, 0, 9 / 16), b = fullView(p, t.shot, Math.min(1, (at + 0.6) / t.shot.duration), 9 / 16);
    expect(Math.abs(b.cx - 880)).toBeLessThan(b.vw / 2); expect(b.vw).toBeLessThanOrEqual(a.vw + 1);
  });
  it('are drawn the same way every time, and never touch the picture outside their place', () => {
    const m: Marked = { form: 'cercle', rect: ring, at: 0, pen: 6 }; expect(strokesOf(m, 6)).toEqual(strokesOf(m, 6));
    for (const q of strokesOf(m, 6).flat()) { expect(q[0]).toBeGreaterThan(ring.x - 80); expect(q[0]).toBeLessThan(ring.x + ring.w + 80); }
    expect(formOf({ x: 0, y: 0, w: 800, h: 90 }, panel, 0)).toBe('fleche');
  });
});

describe('what Claude shows', () => {
  const r = { x: 100, y: 200, w: 900, h: 600 };
  it('is read in shares of the panel', () => { expect(showOf({ objet: 'Red Ring!', zone: [50, 10, 10, 20], forme: 'cercle', mots: 'sa bague' }, r)).toEqual({ thing: 'red ring', box: { x: 550, y: 260, w: 90, h: 120 }, form: 'cercle', words: 'sa bague' }); });
  it('is refused without a place', () => { for (const z of [undefined, [1, 2], [0, 0, 0, 0], [0, 0, 'a', 4], [90, 10, 200, 5]]) expect(showOf({ objet: 'ring', zone: z }, r)).toBeUndefined(); expect(showOf('ring', r)).toBeUndefined(); });
});

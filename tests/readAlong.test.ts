import { describe, expect, it } from 'vitest';
import { balloonsOf, findIn, findWords, heardAt, heardBox, lightOn, litAt, readTimes, withReading } from '../src/engine/readAlong';
import { newProject, newShot } from '../src/store';
import type { Project, Word } from '../src/types';

const line = (text: string, x: number, y: number, w = text.length * 20, h = 30) => ({ text, conf: 0.9, x, y, w, h });
const say = (t: string, at = 0, each = 0.3): Word[] => t.split(' ').map((w, i) => ({ w, s: +(at + i * each).toFixed(3), e: +(at + i * each + each * 0.9).toFixed(3) }));
const PAGE = { x: 0, y: 0, w: 1000, h: 1000 };

describe('la bulle se lit avec la voix', () => {
  it('retrouve une réplique malgré les fautes du lecteur', () => {
    expect(findIn('thenightfalls', 'night')).toEqual([3, 8, 0]);
    expect(findIn('then1ghtfalls', 'nightfalls')![2]).toBeCloseTo(0.1);
    expect(findIn('thenightfalls', 'morning')).toBeNull(); expect(findIn('', 'a')).toBeNull();
  });
  it('deux bulles côte à côte ne se mélangent pas, chaque mot a sa place', () => {
    const lines = [line('THE NIGHT', 100, 100), line('FALLS, FRIEND.', 80, 134), line('WHO ARE', 600, 110), line('YOU?', 640, 144)];
    expect(balloonsOf(lines).map((b) => b.map((l) => l.text).join(' '))).toEqual(['THE NIGHT FALLS, FRIEND.', 'WHO ARE YOU?']);
    const w = findWords(lines, PAGE, 'The night falls')!;
    expect(w.map((q) => q.t)).toEqual(['THE', 'NIGHT', 'FALLS,']); expect(w[0].x).toBe(100); expect(w[1].x).toBeGreaterThan(w[0].x + w[0].w); expect(w[2].y).toBe(134);
    // another panel, or words that are not there: nothing is lit
    expect(findWords(lines, { x: 500, y: 0, w: 500, h: 500 }, 'The night falls')).toBeNull(); expect(findWords(lines, PAGE, 'The morning comes')).toBeNull();
  });
  it('même langue : chaque mot au moment exact ; autre langue : au rythme de la voix', () => {
    const v = say('la nuit tombe sur nous', 2), same = readTimes(['THE', 'NIGHT', 'FALLS'], say('the night falls', 2));
    expect(same).toEqual([{ s: 2, e: 2.27 }, { s: 2.3, e: 2.57 }, { s: 2.6, e: 2.87 }]);
    const t = readTimes(['THE', 'NIGHT', 'FALLS', 'ON', 'US'], v);
    expect(t[0].s).toBe(2); expect(t[4].e).toBeCloseTo(3.47); for (let i = 1; i < t.length; i++) expect(t[i].s).toBeGreaterThanOrEqual(t[i - 1].s);
    // a name said on both sides falls on its own word, a silence is waited for
    const late = [...say('je te présente', 0), ...say('Victor', 3)], n = readTimes(['MEET', 'VICTOR'], late);
    expect(n[1].s).toBe(3); expect(n[0].e).toBeLessThan(1); expect(readTimes(['A'], [])).toEqual([]);
  });
  it('la lumière avance mot après mot, reste sur ce qui est lu, puis s’en va', () => {
    const read = [{ x: 0, y: 0, w: 50, h: 20, s: 1, e: 1.4 }, { x: 60, y: 0, w: 50, h: 20, s: 1.4, e: 1.8 }, { x: 10, y: 24, w: 40, h: 20, s: 2, e: 2.4 }];
    expect(litAt(read, 0.9)).toEqual([]);
    expect(litAt(read, 1.2)).toEqual([{ x: 0, y: 0, w: 25, h: 20, a: 1, now: { x: 0, w: 25 } }].map((l) => expect.objectContaining({ x: l.x, a: 1 })));
    const two = litAt(read, 2.4); expect(two).toHaveLength(2); expect(two[0]).toEqual({ x: 0, y: 0, w: 110, h: 20, a: 1 }); expect(two[1].w).toBeCloseTo(40);
    expect(litAt(read, 3)[0].a).toBeLessThan(1); expect(litAt(read, 3.3)).toEqual([]); expect(litAt([], 1)).toEqual([]);
  });
  it('la couleur se voit sur le papier, et l’encre se lit à travers', () => {
    expect(lightOn('#FFE500')).toBe('#FFE500'); expect(lightOn('#ffe500', '#ffe860')).not.toBe('#ffe500');
    const red = lightOn('#c8161d'); expect(red).not.toBe('#c8161d'); expect(parseInt(red.slice(3, 5), 16)).toBeGreaterThan(110);
  });
  it('sait si ce plan contient la réplique, même coupée en deux', () => {
    const h = { pageId: 'p', said: 'La nuit tombe sur nous.', words: [{ t: 'NIGHT', x: 10, y: 20, w: 30, h: 10 }, { t: 'FALLS', x: 5, y: 32, w: 30, h: 10 }] };
    expect(heardAt(h, say('Il dit la nuit tombe sur nous', 0))).toEqual({ s: 0.6, e: 2.07 });
    expect(heardAt(h, say('nuit tombe sur nous', 5))!.s).toBe(5);
    expect(heardAt(h, say('Il marche dans la rue', 0))).toBeNull(); expect(heardAt(h, say('nous', 0))).toBeNull(); expect(heardAt(h, [])).toBeNull();
    const s = { pageId: 'p', match: { heard: h } } as unknown as Parameters<typeof heardBox>[0];
    expect(heardBox(s)).toEqual({ x: 5, y: 20, w: 35, h: 22 }); expect(heardBox({ ...s, pageId: 'q' })).toBeNull();
  });
  it('le plan qui montre la bulle reçoit ses mots, en secondes du plan', () => {
    const words = say('Il a dit la nuit tombe .', 0), heard = { pageId: 'p', said: 'La nuit tombe.', words: [{ t: 'NIGHT', x: 100, y: 100, w: 80, h: 30 }, { t: 'FALLS', x: 200, y: 100, w: 80, h: 30 }] };
    const base = newProject(), shot = { ...newShot(base, {}), id: 'a', pageId: 'p', layout: 'full' as const, rect: { x: 0, y: 0, w: 500, h: 500 }, duration: 4, diagram: undefined, match: { sentence: 'x', conf: 1, alts: [], source: 'local' as const, quote: true as const, heard } };
    const p: Project = { ...base, shots: [shot], audio: [{ id: 'v', kind: 'voice', mediaId: 'm', name: 'v', start: 0, offset: 0, duration: 4, gain: 1, words } as unknown as Project['audio'][number]] };
    const q = withReading(p).shots[0].read!;
    expect(q.map((w) => w.x)).toEqual([100, 200]); expect(q[0].s).toBeCloseTo(0.9); expect(q[1].e).toBeCloseTo(1.77);
    expect(withReading({ ...p, shots: [{ ...shot, match: { ...shot.match, heard: { ...heard, off: true } } }] }).shots[0].read).toBeUndefined();
    // the page is no longer there, or nothing is cited: nothing changes
    expect(withReading({ ...p, shots: [{ ...shot, pageId: 'z' }] }).shots[0].read).toBeUndefined(); expect(withReading(base)).toBe(base);
  });
});

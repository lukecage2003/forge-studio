import { describe, expect, it } from 'vitest';
import { compareEdits, examText, paperOf, type Paper } from '../src/engine/exam';
import type { Project, Shot } from '../src/types';

const R = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const shot = (id: string, pageId: string, rect: ReturnType<typeof R>, duration: number, first?: { pageId: string; rect: ReturnType<typeof R> }) => ({ id, pageId, rect, duration, transition: 'cut', match: { sentence: `Phrase ${id}.`, conf: 1, alts: [], source: 'local', ...(first ? { first } : {}) } }) as unknown as Shot;
const proj = (shots: Shot[], name = 'Essai') => ({ id: name, name, format: '9:16', fps: 30, shots, pages: [], audio: [], subtitles: [], fx: [], overlays: [] }) as unknown as Project;
const A = R(0, 0, 400, 300), B = R(0, 300, 400, 300);

describe('L’examen : la bonne case, comptée en secondes', () => {
  it('deux montages : la même case cadrée plus près compte comme la même', () => {
    const a = proj([shot('1', 'p1', A, 6), shot('2', 'p1', B, 3), shot('3', 'p2', A, 3)]), b = proj([shot('1', 'p1', R(100, 50, 200, 150), 6), shot('2', 'p1', A, 3), shot('3', 'p2', A, 3)]);
    const r = compareEdits(a, b); expect(r.share).toBeCloseTo(0.75, 1); expect(r.differs).toHaveLength(1); expect(r.differs[0].t).toBeCloseTo(6, 0); expect(r.differs[0].d).toBeCloseTo(3, 0);
    expect(compareEdits(a, a).share).toBe(1); expect(compareEdits(a, a).differs).toEqual([]);
  });
  it('une vidéo finie : le temps pendant lequel la case de Forge est restée, et les phrases corrigées', () => {
    const p = proj([shot('1', 'p1', A, 15, { pageId: 'p1', rect: A }), shot('2', 'p2', B, 5, { pageId: 'p1', rect: B }), shot('3', 'p1', A, 9)]);
    expect(paperOf(p, 'x')).toEqual({ p: 'Essai', name: 'Essai', at: 'x', all: 20, kept: 15, missed: ['Phrase 2.'] });
    expect(paperOf(proj([shot('1', 'p1', A, 9, { pageId: 'p1', rect: A })]))).toBeNull();
  });
  it('dit si c’est mieux qu’avant, sans rien inventer', () => {
    const x = (kept: number, missed: string[] = []): Paper => ({ p: 'p', name: 'N', at: '', all: 100, kept, missed });
    expect(examText([])).toMatch('Rien encore'); expect(examText([x(80)])).not.toMatch('précédentes');
    expect(examText([x(80), x(82), x(95, ['Il tombe.'])])).toMatch(/95 % du temps, mieux que les précédentes \(81 %\).*« Il tombe\. »/); expect(examText([x(80), x(82), x(82)])).toMatch('comme les précédentes');
  });
});

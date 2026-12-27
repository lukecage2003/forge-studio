import { describe, expect, it } from 'vitest';
import type { Rect, Word } from '../src/types';
import { faceAfter, REACT, turnAt } from '../src/engine/reaction';

const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h }), F = (x: number, y: number, w: number, h: number) => ({ ...R(x, y, w, h), s: 0.9, n: 1 });
const order = [R(0, 0, 1000, 500), R(0, 520, 480, 500), R(520, 520, 480, 500), R(0, 1040, 1000, 500)];
const strong = / (tombe|explose) /, words = (l: [string, number][]): Word[] => l.map(([w, s], i) => ({ w, s, e: (l[i + 1]?.[1] ?? s + 0.35) - 0.03 }));

describe('Celui qui l’entend', () => {
  it('le grand visage d’une autre case de la page, déjà lue ou la suivante, jamais plus loin', () => {
    const faces = [F(100, 600, 200, 240), F(650, 600, 200, 260), F(400, 1100, 220, 300)];
    expect(faceAfter({ faces }, order, order[0])).toEqual(order[1]);
    // the panel that comes right after is not shown twice in a row, and the one beyond would tell what comes next
    expect(faceAfter({ faces }, order, order[0], order[1])).toBeNull();
    expect(faceAfter({ faces }, order, order[1], order[3])).toEqual(order[2]);
    expect(faceAfter({ faces: [faces[2]] }, order, order[0])).toBeNull();
  });
  it('ni un petit visage, ni une foule, ni une case pleine de texte', () => {
    expect(faceAfter({ faces: [F(100, 600, 60, 70)] }, order, order[0])).toBeNull();
    expect(faceAfter({ faces: [F(20, 600, 120, 200), F(160, 600, 120, 190), F(300, 600, 120, 200)] }, order, order[0])).toBeNull();
    expect(faceAfter({ faces: [F(100, 600, 200, 240)], letters: [R(0, 520, 480, 260)] }, order, order[0])).toBeNull();
    expect(faceAfter({ faces: [] }, order, order[0])).toBeNull();
  });
  it('sur un mot, après ce qui frappe, et seulement s’il y a la place', () => {
    const w = words([['la', 10], ['tour', 10.2], ['tombe', 10.6], ['devant', 11.1], ['la', 11.6], ['foule', 11.8]]), t = turnAt(w, 10, 12.6, strong)!;
    expect(t).toBeCloseTo(11.55, 2); expect(12.6 - t).toBeGreaterThanOrEqual(REACT.least); expect(12.6 - t).toBeLessThanOrEqual(REACT.most);
    // the strong word is the last one: its picture stays
    expect(turnAt(words([['et', 10], ['alors', 10.4], ['la', 11], ['tour', 11.3], ['tombe', 11.8]]), 10, 12.4, strong)).toBeNull();
    expect(turnAt(w, 10, 11.5, strong)).toBeNull();
  });
});

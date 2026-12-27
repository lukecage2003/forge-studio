import { describe, expect, it } from 'vitest';
import { evenLight, findCorners, LETTERS, lettersOf, outlines, planeMap, smoothRing, withAccents, writeFont, type Glyph, type Grey, type Pt } from '../src/engine/myHand';

const grey = (w: number, h: number, f: (x: number, y: number) => number): Grey => { const v = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = f(x, y); return { v, w, h }; };
const area = (r: Pt[]) => r.reduce((n, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return n + x * b - a * y; }, 0) / 2;
const square = (ch: string, y0 = 0, y1 = 700, w = 300): Glyph => ({ ch, width: w + 60, rings: [[[30, y0], [30, y1], [30 + w, y1], [30 + w, y0], [30, y0 + 1], [30, y0 + 2]]] });

describe('Mon écriture : une feuille, une photo, une police', () => {
  it('suit le contour de l’encre, et un trou tourne dans l’autre sens', () => {
    const r = outlines(grey(60, 60, (x, y) => { const d = Math.hypot(x - 30, y - 30); return Math.min(1, Math.max(0, d < 15 ? (15 - d + 0.5 > 4 ? 1 : 0) : (d - 22))); }));
    expect(r).toHaveLength(2); const [a, b] = r.map(area).sort((x, y) => Math.abs(y) - Math.abs(x));
    expect(Math.sign(a)).toBe(-Math.sign(b)); expect(Math.abs(a)).toBeGreaterThan(1450); expect(Math.abs(a)).toBeLessThan(1700);
    expect(smoothRing(r[0]).length).toBeLessThan(r[0].length / 2);
  });
  it('retrouve la feuille par ses quatre carrés, même tournée, dans l’ombre', () => {
    const at: Pt[] = [[420, 80], [440, 520], [90, 540], [70, 60]], g = grey(520, 620, (x, y) => { const paper = 0.9 - 0.5 * (x / 520), k = at.findIndex(([u, v]) => Math.abs(x - u) < 11 && Math.abs(y - v) < 11); return paper * (k < 0 ? 1 : k === 0 && Math.abs(x - at[0][0]) < 5 && Math.abs(y - at[0][1]) < 5 ? 1 : 0.1); });
    const c = findCorners(evenLight(g))!; expect(c).not.toBeNull(); c.forEach((p, i) => { expect(Math.abs(p[0] - at[i][0])).toBeLessThan(2); expect(Math.abs(p[1] - at[i][1])).toBeLessThan(2); });
    expect(findCorners(grey(300, 300, () => 1))).toBeNull();
    const m = planeMap([[0, 0], [10, 0], [10, 10], [0, 10]], at); at.forEach((p, i) => { const q = m([0, 10, 10, 0][i], [0, 0, 10, 10][i]); expect(q[0]).toBeCloseTo(p[0]); expect(q[1]).toBeCloseTo(p[1]); });
  });
  it('lit chaque lettre à sa place ; une case vide n’est pas inventée', () => {
    // a bar from the top line to the base line in the cells of A and C
    const g = grey(1000, 1414, (x, y) => { const X = x * 2 - 100, Y = y * 2 - 300, i = Math.floor(X / 225), u = X - i * 225, v = Y / 212; return Y >= 0 && Y < 212 && (i === 0 || i === 2) && u > 100 && u < 130 && v > 0.24 && v < 0.7 ? 0 : 1; });
    const l = lettersOf(g); expect(l.map((x) => x.ch)).toEqual(['A', 'C']);
    const ys = l[0].rings[0].map((p) => p[1]); expect(Math.max(...ys)).toBeGreaterThan(670); expect(Math.max(...ys)).toBeLessThan(730); expect(Math.abs(Math.min(...ys))).toBeLessThan(30);
  });
  it('un accent écrit une fois se pose sur toutes ses lettres, au-dessus', () => {
    const all = withAccents([square('e', 0, 480), square('E'), square('´', 560, 700, 100), square('.', 0, 90, 60), square("'", 500, 700, 40)]), of = (c: string) => all.find((g) => g.ch === c);
    expect(of('é')!.rings).toHaveLength(2); expect(Math.min(...of('é')!.rings[1].map((p) => p[1]))).toBeGreaterThan(480); expect(Math.min(...of('É')!.rings[1].map((p) => p[1]))).toBeGreaterThan(700);
    expect(of('è')).toBeUndefined(); expect(of('…')!.rings).toHaveLength(3); expect(of('’')).toBeDefined();
  });
  it('écrit un fichier de police entier : tables rangées, sommes justes', () => {
    const f = writeFont([square('B'), square('A')]), d = new DataView(f.buffer), n = d.getUint16(4), sum = (o: number, l: number) => { let s = 0; for (let i = 0; i < l; i += 4) s = (s + d.getUint32(o + i)) >>> 0; return s; };
    expect(d.getUint32(0)).toBe(0x10000); expect(n).toBe(10); expect(sum(0, f.length)).toBe(0xb1b0afba);
    const tags = Array.from({ length: n }, (_, i) => String.fromCharCode(...f.subarray(12 + i * 16, 16 + i * 16))); expect(tags).toEqual([...tags].sort());
    tags.forEach((t, i) => { const o = d.getUint32(20 + i * 16), l = d.getUint32(24 + i * 16); expect(o % 4).toBe(0); expect(o + l).toBeLessThanOrEqual(f.length); if (t !== 'head') expect(sum(o, l + ((4 - (l % 4)) % 4))).toBe(d.getUint32(16 + i * 16)); });
    expect(new Set(LETTERS).size).toBe(LETTERS.length);
  });
});

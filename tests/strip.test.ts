import { describe, expect, it } from 'vitest';
import { bandsOf, COLS, isStrip, joinTalk, pagesOf, readRows, stripPanels, torn, type Rows } from '../src/engine/strip';

/** a strip drawn in rows: [rows, what] with « vide » (paper), « dessin » (from side to side) or « bulle » (a balloon on the paper) */
type What = 'vide' | 'noir' | 'dessin' | 'bulle';
function strip(parts: [number, What][], from = 0): Rows {
  const n = parts.reduce((s, [h]) => s + h, 0), d = new Uint8ClampedArray(n * COLS * 4); let y = 0;
  for (const [h, what] of parts) for (let k = 0; k < h; k++, y++) for (let x = 0; x < COLS; x++) {
    const v = what === 'noir' ? 8 : what === 'dessin' ? 40 + ((x * 7 + Math.floor((y + from) / 6) * 5) % 160) : what === 'bulle' && x > 60 && x < 100 && (x < 62 || x > 98 || k < 2 || k > h - 3 || (x + k) % 9 === 0) ? 0 : 255;
    d.set([v, v, v, 255], (y * COLS + x) * 4);
  }
  return readRows(d, n);
}
describe('a webtoon', () => {
  it('knows an empty row whatever its paper, and a drawn one', () => {
    const r = strip([[10, 'vide'], [10, 'dessin'], [10, 'noir'], [10, 'bulle']]);
    expect([...r.flat]).toEqual([...Array(10).fill(1), ...Array(10).fill(0), ...Array(10).fill(1), ...Array(10).fill(0)]);
    expect(r.from[35]).toBeGreaterThan(50); expect(r.to[35]).toBeLessThan(110);
  });
  it('is known by its tall pictures, by drawings that go on from one slice to the next, or by slices of all heights', () => {
    const whole = strip([[30, 'vide'], [400, 'dessin']]), cut = (h: number) => ({ w: 800, h, rows: strip([[h / 5, 'dessin']]) });
    expect(isStrip([{ w: 800, h: 12000, rows: whole }])).toBe(true);
    // the same drawing cut every 252 rows
    const slices = [0, 1, 2, 3].map((i) => ({ w: 800, h: 1260, rows: strip([[252, 'dessin']], i * 252) }));
    expect(torn(slices[0].rows, slices[1].rows)).toBe(true); expect(isStrip(slices)).toBe(true);
    expect(isStrip([cut(1200), cut(2000), cut(900), cut(1500), cut(1600)])).toBe(true);
  });
  it('is never a comic: pages of one format with their margins, a double page among them, a few loose pictures', () => {
    const page = (w = 1000, h = 1540) => ({ w, h, rows: strip([[6, 'vide'], [230, 'dessin'], [10, 'vide']]) });
    expect(isStrip([page(), page(), page(), page(), page()])).toBe(false);
    expect(isStrip([page(), page(), page(1000, 770), page(), page(), page(1000, 770)])).toBe(false);
    expect(isStrip([page(1000, 1500), page(700, 900)])).toBe(false);
  });
  it('is cut in the empty stretches, the widest first, never in a drawing, and nothing drawn is lost', () => {
    const parts: [number, What][] = [[40, 'vide'], [150, 'dessin'], [8, 'vide'], [60, 'dessin'], [90, 'vide'], [170, 'dessin'], [30, 'vide'], [120, 'dessin'], [12, 'vide'], [200, 'dessin'], [40, 'vide']], r = strip(parts), pages = pagesOf(r);
    for (let y = 0; y < r.n; y++) if (!r.flat[y]) expect(pages.filter(([a, b]) => y >= a && y < b).length, `row ${y}`).toBe(1);
    for (const [a, b] of pages) { expect(!a || r.flat[a] || r.flat[a - 1]).toBeTruthy(); expect(b === r.n || r.flat[b - 1] || r.flat[b]).toBeTruthy(); }
    expect(pages[0][1]).toBeLessThan(40 + 150 + 8 + 60 + 90); expect(pages[0][1]).toBeGreaterThanOrEqual(258);
  });
  it('cuts a drawing without end where the least is drawn', () => { const r = strip([[1400, 'dessin']]), pages = pagesOf(r); expect(pages.length).toBeGreaterThan(1); expect(pages[0][0]).toBe(0); expect(pages.at(-1)![1]).toBe(1400); pages.slice(1).forEach((p, i) => expect(p[0]).toBe(pages[i][1])); });
  it('keeps the balloons that float next to a drawing with it, and leaves those lost in the emptiness', () => {
    const band = (y0: number, y1: number, talk = false) => ({ y0, y1, x0: talk ? 60 : 0, x1: talk ? 100 : COLS, talk });
    expect(joinTalk([band(0, 20, true), band(40, 200), band(320, 340, true), band(420, 600), band(605, 630, true)])).toEqual([{ y0: 0, y1: 200, x0: 0, x1: COLS }, { y0: 420, y1: 630, x0: 0, x1: COLS }]);
    expect(bandsOf(strip([[10, 'vide'], [40, 'dessin'], [2, 'vide'], [40, 'dessin'], [20, 'vide'], [30, 'dessin']])).map((b) => [b.y0, b.y1])).toEqual([[10, 92], [112, 142]]);
  });
  it('gives the panels in page pixels, splits those that touch where the AI sees them, their balloon with the nearest', () => {
    const r = strip([[10, 'vide'], [100, 'dessin'], [30, 'vide'], [20, 'bulle'], [2, 'vide'], [120, 'dessin'], [10, 'vide']]), k = 5, box = (y: number, h: number, x = 0, w = 800) => ({ x, y: y * k, w, h: h * k, s: 0.9 });
    const [a, b, c] = stripPanels(r, 800, r.n * k, { panels: [box(10, 100), box(162, 60), box(222, 60)], bubbles: [box(140, 20, 300, 200)] });
    expect(a.y).toBeCloseTo(45, -1); expect(a.h).toBeCloseTo(510, -1); expect(b.y).toBeLessThanOrEqual(140 * k); expect(b.y + b.h).toBeLessThan(226 * k); expect(c.y).toBeGreaterThan(220 * k);
    expect(stripPanels(r, 800, r.n * k, null)).toHaveLength(2);
  });
});

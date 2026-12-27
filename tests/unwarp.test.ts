import { describe, expect, it } from 'vitest';
import { layFlat, sheetSize, smoothSheet, unwarpSize } from '../src/engine/unwarp';

const GW = 31, GH = 45;
/** where each place of the page lies in the photo, as the network answers it */
const grid = (f: (u: number, v: number) => [number, number]) => { const g = new Float32Array(2 * GW * GH); for (let k = 0; k < GW * GH; k++) { const [x, y] = f((k % GW) / (GW - 1) * 2 - 1, Math.floor(k / GW) / (GH - 1) * 2 - 1); g[k] = x; g[GW * GH + k] = y; } return g; };

describe('Une page photographiée, remise à plat', () => {
  it('la surface est lissée : les tremblements du réseau disparaissent, la courbe reste', () => {
    const clean = (u: number, v: number): [number, number] => [0.7 * u + 0.05 * v, 0.8 * v + 0.1 * (1 - u * u)], [a, b] = smoothSheet(grid((u, v) => { const [x, y] = clean(u, v), n = Math.sin(u * 40) * Math.cos(v * 37) * 0.01; return [x + n, y + n]; }));
    expect(a[1]).toBeCloseTo(0.7, 2); expect(a[2]).toBeCloseTo(0.05, 2); expect(b[2]).toBeCloseTo(0.8, 2); expect(b[3]).toBeCloseTo(-0.1, 2);
  });
  it('la page retrouve ses propres proportions, pas celles de la photo', () => {
    // a page of 600 × 900 in a wide photo of 1600 × 1200
    const s = sheetSize(smoothSheet(grid((u, v) => [(u * 600) / 1600, (v * 900) / 1200])), 1600, 1200); expect(s).toEqual({ w: 600, h: 900 });
  });
  it('les pixels viennent de la photo, rien d’autre', () => {
    const w = 40, h = 40, src = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src.set(x >= 10 && x < 30 && y >= 5 && y < 35 ? [200, x * 4, y * 4, 255] : [0, 0, 0, 255], (y * w + x) * 4);
    const r = layFlat(src, w, h, smoothSheet(grid((u, v) => [u * 0.4, v * 0.65]))); expect([r.w, r.h]).toEqual([16, 26]);
    for (let i = 0; i < r.out.length; i += 4) expect(r.out[i]).toBe(200);
    expect(r.out[4 * 15 + 1]).toBeGreaterThan(r.out[1]);
  });
  it('une photo de téléphone est réduite, une petite reste telle quelle', () => { expect(unwarpSize(3024, 4032)).toEqual({ w: 2100, h: 2800 }); expect(unwarpSize(800, 600)).toEqual({ w: 800, h: 600 }); });
});

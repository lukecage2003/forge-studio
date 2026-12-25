import { describe, it, expect } from 'vitest';
import { evalPath, glideTime, jerk, withArcs, type CamKey } from '../src/engine/camerapath';
import { zoomBetween } from '../src/vendor/d3-interpolate/zoom';

const page = { x: 0, y: 0, w: 2000, h: 3000 }, A = 9 / 16;
const keys: CamKey[] = [{ t: 0, cx: 400, cy: 600, vw: 620, ease: 'smooth' }, { t: 1, cx: 1500, cy: 2300, vw: 620, ease: 'smooth' }];

describe('glissement de caméra (van Wijk)', () => {
  it('part et arrive exactement sur les deux vues', () => {
    const z = zoomBetween(keys[0], keys[1]);
    for (const [t, k] of [[0, keys[0]], [1, keys[1]]] as const) { const v = z.at(t); expect(v.cx).toBeCloseTo(k.cx, 4); expect(v.cy).toBeCloseTo(k.cy, 4); expect(v.vw).toBeCloseTo(k.vw, 4); }
    const still = zoomBetween(keys[0], { ...keys[0], vw: 310 });
    expect(still.at(1).vw).toBeCloseTo(310, 4);
  });
  it('prend du recul en route, sans jamais sortir de la page', () => {
    const p = withArcs(keys, page, A);
    expect(p[0].arc).toBeGreaterThan(0);
    expect(evalPath(p, 0.5).vw).toBeGreaterThan(700);
    for (let t = 0; t <= 1; t += 0.02) { const v = evalPath(p, t); expect(v.cx - v.vw / 2).toBeGreaterThanOrEqual(-1.1); expect(v.cx + v.vw / 2).toBeLessThanOrEqual(2001.1); expect(v.cy - v.vw / A / 2).toBeGreaterThanOrEqual(-1.1); expect(v.cy + v.vw / A / 2).toBeLessThanOrEqual(3001.1); }
  });
  it('défile moins vite pour l’œil qu’en ligne droite, et sans à-coup', () => {
    const worst = (k: CamKey[]) => { let m = 0; for (let i = 1; i <= 60; i++) { const a = evalPath(k, (i - 1) / 60), b = evalPath(k, i / 60); m = Math.max(m, Math.hypot(b.cx - a.cx, b.cy - a.cy) / a.vw); } return m; };
    const p = withArcs(keys, page, A);
    expect(worst(p)).toBeLessThan(worst(keys) * 0.8);
    expect(jerk(p, 2, 3600)).toBeLessThan(jerk(keys, 2, 3600) * 1.6);
  });
  it('un petit déplacement reste droit ; la durée suit la distance, pas la taille du scan', () => {
    expect(withArcs([keys[0], { ...keys[0], t: 1, cx: 450 }], page, A)[0].arc).toBeUndefined();
    const big = glideTime(keys[0], keys[1]), double = glideTime({ cx: 800, cy: 1200, vw: 1240 }, { cx: 3000, cy: 4600, vw: 1240 });
    expect(double.good).toBeCloseTo(big.good, 4);
    expect(big.least).toBeLessThan(big.good);
  });
});

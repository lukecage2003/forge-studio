import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { cutPoints, nextCut, SHORTCUTS } from '../src/lib/shortcuts';
import { benchTrend, type BenchResult } from '../src/engine/bench';

describe('navigation de coupe en coupe', () => {
  const p = newProject();
  p.shots = [newShot(p, { duration: 2 }), newShot(p, { duration: 3 }), newShot(p, { duration: 1.5 })];
  const pts = cutPoints(p);
  it('liste le début, chaque coupe et la fin', () => { expect(pts).toEqual([0, 2, 5, 6.5]); });
  it('va à la coupe suivante ou précédente, et reste au bout', () => {
    expect(nextCut(pts, 0, 1)).toBe(2);
    expect(nextCut(pts, 2, 1)).toBe(5);
    expect(nextCut(pts, 4, -1)).toBe(2);
    expect(nextCut(pts, 2, -1)).toBe(0);
    expect(nextCut(pts, 6.5, 1)).toBe(6.5);
  });
  it('chaque raccourci de la fiche a une touche et un libellé unique', () => {
    expect(new Set(SHORTCUTS.map((s) => s.label)).size).toBe(SHORTCUTS.length);
    expect(SHORTCUTS.every((s) => s.keys.length > 0)).toBe(true);
  });
});

describe('évolution des performances', () => {
  const m = (frame1080: number, exportFactor: number | null) => ({ frame1080, exportFactor }) as BenchResult;
  it('ne dit rien avec une seule mesure', () => { expect(benchTrend([m(10, 1)])).toBeNull(); });
  it('compare la dernière mesure à la précédente', () => {
    const t = benchTrend([m(10, 1), m(12, 0.5)])!;
    expect(t.frame).toBeCloseTo(0.2);
    expect(t.exportF).toBeCloseTo(-0.5);
    expect(benchTrend([m(10, null), m(10, 1)])!.exportF).toBeNull();
  });
});

import { resolveTheme } from '../src/lib/theme';
describe('thème de l’interface', () => {
  it('suit le système en automatique, sinon le choix', () => {
    expect(resolveTheme('auto', true)).toBe('light');
    expect(resolveTheme('auto', false)).toBe('dark');
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('light', false)).toBe('light');
  });
});

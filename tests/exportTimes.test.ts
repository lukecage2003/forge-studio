import { describe, expect, it } from 'vitest';
import { stopwatch, timesText, totalOf, type ExportTimes } from '../src/engine/exportTimes';

const of = (s: Partial<ExportTimes['s']>, more: Partial<ExportTimes> = {}): ExportTimes => ({ at: '2026-01-01T00:00:00Z', film: 164, frames: 4920, W: 1080, H: 1920, fps: 30, codec: 'avc', hardware: true, s: { prepare: 0, sound: 0, draw: 0, encode: 0, check: 0, ...s }, ...more });

describe('where the time of an export goes', () => {
  it('every second goes to one step, and a pause to none', () => {
    let t = 0; const w = stopwatch(() => t);
    t = 2000; w.to('sound'); t = 5000; w.to('draw'); t = 9000; w.to('encode'); t = 10000; w.to(null); t = 70000; w.to('draw'); t = 71000;
    expect(w.read()).toEqual({ prepare: 2, sound: 3, draw: 5, encode: 1, check: 0 });
    t = 72000; expect(w.read().draw).toBe(6);
  });
  it('the drawing hidden in the encoding is told by a few witnesses', () => {
    let t = 0; const w = stopwatch(() => t);
    w.to('draw');
    // nine pictures whose drawing is put off, one that is really drawn before it is encoded
    for (let i = 0; i < 10; i++) { const told = i === 5; w.to('draw'); w.witness(told); t += told ? 90 : 1; w.to('encode'); t += told ? 10 : 99; w.to(null); w.witness(false); t += 500; }
    const s = w.read();
    expect(s.draw).toBeCloseTo(0.9, 5); expect(s.encode).toBeCloseTo(0.1, 5); expect(s.prepare).toBe(0);
  });
  it('told in one line, the longest step first, what counts for nothing left out', () => {
    const t = of({ prepare: 6, sound: 14, draw: 140, encode: 40, check: 0.4 });
    expect(totalOf(t)).toBeCloseTo(200.4, 5);
    expect(timesText(t)).toBe('2 min 44 de vidéo en 3 min 20 · dessin des images 70 %, encodage 20 %, son 7 %, préparation 3 % · 27 images par seconde · encodeur de la carte graphique');
    expect(timesText({ ...t, hardware: false })).toContain('encodeur du processeur');
  });
  it('an export that only joined the parts already drawn has no speed to tell', () => {
    expect(timesText(of({ encode: 2, prepare: 1 }, { frames: 0, film: 3700 }))).toBe('1 h 01 de vidéo en 3 s · encodage 67 %, préparation 33 % · encodeur de la carte graphique');
  });
});

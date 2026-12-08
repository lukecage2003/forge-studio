import { describe, expect, it } from 'vitest';
import { expandPauses, findHum, removeHum } from '../src/engine/voicepro';

const sr = 48000;
/** a voice-like signal: bursts of harmonics (130–1300 Hz) with pauses, plus optional hum and noise */
function take(hum: number | null, noise: number) {
  const x = new Float32Array(sr * 6);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr, on = Math.floor(t / 0.6) % 2 === 0;
    let v = 0;
    if (on) for (let h = 1; h <= 10; h++) v += (0.3 / h) * Math.sin(2 * Math.PI * 130 * h * t);
    if (hum) v += 0.01 * Math.sin(2 * Math.PI * hum * t) + 0.005 * Math.sin(2 * Math.PI * hum * 3 * t);
    x[i] = v + noise * rnd();
  }
  return x;
}
const rmsDb = (x: Float32Array, a: number, b: number) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return 10 * Math.log10(e / (b - a) + 1e-12); };

describe('voix enregistrée', () => {
  it('ronflement secteur trouvé (50 ou 60 Hz) et retiré ; jamais inventé sur une prise propre', () => {
    expect(findHum(take(50, 0.001), sr)).toBe(50);
    expect(findHum(take(60, 0.001), sr)).toBe(60);
    expect(findHum(take(null, 0.001), sr)).toBeNull();
    const x = take(50, 0.001), y = removeHum(x, sr).x;
    // in a pause (0.6–1.2 s) the hum is gone
    expect(rmsDb(y, sr * 0.7, sr * 1.1)).toBeLessThan(rmsDb(x, sr * 0.7, sr * 1.1) - 8); // hum gone; what is left is the filters' tail after an abrupt synthetic burst
  });
  it('l’expandeur baisse le bruit entre les mots sans toucher la voix', () => {
    const x = take(null, 0.003), y = expandPauses(x, sr, rmsDb(x, sr * 0.7, sr * 1.1));
    expect(rmsDb(y, sr * 0.75, sr * 1.1)).toBeLessThan(rmsDb(x, sr * 0.75, sr * 1.1) - 4);
    expect(Math.abs(rmsDb(y, sr * 0.1, sr * 0.5) - rmsDb(x, sr * 0.1, sr * 0.5))).toBeLessThan(0.5);
  });
});

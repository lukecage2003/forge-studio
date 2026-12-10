import { describe, it, expect } from 'vitest';
import { toneEq, filter, isLavalier, polishVoice } from '../src/engine/voicepro';

const sr = 48000;
const sine = (f: number, s = 1) => { const x = new Float32Array(sr * s); for (let i = 0; i < x.length; i++) x[i] = 0.1 * Math.sin((2 * Math.PI * f * i) / sr); return x; };
const rmsDb = (x: Float32Array) => { let e = 0; const a = Math.floor(x.length / 2); for (let i = a; i < x.length; i++) e += x[i] * x[i]; return 10 * Math.log10(e / (x.length - a)); };
const gain = (f: number, mic: 'studio' | 'lav') => { let x = sine(f); for (const q of toneEq(sr, mic)) x = filter(x, q); return rmsDb(x) - rmsDb(sine(f)); };

describe('micro-cravate (DJI Mic 2)', () => {
  it('reconnaît les micros-cravates par leur nom, pas les autres', () => {
    for (const n of ['DJI MIC 2', 'Microphone (DJI Mic 2 RX)', 'Wireless GO II RX', 'RØDE Wireless PRO', 'Hollyland Lark M2', 'Saramonic Blink 500']) expect(isLavalier(n), n).toBe(true);
    for (const n of ['MacBook Pro Microphone', 'Microphone (Realtek(R) Audio)', 'Shure MV7', 'Blue Yeti']) expect(isLavalier(n), n).toBe(false);
  });
  it('égalisation cravate : poitrine creusée, présence et corps rendus (mesuré sur des sinus)', () => {
    const g = (f: number) => +gain(f, 'lav').toFixed(1);
    expect(g(800)).toBeLessThan(-1.8);     // chest resonance
    expect(g(4500)).toBeGreaterThan(3.2);  // presence missing off-axis
    expect(gain(120, 'lav')).toBeGreaterThan(gain(120, 'studio') + 1.2); // radio body the chest mic lacks
    expect(g(30)).toBeLessThan(-15);       // rumble gone
    // more presence than the studio EQ, where a mic in front of the mouth already has it
    expect(gain(4500, 'lav')).toBeGreaterThan(gain(4500, 'studio') + 1);
  });
  it('la chaîne radio en cravate ne sature jamais (plafond −1 dBFS)', () => {
    const x = sine(220, 2).map((v, i) => v * 9 * (1 + Math.sin(i / 3000)));
    const { channels } = polishVoice([x], sr, 'radio', 'lav');
    let peak = 0; for (const v of channels[0]) peak = Math.max(peak, Math.abs(v));
    expect(20 * Math.log10(peak)).toBeLessThanOrEqual(-0.99);
  });
});

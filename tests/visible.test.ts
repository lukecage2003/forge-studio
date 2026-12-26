import { describe, expect, it } from 'vitest';
import { visibleSpan } from '../src/lib/visible';
import { passagesOf } from '../src/engine/capPlace';

describe('the timeline of a long video', () => {
  it('always covers the screen and a screen on each side, wherever it is scrolled', () => {
    for (const screen of [320, 900, 1500, 3800]) for (let x = 0; x < 200_000; x += 777) { const [a, b] = visibleSpan(x, screen); expect(a).toBeLessThanOrEqual(x - screen / 2); expect(b).toBeGreaterThanOrEqual(x + screen * 1.5); expect(b - a).toBeLessThanOrEqual(Math.max(1400, screen * 3.5)); }
  });
  it('moves by steps: a little scrolling draws nothing again', () => { expect(visibleSpan(1000, 1500)).toEqual(visibleSpan(1400, 1500)); });
});

describe('the captions of a long video', () => {
  const shots = Array.from({ length: 1500 }, (_, i) => i * 2.3), caps = Array.from({ length: 2800 }, (_, i) => i * 1.23);
  it('a short edit is solved whole, a long one by passages that begin on a new shot', () => {
    expect(passagesOf(caps.slice(0, 600), shots)).toEqual([0]); expect(passagesOf([], shots)).toEqual([]);
    const p = passagesOf(caps, shots); expect(p.length).toBeGreaterThan(30);
    p.forEach((a, k) => { const b = p[k + 1] ?? caps.length; if (k < p.length - 1) expect(b - a).toBeGreaterThanOrEqual(60); expect(b - a).toBeLessThanOrEqual(180); if (a) expect(shots.some((x) => x > caps[a - 1] && x <= caps[a] + 1e-6)).toBe(true); });
  });
  it('no shot change for a long time: cut all the same', () => { expect(passagesOf(caps, [0]).every((a, i, l) => !i || a - l[i - 1] <= 180)).toBe(true); });
});

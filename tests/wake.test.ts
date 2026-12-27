import { describe, expect, it } from 'vitest';
import { awake, sleepers, WAKE_TIME, wakings } from '../src/engine/wake';

const panels = [0, 1, 2, 3].map((i) => ({ x: 20, y: 20 + i * 400, w: 960, h: 380 })), page = { panels, width: 1000, height: 1620 };
/** a camera that goes down the page in 8 s */
const down = (t: number) => ({ cx: 500, cy: 210 + Math.min(1, t / 8) * 1200, vw: 1000, vh: 560 });

describe('la page qui s’éveille', () => {
  it('chaque case s’éveille quand la caméra arrive, dans l’ordre, et la première est déjà là', () => {
    const l = wakings(panels, down, 9); expect(awake(l[0], 0.3)).toBe(1); for (let i = 1; i < 4; i++) { expect(l[i].at).toBeGreaterThan(l[i - 1].at); expect(awake(l[i], l[i].at)).toBe(0); expect(awake(l[i], l[i].at + WAKE_TIME)).toBe(1); }
    // the light comes from where the camera comes from: from above
    expect(l[2].dy).toBeCloseTo(-1); expect(l[2].at).toBeLessThan(8);
  });
  it('ce que la caméra ne regarde jamais reste endormi', () => { const l = wakings(panels, () => ({ cx: 500, cy: 210, vw: 1000, vh: 560 }), 5); expect(awake(l[0], 1)).toBe(1); expect(awake(l[3], 5)).toBe(0); });
  it('il faut une vraie page : trois cases au moins, pas une seule grande image', () => {
    const all = { x: 0, y: 0, w: 1000, h: 1620 }; expect(sleepers(page, all)).toHaveLength(4); expect(sleepers({ ...page, panels: [all] }, all)).toEqual([]); expect(sleepers({ ...page, panels: panels.slice(0, 2) }, all)).toEqual([]); expect(sleepers(page, { x: 0, y: 0, w: 1000, h: 500 })).toEqual([]);
  });
});

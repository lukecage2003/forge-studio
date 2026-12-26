import { describe, expect, it } from 'vitest';
import { exportKey, foundOn, oddParts, partsOf, withFound } from '../src/engine/exportParts';
import { newProject } from '../src/store';
import type { Page, Project } from '../src/types';

const o = { quality: 'high', fps: 30, scale: 1, codec: 'avc', burn: true };
describe('export qui reprend', () => {
  it('les morceaux couvrent toutes les images, une seule fois, dans l’ordre', () => {
    for (const fps of [24, 25, 30, 60]) for (const frames of [1, 29, 150, 151, 179, 180, 300, 1799, 5400]) {
      const p = partsOf(frames, fps);
      expect(p[0][0]).toBe(0); expect(p.at(-1)![1]).toBe(frames);
      p.forEach(([a, b], i) => { expect(b).toBeGreaterThan(a); if (i) expect(a).toBe(p[i - 1][1]); if (p.length > 1) expect(b - a).toBeGreaterThanOrEqual(fps); });
    }
  });
  it('même projet relu du disque : même export ; un réglage, une case ou une version de Forge de plus : un autre', async () => {
    const p = { ...newProject(), accent: '#ff0000' }, k = await exportKey(p, o, 'a');
    const back = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(p).reverse())));
    expect(await exportKey(back, o, 'a')).toBe(k);
    for (const x of [exportKey({ ...p, accent: '#ff0001' }, o, 'a'), exportKey(p, { ...o, fps: 60 }, 'a'), exportKey(p, { ...o, burn: false }, 'a'), exportKey(p, o, 'b')]) expect(await x).not.toBe(k);
  });
  it('un visage trouvé en arrière-plan pendant l’export ne fait pas tout recommencer, et la suite garde les repères du début', async () => {
    const page = { id: 'a', name: 'a', mediaId: 'm', width: 100, height: 150, letters: [{ x: 1, y: 2, w: 3, h: 4 }] } as Page;
    const p: Project = { ...newProject(), pages: [page] }, start = foundOn(p);
    const later: Project = { ...p, pages: [{ ...page, faces: [{ x: 5, y: 5, w: 9, h: 9, s: 1, n: 1 }], letters: [], kind: 'story' }] };
    expect(await exportKey(later, o, 'a')).toBe(await exportKey(p, o, 'a'));
    const g = withFound(later, JSON.parse(JSON.stringify(start))).pages[0];
    expect(g.faces).toBeUndefined(); expect(g.kind).toBeUndefined(); expect(g.letters).toEqual(page.letters);
    expect(await exportKey({ ...p, pages: [{ ...page, hide: [{ x: 0, y: 0, w: 9, h: 9 }] }] }, o, 'a')).not.toBe(await exportKey(p, o, 'a'));
  });
});

describe('un morceau qui ne se raccorde pas aux autres', () => {
  it('seul celui-là est à refaire, jamais tout le film', () => {
    expect(oddParts(['a', 'a', 'b', 'a', null])).toEqual([2, 4]);
    expect(oddParts(['b', 'a', 'a'])).toEqual([0]); // the first one can be the odd one
    expect(oddParts(['a', 'a', 'a'])).toEqual([]);
    expect(oddParts([null])).toEqual([0]);
  });
  it('un encodeur changé depuis l’arrêt : tout ce qui vient de l’ancien', () => {
    expect(oddParts(['a', 'a', 'a', 'b'], 'b')).toEqual([0, 1, 2]);
  });
});

import type { Diagram } from '../../types';

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tokens = (s: string) => plain(s).match(/[a-z0-9]+/g)?.filter((w) => w.length > 2 || /\d/.test(w)) ?? [];

/**
 * When the voice names each element: the first word of its name (or of its
 * detail) heard during the scene, in order. An element never named arrives
 * just after the one before it, and is counted so the user knows.
 */
export function timesFromVoice(d: Diagram, words: { w: string; s: number }[], start: number, dur: number): { at: number[]; heard: number } {
  const said = words.filter((w) => w.s >= start - 0.05 && w.s < start + dur).map((w) => ({ t: w.s - start, k: tokens(w.w) }));
  let from = 0, heard = 0, last = 0.1;
  const at = d.items.map((it) => {
    const want = tokens(it.label).length ? tokens(it.label) : tokens(it.sub ?? '');
    const near = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
    const i = said.findIndex((x, k) => k >= from && x.k.some((q) => want.some((w) => near(q, w))));
    if (i >= 0) { from = i + 1; heard++; last = Math.max(last, said[i].t - 0.12); } else last += 0.35;
    // the element is there when its name is heard, and always before the last second
    return (last = Math.max(0.05, Math.min(last, Math.max(0.05, dur - 1))));
  });
  return { at, heard };
}

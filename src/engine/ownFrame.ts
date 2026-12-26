import type { Rect } from '../types';

/** how far into the panel its own line is looked for, and how much of the neighbour may stand before the paper (share of the side) */
const DEEP = 0.12, NEIGHBOUR = 0.05;
/**
 * share of a line that must be paper to be the gutter, then black to be the panel's line: a balloon may cross the first;
 * a figure bursting out of its panel hides half of it, and only a line drawn from one side to the other is believed then
 */
const SURE = [[0.75, 0.6], [0.45, 0.95]] as const;

/** where the panel starts, from an edge inwards: past the paper when the panel's black line follows it, 0 otherwise */
export function frameStart(paper: number[], black: number[], n = paper.length): number {
  const deep = Math.floor(n * DEEP), thin = Math.max(3, Math.round(n * 0.004));
  for (const [gutter, line] of SURE) {
    for (let i = 0; i <= n * NEIGHBOUR; i++) {
      if (paper[i] < gutter) continue;
      let j = i;
      while (j < paper.length && paper[j] >= gutter) j++;
      if (j > deep) break;
      if (j - i >= thin && black.slice(j, j + 8).some((b) => b >= line)) return j;
      i = j;
    }
  }
  return 0;
}

/**
 * A detected panel may be too large: the gutter, or even the edge of the panel next to it, stays inside. White paper
 * followed by a black line running along the whole side is that gutter: the panel starts at its line. Nothing drawn is
 * lost, and a panel without a line, or whose drawing starts at once, is left as it was found.
 */
export function insideFrames(img: CanvasImageSource, width: number, height: number, rects: Rect[]): Rect[] {
  const k = Math.min(1, 1600 / Math.max(width, height)), W = Math.round(width * k), H = Math.round(height * k);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return rects;
  g.drawImage(img, 0, 0, W, H);
  return rects.map((r) => {
    const x = Math.max(0, Math.round(r.x * k)), y = Math.max(0, Math.round(r.y * k)), w = Math.min(W - x, Math.round(r.w * k)), h = Math.min(H - y, Math.round(r.h * k));
    if (w < 40 || h < 40) return r;
    const d = g.getImageData(x, y, w, h).data;
    const line = (count: number, at: (i: number) => number) => {
      let p = 0, b = 0;
      for (let i = 0; i < count; i++) { const q = at(i) * 4, lo = Math.min(d[q], d[q + 1], d[q + 2]), hi = Math.max(d[q], d[q + 1], d[q + 2]); if (lo > 205) p++; else if (hi < 90) b++; }
      return [p / count, b / count];
    };
    const side = (n: number, count: number, at: (depth: number, i: number) => number) => {
      const lines = Array.from({ length: Math.ceil(n * DEEP) + 10 }, (_, q) => line(count, (i) => at(Math.min(n - 1, q), i)));
      return Math.round(frameStart(lines.map((l) => l[0]), lines.map((l) => l[1]), n) / k);
    };
    const left = side(w, h, (q, i) => i * w + q), right = side(w, h, (q, i) => i * w + w - 1 - q);
    const top = side(h, w, (q, i) => q * w + i), bottom = side(h, w, (q, i) => (h - 1 - q) * w + i);
    return left || right || top || bottom ? { x: r.x + left, y: r.y + top, w: r.w - left - right, h: r.h - top - bottom } : r;
  });
}

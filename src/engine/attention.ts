/**
 * ATTENTION — the part of a panel the camera should show when it cannot show all of it.
 *
 * After smartcrop.js (https://github.com/jwagner/smartcrop.js, Jonas Wagner, MIT, listed in public/licences.txt):
 * every possible frame of the right shape is scored by what it holds (ink detail, vivid colour, skin), what it
 * leaves out counts against it, and a subject cut by the edge costs. Rewritten for comics: a flat balloon is no
 * subject, a frame is marked down for the lettering it would cut, and what counts is what stands out from its
 * surroundings. Measured on 42 wide panels without a face found, subject noted by hand: the frame falls on it
 * 30 times, 23 with the centre of the finest detail used before (as often as the middle of the panel).
 * Pure: pixels in, a point out.
 */
import type { Rect } from '../types';

export interface Look { w: number; h: number; /** how much each pixel holds the eye, 0..~2 */ v: Float32Array }

/** what holds the eye in a small picture (RGBA) */
export function lookOf(d: ArrayLike<number>, w: number, h: number): Look {
  const v = new Float32Array(w * h), L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    if (L[i] > 236) continue; // paper and balloons
    const edge = Math.min(1, Math.abs(4 * L[i] - L[i - w] - L[i + w] - L[i - 1] - L[i + 1]) / 200);
    const top = Math.max(r, g, b), c = top - Math.min(r, g, b), sat = top ? c / top : 0;
    // skin as smartcrop sees it: the direction of the colour, whatever the light
    const m = Math.hypot(r, g, b) || 1, off = Math.hypot(r / m - 0.78, g / m - 0.57, b / m - 0.44), skin = 1 - off;
    const isSkin = skin > 0.86 && L[i] > 50 && L[i] < 242 ? (skin - 0.86) / 0.14 : 0;
    v[i] = edge * 0.6 + isSkin * (edge + 0.12) * 1.6 + (sat > 0.45 && L[i] > 20 && L[i] < 230 ? ((sat - 0.45) / 0.55) * (edge + 0.15) * 0.5 : 0);
  }
  // what stands out from what surrounds it, not what is only finely drawn: leaves, walls and rain are detail everywhere
  const near = blurred(d, w, h, Math.max(1, Math.round(Math.min(w, h) * 0.06))), far = blurred(d, w, h, Math.round(Math.max(w, h) * 0.4));
  for (let i = 0; i < w * h; i++) {
    const diff = Math.hypot(near[i * 3] - far[i * 3], near[i * 3 + 1] - far[i * 3 + 1], near[i * 3 + 2] - far[i * 3 + 2]) / 140;
    v[i] = v[i] * (0.2 + Math.min(1.5, diff)) + (v[i] ? 0.1 * Math.min(1, diff) : 0);
  }
  return { w, h, v };
}
/** the same map as a summed table, smoothed and set on 0..1 (1 = as strong as the strongest tenth): any box is read in four lookups */
export function holdTable(l: Look, pageW: number): { w: number; h: number; k: number; sum: Float64Array } {
  const { w, h, v } = l, r = Math.max(1, Math.round(Math.min(w, h) * 0.05)), s = w + 1, raw = new Float64Array(s * (h + 1)), sum = new Float64Array(s * (h + 1)), soft = new Float32Array(w * h);
  const table = (out: Float64Array, f: (i: number) => number) => { for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += f(y * w + x); out[(y + 1) * s + x + 1] = out[y * s + x + 1] + row; } } };
  table(raw, (i) => v[i]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    soft[y * w + x] = (raw[y1 * s + x1] - raw[y0 * s + x1] - raw[y1 * s + x0] + raw[y0 * s + x0]) / ((x1 - x0) * (y1 - y0));
  }
  const top = Math.max(0.02, Float32Array.from(soft).sort()[Math.floor(w * h * 0.9)]);
  table(sum, (i) => Math.min(1, soft[i] / top));
  return { w, h, k: w / pageW, sum };
}
/** the colours averaged on a square of side 2r+1 (one summed table) */
function blurred(d: ArrayLike<number>, w: number, h: number, r: number): Float32Array {
  const out = new Float32Array(w * h * 3), sum = new Float64Array((w + 1) * (h + 1));
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += d[(y * w + x) * 4 + c]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      out[(y * w + x) * 3 + c] = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** how much a pixel counts in a frame: best a little off the centre (thirds), worst on its edge */
function weight(px: number, py: number): number {
  const ax = Math.abs(0.5 - px) * 2, ay = Math.abs(0.5 - py) * 2;
  const dx = Math.max(ax - 0.6, 0), dy = Math.max(ay - 0.6, 0), edge = (dx * dx + dy * dy) * -8;
  const third = (t: number) => { const q = ((((t - 1 / 3 + 1) % 2) * 0.5 - 0.5) * 16); return Math.max(1 - q * q, 0); };
  let s = 1.41 - Math.hypot(ax, ay);
  s += Math.max(0, s + edge + 0.5) * 0.4 * (third(ax) + third(ay));
  return s + edge;
}

/**
 * the best frame of shape `aspect` inside the picture; `words`: the lettering (0..1 of the picture), better left whole or out.
 * Null when nothing stands out (a flat sky): the middle is as good as anywhere.
 */
export function bestFrame(l: Look, aspect: number, words: Rect[] = []): { x: number; y: number; w: number; h: number; gain: number } | null {
  const { w, h, v } = l, cw = Math.min(w, h * aspect), ch = cw / aspect;
  const total = v.reduce((a, b) => a + b, 0);
  if (total < w * h * 0.01) return null;
  const score = (x0: number, y0: number) => {
    let s = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const a = v[y * w + x];
      if (a) s += a * (x < x0 || x >= x0 + cw || y < y0 || y >= y0 + ch ? -0.5 : weight((x - x0) / cw, (y - y0) / ch));
    }
    s = (s * 4) / total;
    // an artist puts the subject towards the middle, rarely against the frame
    s -= (((x0 + cw / 2) / w - 0.5) ** 2 + ((y0 + ch / 2) / h - 0.5) ** 2) * 4;
    // lettering cut in two by the frame
    for (const r of words) {
      const a = Math.max(0, Math.min(x0 + cw, (r.x + r.w) * w) - Math.max(x0, r.x * w)) * Math.max(0, Math.min(y0 + ch, (r.y + r.h) * h) - Math.max(y0, r.y * h)) / Math.max(1, r.w * w * r.h * h);
      s -= 0.35 * Math.min(1, 4 * a * (1 - a)) + 0.12 * a;
    }
    return s;
  };
  const sx = w - cw, sy = h - ch, nx = sx < 1 ? 0 : Math.min(16, Math.ceil(sx / 2)), ny = sy < 1 ? 0 : Math.min(16, Math.ceil(sy / 2));
  let best = { x: sx / 2, y: sy / 2, s: score(sx / 2, sy / 2) };
  const middle = best.s;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = nx ? (sx * i) / nx : 0, y = ny ? (sy * j) / ny : 0, s = score(x, y);
    if (s > best.s + 1e-9) best = { x, y, s };
  }
  return { x: best.x / w, y: best.y / h, w: cw / w, h: ch / h, gain: best.s - middle };
}

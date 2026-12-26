/**
 * THE PICTURE OF THE FINISHED FILE — looked at the way a careful editor would before posting. Written for Forge after
 *  · EA IRIS (Electronic Arts, BSD 3-Clause): flashes that can hurt photosensitive viewers (WCAG 2.3.1);
 *  · obartra/ssim (Oscar Bartra, MIT): does the encoded picture look like the one that was drawn;
 *  · PySceneDetect (Brandon Castellano, BSD 3-Clause): stretches where nothing moves;
 *  · Katna (KeplerLab, MIT): the sharpest picture around a moment, for the cover.
 * Pure functions on RGBA pixels: tested without a browser.
 */
type Px = Uint8ClampedArray | Uint8Array;

/* ------------------------------------------------------------------ flashes */

const LIN = Float32Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
/** relative luminance and redness of each pixel */
function light(px: Px): { l: Float32Array; r: Float32Array } {
  const n = px.length / 4, l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const R = LIN[px[i * 4]], G = LIN[px[i * 4 + 1]], B = LIN[px[i * 4 + 2]], sum = R + G + B;
    l[i] = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    r[i] = sum > 0 && R / sum >= 0.8 ? Math.max(0, R - G - B) : 0;
  }
  return { l, r };
}
/** mean light of each tile of 4 × 4 pixels */
function tiles(v: Float32Array, w: number): Float32Array {
  const h = v.length / w, tw = Math.ceil(w / 4), sum = new Float32Array(tw * Math.ceil(h / 4)), n = new Float32Array(sum.length);
  for (let i = 0; i < v.length; i++) { const k = (Math.floor(i / w) >> 2) * tw + ((i % w) >> 2); sum[k] += v[i]; n[k]++; }
  return sum.map((x, k) => x / n[k]);
}
/** what is kept of an image to look for flashes: the light of each of its tiles (a small picture of an hour-long film weighs ten times more) */
export interface Glance { l: Float32Array; r: Float32Array }
export function glance(px: Px, width = 32): Glance { const v = light(px); return { l: tiles(v.l, width), r: tiles(v.r, width) }; }
export interface Flashes { /** moments with more than three flashes in one second */ at: number[]; /** most flashes seen in one second */ most: number }
/**
 * A flash = the light of a place goes up then down (or the reverse) by a tenth, the darker side not bright itself; it counts
 * when a quarter of the screen does it within the same second. Followed place by place: a drawing that slides fast under the
 * camera lights and darkens the screen at every image too, but never the same places again and again.
 */
export function flashes(frames: ({ t: number } & ({ px: Px } | Glance))[], width = 32): Flashes {
  const turns: { l: number[][]; r: number[][] } = { l: [], r: [] };
  const state = { l: [] as { dir: number; lo: number; hi: number }[], r: [] as { dir: number; lo: number; hi: number }[] };
  const seen = frames.map((f) => {
    const v = 'px' in f ? glance(f.px, width) : f;
    for (const [pick, step] of [['l', 0.1], ['r', 0.06]] as const) v[pick].forEach((x, k) => {
      const s = (state[pick][k] ??= { dir: 0, lo: x, hi: x }), t = (turns[pick][k] ??= []);
      s.lo = Math.min(s.lo, x); s.hi = Math.max(s.hi, x);
      const dark = pick === 'r' || s.lo < 0.8;
      if (dark && s.dir <= 0 && x - s.lo >= step) { t.push(f.t); s.dir = 1; s.lo = s.hi = x; }
      else if (dark && s.dir >= 0 && s.hi - x >= step) { t.push(f.t); s.dir = -1; s.lo = s.hi = x; }
      else if (s.dir > 0) s.lo = x; else if (s.dir < 0) s.hi = x;
    });
    return f.t;
  });
  let most = 0; const at: number[] = [];
  for (const all of [turns.l, turns.r]) {
    const need = Math.ceil(all.length / 4), from = all.map(() => 0), to = all.map(() => 0);
    for (const now of seen) {
      const n = all.map((t, k) => { while (to[k] < t.length && t[to[k]] <= now) to[k]++; while (from[k] < to[k] && t[from[k]] <= now - 1) from[k]++; return Math.floor((to[k] - from[k]) / 2); });
      const wide = [...n].sort((a, b) => b - a)[need - 1] ?? 0;
      most = Math.max(most, wide);
      if (wide > 3) { const t = Math.min(...all.flatMap((x, k) => (n[k] >= wide ? [x[from[k]]] : []))); if (!at.some((x) => Math.abs(x - t) < 1)) at.push(t); }
    }
  }
  return { at: at.sort((a, b) => a - b), most };
}
/** the only stretches worth looking at image by image: many cuts or flashes close together */
export function restless(events: number[], total: number): (t: number) => boolean {
  const e = [...events].sort((a, b) => a - b), spans: [number, number][] = [];
  for (let i = 0; i + 2 < e.length; i++) if (e[i + 2] - e[i] <= 1) {
    const s = Math.max(0, e[i] - 0.3), x = Math.min(total, e[i + 2] + 0.7), last = spans[spans.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], x); else spans.push([s, x]);
  }
  return (t) => spans.some(([s, x]) => t >= s && t <= x);
}

/* ------------------------------------------------------------------ same picture? */

const grey = (px: Px) => { const g = new Float32Array(px.length / 4); for (let i = 0; i < g.length; i++) g[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]; return g; };
/** structural similarity of two pictures of the same size, 1 = identical (windows of 8 × 8, half overlapping) */
export function ssim(a: Px, b: Px, w: number, h: number): number {
  const x = grey(a), y = grey(b), C1 = 6.5025, C2 = 58.5225;
  let s = 0, n = 0;
  for (let oy = 0; oy + 8 <= h; oy += 4) for (let ox = 0; ox + 8 <= w; ox += 4) {
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const k = (oy + j) * w + ox + i, p = x[k], q = y[k]; mx += p; my += q; xx += p * p; yy += q * q; xy += p * q; }
    mx /= 64; my /= 64;
    const vx = xx / 64 - mx * mx, vy = yy / 64 - my * my, c = xy / 64 - mx * my;
    s += ((2 * mx * my + C1) * (2 * c + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2)); n++;
  }
  return n ? s / n : 1;
}

/* ------------------------------------------------------------------ frozen, sharp */

/** mean difference of two small pictures, 0..255 */
export const differ = (a: Px, b: Px) => { let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 !== 3) s += Math.abs(a[i] - b[i]); return s / (a.length * 0.75); };
/** stretches of `min` seconds or more where the picture does not move at all */
export function frozenRuns(steps: { t: number; diff: number }[], step: number, min = 4): { s: number; e: number }[] {
  const out: { s: number; e: number }[] = []; let start: number | null = null;
  const end = (t: number) => { if (start != null && t - start >= min) out.push({ s: start, e: t }); start = null; };
  for (const x of steps) if (x.diff < 0.12) start ??= x.t - step; else end(x.t - step);
  if (steps.length) end(steps[steps.length - 1].t);
  return out;
}
/** how sharp a picture is (energy of its edges), lowered when it is nearly black or nearly white */
export function sharpness(px: Px, w: number, h: number): number {
  const g = grey(px); let s = 0, mean = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x, v = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w]; s += v * v; }
  for (const v of g) mean += v;
  mean /= g.length;
  return Math.sqrt(s / ((w - 2) * (h - 2))) * Math.max(0, Math.min(1, Math.min(mean - 12, 246 - mean) / 24));
}

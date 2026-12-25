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
/** mean change of the quarter of the screen that changes most, in the direction that dominates */
function swing(a: Float32Array, b: Float32Array): number {
  const n = a.length, need = Math.ceil(n / 4), up: number[] = [], down: number[] = [];
  for (let i = 0; i < n; i++) { const d = b[i] - a[i]; if (d > 0.004) up.push(d); else if (d < -0.004) down.push(-d); }
  const top = (x: number[]) => (x.length < need ? 0 : x.sort((p, q) => q - p).slice(0, need).reduce((s, v) => s + v, 0) / need);
  const u = top(up), v = top(down);
  return u >= v ? u : -v;
}
export interface Flashes { /** moments with more than three flashes in one second */ at: number[]; /** most flashes seen in one second */ most: number }
/** a flash = the light goes up then down (or the reverse) by a tenth on a quarter of the screen, the darker side not bright itself */
export function flashes(frames: { t: number; px: Px }[]): Flashes {
  const turns = (pick: 'l' | 'r', step: number) => {
    const out: number[] = [];
    let acc = 0, level = 0, low = 1, prev: Float32Array | null = null, done = false;
    for (const f of frames) {
      const cur = light(f.px)[pick];
      if (prev) {
        const d = swing(prev, cur), mean = cur.reduce((s, v) => s + v, 0) / cur.length;
        if (d && Math.sign(d) !== Math.sign(acc)) { acc = 0; low = Math.min(level, mean); done = false; }
        acc += d; low = Math.min(low, mean);
        if (!done && Math.abs(acc) >= step && (pick === 'r' || low < 0.8)) { out.push(f.t); done = true; }
        level = mean;
      } else level = cur.reduce((s, v) => s + v, 0) / cur.length;
      prev = cur;
    }
    return out;
  };
  let most = 0; const at: number[] = [];
  for (const t of [turns('l', 0.1), turns('r', 0.06)]) for (let i = 0; i < t.length; i++) {
    let j = i; while (j + 1 < t.length && t[j + 1] - t[i] < 1) j++;
    const n = Math.floor((j - i + 1) / 2);
    most = Math.max(most, n);
    if (n > 3 && (!at.length || t[i] - at[at.length - 1] >= 1)) at.push(t[i]);
  }
  return { at, most };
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

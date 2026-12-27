/**
 * THE PANEL COMES ALIVE — a motion comic made from the drawing itself. The hair and the cape float, the figure breathes
 * in front of its scenery, the light behind it shimmers, the eyes light up on a strong word, and the shadow of whoever
 * comes next climbs on the face. Forge cuts the drawing in three layers (scenery, figure, what floats), redraws only
 * what they hid (engine/lama), and moves the pixels of the artist: nothing is invented, no picture is generated.
 * Everything here but the preparation is a pure function of the shot and the time: preview = export.
 */
import type { Rect } from '../types';

export interface AliveEye { /** middle and half size: shares of the panel, then shares of its short side */ x: number; y: number; rx: number; ry: number }
export interface AliveParts {
  w: number; h: number;
  /** the scenery alone; the figure without what floats; what floats (opacity in the fourth channel) */
  back: ImageData; under: ImageData; loose: ImageData;
  /** red: how near; green: how far from the root of the lock; blue and alpha: across it */
  map: ImageData;
  /** what shines, blurred */
  glow: ImageData;
  /** the middle of the face (shares of the panel) */ face: { x: number; y: number };
  eyes: AliveEye[]; /** where the light comes from (shares of the panel) */ sun: { x: number; y: number }; warm: [number, number, number];
  /** 0..1: how much light there is behind the figure */ light: number;
  /** does something float, and how far its tips go (share of the short side) */ floats: boolean; reach: number;
  /** the outline of the figure, to throw its shadow on someone else */ shape: ImageData | null;
}
/** the picture at one instant */
export interface AliveLook { t: number; wind: number; sway: number; rays: number; bloom: number; eye: number; eyeTint: [number, number, number]; lit: number; front: number; shade: [number, number, number]; burst: number; rise: number; dust: number; seed: number; cam: [number, number]; gobo: ImageData | null }

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k: number) => { const q = clamp(k); return q * q * (3 - 2 * q); };

/* ------------------------------------------------------------ what floats, and how */

export interface Field { /** distance from the root, share of the short side */ s: Float32Array; /** across the lock */ nx: Float32Array; ny: Float32Array; n: number }
/**
 * pure: from the root (the skull, the shoulders) to the tips. The way is walked inside the part, so a lock that bends
 * is followed; outside it the walk costs more, which carries the movement a little past the edge (thin strands the
 * cut-out missed go with the lock they come from). `part`, `root`: n × n shares; `ax`, `ay`: size of a cell.
 */
export function fieldOf(part: Float32Array, root: Float32Array, n: number, ax: number, ay: number): Field {
  // as exact as the heap's own numbers: rounded, half of the cells would look already passed
  const s = new Float64Array(n * n).fill(1e9), heap: [number, number][] = [];
  const push = (d: number, i: number) => { heap.push([d, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = k * 2 + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  for (let i = 0; i < n * n; i++) if (root[i] > 0.5) { s[i] = 0; push(0, i); }
  while (heap.length) {
    const [d, i] = pop(); if (d > s[i]) continue;
    const x = i % n, y = (i - x) / n;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy; if ((!dx && !dy) || X < 0 || Y < 0 || X >= n || Y >= n) continue;
      const j = Y * n + X, e = d + Math.hypot(dx * ax, dy * ay) * (part[j] > 0.5 ? 1 : 2.4);
      if (e < s[j]) { s[j] = e; push(e, j); }
    }
  }
  const cap = 1.5; for (let i = 0; i < s.length; i++) s[i] = Math.min(cap, s[i]);
  const soft = blur(Float32Array.from(s), n, 2), nx = new Float32Array(n * n), ny = new Float32Array(n * n), q = (v: number) => Math.min(n - 1, Math.max(0, v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const gx = (soft[y * n + q(x + 1)] - soft[y * n + q(x - 1)]) / ax, gy = (soft[q(y + 1) * n + x] - soft[q(y - 1) * n + x]) / ay, l = Math.hypot(gx, gy) || 1; nx[y * n + x] = -gy / l; ny[y * n + x] = gx / l; }
  // neighbours sway together: a sharp change of direction would tear the lock
  const bx = blur(nx, n, 4), by = blur(ny, n, 4);
  return { s: soft, nx: bx, ny: by, n };
}
/** pure: n × n, three passes of a box of `r` cells */
export function blur(a: Float32Array, n: number, r: number): Float32Array {
  let src = Float32Array.from(a), out = new Float32Array(n * n);
  const q = (v: number) => Math.min(n - 1, Math.max(0, v));
  for (let pass = 0; pass < 3; pass++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (let k = -r; k <= r; k++) v += src[q(y + dy * k) * n + q(x + dx * k)]; out[y * n + x] = v / (2 * r + 1); }
    [src, out] = [out, src];
  }
  return src;
}
/** pure: wider by `r` cells */
export function widen(a: Float32Array, n: number, r: number): Float32Array {
  let src = Float32Array.from(a);
  for (const [dx, dy] of [[1, 0], [0, 1]]) { const out = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (let k = -r; k <= r; k++) { const X = x + dx * k, Y = y + dy * k; if (X >= 0 && Y >= 0 && X < n && Y < n) v = Math.max(v, src[Y * n + X]); } out[y * n + x] = v; } src = out; }
  return src;
}
/** pure: the skull, from the box of the face (shares of the panel) */
export function skull(face: Rect, n: number): Float32Array {
  const out = new Float32Array(n * n), cx = face.x + face.w / 2, cy = face.y + face.h * 0.44, rx = face.w * 0.56, ry = face.h * 0.62;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (((x + 0.5) / n - cx) ** 2 / rx ** 2 + ((y + 0.5) / n - cy) ** 2 / ry ** 2 < 1) out[y * n + x] = 1;
  return out;
}
/** pure: where a part holds on: where it meets the rest of the figure, else its highest point (a head hidden by the edge) */
export function hold(part: Float32Array, rest: Float32Array, n: number): Float32Array {
  const near = widen(rest, n, 3), out = new Float32Array(n * n); let k = 0, all = 0, top = n;
  for (let i = 0; i < out.length; i++) if (part[i] > 0.5) { all++; top = Math.min(top, Math.floor(i / n)); if (near[i] > 0.5) { out[i] = 1; k++; } }
  if (k > all * 0.01) return out;
  out.fill(0); for (let i = 0; i < out.length; i++) if (part[i] > 0.5 && Math.floor(i / n) < top + n * 0.05) out[i] = 1;
  return out;
}

/* ------------------------------------------------------------ the instant */

export interface AliveCue {
  /** s: the eyes light up then */ eyes?: number;
  /** s: a light comes up on the figure from then on, to the end of the shot */ light?: number;
  /** the shot ends in light */ out?: boolean; /** it begins in light, or in the dark */ from?: 'light' | 'dark';
  tint?: [number, number, number]; seed?: number; /** 0..1.5, how much it moves */ k?: number;
}
export const EYES_TIME = { up: 0.5, hold: 1.1, down: 0.9 }, OUT_TIME = 0.42, IN_TIME = 0.95, DARK_TIME = 0.9;
/** pure: the look of the panel `t` seconds into a shot of `d` seconds */
export function aliveAt(A: Pick<AliveParts, 'light' | 'floats' | 'eyes' | 'w' | 'h' | 'face'>, t: number, d: number, c: AliveCue = {}, gobo: ImageData | null = null): AliveLook {
  const k = c.k ?? 1, e = c.eyes === undefined || !A.eyes.length ? 0 : t - c.eyes, seed = c.seed ?? 0, U = Math.min(A.w, A.h), W = A.w / U, H = A.h / U;
  const eye = c.eyes === undefined || !A.eyes.length ? 0 : ease(e / EYES_TIME.up) * (1 - ease((e - EYES_TIME.up - EYES_TIME.hold) / EYES_TIME.down));
  const span = Math.max(0.6, d - (c.light ?? 0)), l = c.light === undefined ? 0 : clamp((t - c.light) / span);
  const left = d - t, burst = Math.max(c.out ? ease(1 - left / OUT_TIME) : 0, c.from === 'light' ? (1 - clamp(t / IN_TIME)) ** 2 : 0);
  const go = clamp(t / Math.max(0.1, d));
  return {
    t: t + seed * 7.3, seed: seed * 6.1, wind: A.floats ? k : 0, sway: k,
    // the camera draws back a little to the side: what is near slides on what is far
    cam: [0.034 * k * (go - 0.5) * (seed % 1 > 0.5 ? 1 : -1), 0.012 * k * (go - 0.5)],
    rays: A.light * 0.85, bloom: 0.1 + 0.16 * A.light, dust: 0.10 + 0.16 * A.light,
    eye, eyeTint: c.tint ?? [1, 0.91, 0.42],
    lit: l > 0 ? ease(l * 3.2) * (0.9 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7)) : 0, front: 1.1 - 1.45 * ease(l * 1.25),
    // the shadow climbs from under the frame and grows: someone is coming
    shade: [W * A.face.x + 0.04, H * (1.3 - (1.3 - A.face.y - 0.17) * ease(l * 1.3)), H * (0.6 + 0.18 * l)],
    burst, rise: c.from === 'dark' ? ease(t / DARK_TIME) : 1, gobo,
  };
}

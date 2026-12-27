/**
 * A panel that comes alive (engine/alive), the long part: who is there, what floats, where the eyes and the light are.
 * Everything is found by the tools Forge already has: SAM 2.1 follows the lines of the drawing (engine/samCut), a depth
 * map says what is near (engine/vision), LaMa redraws what the figure and the hair hid (engine/lama). Seconds on a
 * processor, once for a panel; what is found is only masks and the hidden scenery, the drawing stays as it is.
 */
import { blur, fieldOf, hold, skull, widen, type AliveEye, type AliveParts, type Field } from './alive';
import { promptsFor } from './figure';
import { assembleMatter, findCape, type Matter } from './aliveMatter';
import { fillHole, holeBox } from './lama';
import type { PageFace } from './pageFaces';
import type { Gestures } from './samCut';
import type { Rect } from '../types';

export interface AliveAsk {
  key: string;
  /** the panel at its best */ art: HTMLCanvasElement;
  /** all in shares of the panel */
  face: Rect | null; /** someone without a face to find */ body: Rect | null; hair: Rect | null; eyes: Rect[]; letters: Rect[];
  /** places touched by hand: this floats too */ taps: { x: number; y: number }[];
  depth: HTMLCanvasElement | null;
  /** may the hidden scenery be redrawn (LaMa)? otherwise its surroundings are spread in it */ redraw: boolean;
}
/** side of the masks, and of the field of movement */
export const N = 256;
const F = 128;
const sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return { c, x: c.getContext('2d', { willReadFrequently: true })! }; };
const share = (m: Float32Array) => { let n = 0; for (const v of m) if (v > 0.5) n++; return n / m.length; };
const union = (a: Float32Array | null, b: Float32Array | null) => { if (!a || !b) return a ?? b; const o = Float32Array.from(a); for (let i = 0; i < o.length; i++) o[i] = Math.max(o[i], b[i]); return o; };
/** the small gaps closed, the outline where it was */
const closed = (m: Float32Array) => widen(widen(m, N, 5).map((v) => 1 - v), N, 5).map((v, i) => Math.max(m[i], 1 - v));
const minus = (a: Float32Array, b: Float32Array) => a.map((v, i) => Math.min(v, 1 - b[i]));
const boxes = (l: Rect[], n: number, m = 0) => { const o = new Float32Array(n * n); for (const b of l) for (let y = Math.max(0, Math.floor((b.y - m) * n)); y < Math.min(n, Math.ceil((b.y + b.h + m) * n)); y++) for (let x = Math.max(0, Math.floor((b.x - m) * n)); x < Math.min(n, Math.ceil((b.x + b.w + m) * n)); x++) o[y * n + x] = 1; return o; };
/** a mask as an opacity, w × h */
function veil(m: Float32Array, w: number, h: number, soft: number): HTMLCanvasElement {
  const a = sheet(N, N), id = a.x.createImageData(N, N); for (let i = 0; i < m.length; i++) id.data[i * 4 + 3] = Math.round(m[i] * 255); a.x.putImageData(id, 0, 0);
  const b = sheet(w, h); b.x.imageSmoothingQuality = 'high'; b.x.filter = `blur(${soft}px)`; b.x.drawImage(a.c, -soft * 2, -soft * 2, w + soft * 4, h + soft * 4); return b.c;
}

/** the places of the hair to show to SAM: around the face, on the figure, inside the box where hair was seen */
export function hairPoints(face: Rect, hair: Rect, figure: Float32Array | null, n = N): { x: number; y: number; keep: boolean }[] {
  const cx = face.x + face.w / 2, inside = (x: number, y: number) => x > hair.x + 0.01 && x < hair.x + hair.w - 0.01 && y > Math.max(0.01, hair.y) && y < hair.y + hair.h - 0.01 && (!figure || figure[Math.floor(y * n) * n + Math.floor(x * n)] > 0.5);
  const on: { x: number; y: number }[] = [];
  // above the forehead, then on each side, as far as the figure goes
  for (const y of [face.y - face.h * 0.12, face.y - face.h * 0.02]) if (inside(cx, y)) { on.push({ x: cx, y }); break; }
  for (const s of [-1, 1]) for (const y of [0.32, 0.62]) { let last: { x: number; y: number } | null = null; for (let k = 0.68; k < 2.4; k += 0.12) { const p = { x: cx + s * face.w * k, y: face.y + face.h * y }; if (!inside(p.x, p.y)) break; last = p; } if (last) on.push({ x: (last.x + cx + s * face.w * 0.68) / 2, y: last.y }); }
  return [...on.map((p) => ({ ...p, keep: true })), ...[0.45, 0.66].map((k) => ({ x: cx, y: face.y + face.h * k, keep: false })), ...(face.y + face.h * 1.45 < 0.97 ? [{ x: cx, y: face.y + face.h * 1.45, keep: false }] : [])];
}

/** a picture with what was under a mask found again (lettering and balloons, `words`, stay as printed) */
export async function refilled(art: HTMLCanvasElement, m: Float32Array, words: Float32Array, redraw: boolean): Promise<HTMLCanvasElement> {
  const w = art.width, h = art.height, hole = veil(minus(widen(m, N, 3), words), w, h, Math.min(w, h) / 260), out = sheet(w, h), box = holeBox(hole); out.x.drawImage(art, 0, 0); if (!box) return out.c;
  // without the model, its surroundings spread in it, softly
  const fill = (redraw ? await fillHole(art, { x: 0, y: 0, w, h }, 1, hole, box).catch(() => null) : null) ?? spread(art, hole, box);
  const patch = sheet(w, h); patch.x.imageSmoothingQuality = 'high'; patch.x.drawImage(fill, box.x, box.y, box.w, box.h); patch.x.globalCompositeOperation = 'destination-in'; patch.x.drawImage(hole, 0, 0); out.x.drawImage(patch.c, 0, 0);
  return out.c;
}
/** where the lettering is, as a mask */
export const lettered = (l: Rect[]) => boxes(l, N, 0.006);

/** what is long to find: outlines, and the scenery that was hidden. Kept in the browser (engine/aliveShot) */
export interface AliveFound { figure: Float32Array | null; hair: Float32Array | null; cloth: Float32Array | null; back: HTMLCanvasElement | null; bare: HTMLCanvasElement | null }

export async function findAlive(q: AliveAsk, step: (k: number) => void = () => {}): Promise<AliveFound> {
  const { samMask } = await import('./samCut'), words = lettered(q.letters), key = 'alive:' + q.key;
  const f = q.face, cx = f ? f.x + f.w / 2 : 0.5, b = q.body;
  // framed around the face, then by the whole body, then by the panel: the first outline that is really someone's
  const on = f ? [{ x: cx, y: f.y + f.h * 0.6, keep: true }, ...(f.y + f.h * 1.5 < 0.97 ? [{ x: cx, y: f.y + f.h * 1.5, keep: true }] : [])] : [], whole = { x: 0.002, y: 0.002, w: 0.996, h: 0.996 };
  const near = f ? promptsFor([{ ...f, s: 1 } as PageFace], { x: 0, y: 0, w: 1, h: 1 }) : [], its = b && (!f || (cx > b.x && cx < b.x + b.w && f.y + f.h / 2 > b.y && f.y + f.h / 2 < b.y + b.h));
  const tries: Gestures[] = [...near, ...(its ? [{ box: b, points: f ? on : [{ x: b.x + b.w / 2, y: b.y + b.h * 0.4, keep: true }] }] : []), ...(f ? [{ box: whole, points: on }] : [])];
  let figure: Float32Array | null = null;
  for (const t of tries) { const m = await samMask(key, q.art, t); if (m && someone(m, f)) { figure = m; break; } }
  step(0.35);
  let hair: Float32Array | null = null, cloth: Float32Array | null = null;
  if (f && q.hair) {
    const points = hairPoints(f, q.hair, figure);
    if (points.some((p) => p.keep)) { const m = await samMask(key, q.art, { box: q.hair, points }); if (m && share(m) < 0.5 && sure(m) && longHair(m, f)) hair = solid(m); }
  }
  for (const p of q.taps) { const m = await samMask(key, q.art, { box: null, points: [{ ...p, keep: true }, ...(f ? [{ x: cx, y: f.y + f.h * 0.6, keep: false }] : [])] }); if (m && share(m) < 0.45) cloth = union(cloth, solid(m)); }
  // nothing touched: a cape that is plainly there floats by itself
  if (f && figure && !q.taps.length && q.depth) { const c = await findCape({ key: q.key, art: q.art, n: N, face: f, figure, near: nearness(q.depth), nearN: F }).catch(() => null); if (c) cloth = solid(c); }
  step(0.5);
  // no crumbs of scenery inside the figure; lettering and balloons stay as printed
  if (figure) figure = minus(union(union(closed(figure), hair), cloth)!, words);
  if (hair) hair = minus(hair, words); if (cloth) cloth = minus(cloth, words);
  const filled = (m: Float32Array) => refilled(q.art, m, words, q.redraw);
  const loose = union(hair, cloth), bare = loose ? await filled(loose) : null; step(0.75);
  const back = figure ? await filled(figure) : null; step(1);
  return { figure, hair, cloth, back, bare };
}

/** how near each cell is, 0..1 (without a depth map, all on the plane that does not move) */
function nearness(depth: HTMLCanvasElement | null): Float32Array {
  const dm = sheet(F, F); dm.x.fillStyle = '#6b6b6b'; dm.x.fillRect(0, 0, F, F); if (depth) { dm.x.imageSmoothingQuality = 'high'; dm.x.drawImage(depth, 0, 0, F, F); }
  const near = new Float32Array(F * F), dd = dm.x.getImageData(0, 0, F, F).data; for (let i = 0; i < near.length; i++) near[i] = dd[i * 4] / 255; return near;
}
/** quick: the layers, how each lock moves, where the light is */
export function assembleAlive(q: Pick<AliveAsk, 'art' | 'face' | 'eyes' | 'letters' | 'depth'>, { figure, hair, cloth, back: backC, bare }: AliveFound, matter: Matter | null = null): AliveParts {
  const f = q.face, w = q.art.width, h = q.art.height, U = Math.min(w, h), loose = union(hair, cloth);
  /* how it floats, from the root */
  const small = (m: Float32Array) => { const o = new Float32Array(F * F); for (let i = 0; i < o.length; i++) { const x = (i % F) * 2, y = Math.floor(i / F) * 2; o[i] = Math.max(m[y * N + x], m[y * N + x + 1], m[(y + 1) * N + x], m[(y + 1) * N + x + 1]); } return o; };
  const ax = w / U / F, ay = h / U / F;
  let field: Field = { s: new Float32Array(F * F), nx: new Float32Array(F * F), ny: new Float32Array(F * F), n: F };
  if (loose) {
    const root = new Float32Array(F * F), part = small(loose);
    if (hair && f) skull(f, F).forEach((v, i) => { if (v) root[i] = 1; });
    if (cloth) hold(small(cloth), figure ? small(minus(figure, loose)) : new Float32Array(F * F), F).forEach((v, i) => { if (v) root[i] = 1; });
    field = fieldOf(part, root, F, ax, ay);
  }
  // the tips: how far the longest locks go (a cape held near the body would shorten them)
  const far = loose ? [...small(hair ?? loose)].flatMap((v, i) => (v > 0.5 && field.s[i] > 0 ? [field.s[i]] : [])).sort((a, b) => a - b) : [], tip = Math.max(0.12, far[Math.floor(far.length * 0.97)] ?? 1);
  const near = nearness(q.depth);
  // lettering lies on the plane that never moves, with a soft slope around it
  const page = blur(boxes(q.letters, F, 0.02), F, 2), depth = blur(widen(near, F, 1), F, 1).map((v, i) => v + (PLANE - v) * Math.min(1, page[i] * 1.4)), map = new ImageData(F, F);
  for (let i = 0; i < F * F; i++) { map.data[i * 4] = depth[i] * 255; map.data[i * 4 + 1] = Math.min(255, (field.s[i] / tip) * 255); map.data[i * 4 + 2] = (field.nx[i] * 0.5 + 0.5) * 255; map.data[i * 4 + 3] = (field.ny[i] * 0.5 + 0.5) * 255; }

  /* the three layers */
  const px = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const alpha = (c: HTMLCanvasElement, m: Float32Array | null, soft: number, grow: number) => { const id = px(c), a = m && px(veil(grow ? widen(m, N, grow) : m, w, h, soft)).data; for (let i = 3; i < id.data.length; i += 4) id.data[i] = a ? a[i] : 0; return id; };
  const without = bare ?? q.art, behind = backC ?? without, art = px(q.art), ad = art.data;
  // under the hair, the figure goes on where its nearest visible part is the figure
  const under = alpha(without, figure && loose ? carried(minus(figure, loose), loose, N) : figure, U / 420, 0), looseId = alpha(q.art, loose, U / 300, 2), back = px(behind);

  /* the light: the brightest part of the scenery */
  const g = sheet(64, 64); g.x.drawImage(behind, 0, 0, 64, 64); const b = g.x.getImageData(0, 0, 64, 64).data, L = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) L[i] = (0.299 * b[i * 4] + 0.587 * b[i * 4 + 1] + 0.114 * b[i * 4 + 2]) / 255;
  const wide = blur(L.map((v) => Math.max(0, v - 0.6) ** 2), 64, 6); let top = 0; for (let i = 0; i < 4096; i++) if (wide[i] > wide[top]) top = i;
  const bright = L.reduce((n, v) => n + (v > 0.85 ? 1 : 0), 0) / 4096;
  const sun = { x: ((top % 64) + 0.5) / 64, y: (Math.floor(top / 64) + 0.5) / 64 }, light = figure ? clamp01((Math.max(...L) - 0.78) / 0.15) * clamp01(bright / 0.12) : 0;
  const c3 = [0, 0, 0]; let all = 1e-6;
  for (let i = 0; i < ad.length; i += 4 * 37) { const R = ad[i], G = ad[i + 1], B = ad[i + 2], hi = Math.max(R, G, B), k = ((hi - Math.min(R, G, B)) / Math.max(1, hi)) * (hi / 255) ** 6 * (R > 40 ? 1 : 0); c3[0] += R * k; c3[1] += G * k; c3[2] += B * k; all += k; }
  const hi = Math.max(1, ...c3.map((v) => v / all)), warm = c3.map((v) => 0.28 + 0.72 * (v / all / hi)) as [number, number, number];

  /* what shines, spread; its fourth channel: how light the drawing is around here, lines aside */
  const gw = 192, gh = Math.max(8, Math.round((192 * h) / w)), gl = sheet(gw, gh), lm = sheet(gw, gh), gb = sheet(gw, gh);
  gl.x.drawImage(q.art, 0, 0, gw, gh); lm.x.filter = 'blur(3px)'; lm.x.drawImage(q.art, 0, 0, gw, gh); const gi = px(gl.c), li = px(lm.c);
  for (let i = 0; i < gi.data.length; i += 4) { const k = clamp01(((0.299 * gi.data[i] + 0.587 * gi.data[i + 1] + 0.114 * gi.data[i + 2]) / 255 - 0.62) / 0.3); for (let j = 0; j < 3; j++) gi.data[i + j] *= k; }
  gl.x.putImageData(gi, 0, 0); gb.x.filter = 'blur(7px)'; gb.x.drawImage(gl.c, 0, 0); const glow = px(gb.c);
  for (let i = 0; i < glow.data.length; i += 4) glow.data[i + 3] = 0.299 * li.data[i] + 0.587 * li.data[i + 1] + 0.114 * li.data[i + 2];

  const eyes: AliveEye[] = q.eyes.slice(0, 4).map((e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2, rx: ((e.w * w) / U) * 0.6, ry: ((e.h * h) / U) * 0.75 }));
  return { w, h, back, under, loose: looseId, map, glow, face: f ? { x: lightSide(ad, w, h, f), y: f.y + f.h * 0.5 } : { x: 0.5, y: 0.42 }, eyes, sun, warm, light, floats: !!loose, reach: Math.min(0.045, tip * 0.12), shape: figure ? outline(figure, w / h) : null,
    more: matter && assembleMatter({ art: q.art, n: N, figure, letters: q.letters, near, nearN: F, eyes: q.eyes }, matter) };
}
/** how far the plane that does not move is (gl/alive.glsl: 0.42) */
const PLANE = 0.42;

/** pure: the middle of the part of the face that is lit: a shadow thrown on the half already black would not be seen */
export function lightSide(px: ArrayLike<number>, w: number, h: number, f: Rect): number {
  let sum = 0, all = 1e-6; const x0 = Math.max(0, Math.floor(f.x * w)), x1 = Math.min(w, Math.ceil((f.x + f.w) * w)), y0 = Math.max(0, Math.floor(f.y * h)), y1 = Math.min(h, Math.ceil((f.y + f.h) * h)), step = Math.max(1, Math.round((x1 - x0) / 60));
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * w + x) * 4, l = ((0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255) ** 2; sum += l * (x + 0.5); all += l; }
  return all > 1e-3 ? sum / all / w : f.x + f.w / 2;
}
/** pure: a mask one can cut with: what is hesitant is settled, what is enclosed is filled, crumbs go (dark locks come back in tatters) */
export function solid(m: Float32Array, n = N): Float32Array {
  const o = m.map((v) => { const k = Math.min(1, Math.max(0, (v - 0.28) / 0.34)); return k * k * (3 - 2 * k); }), seen = new Uint8Array(n * n);
  for (let from = 0; from < n * n; from++) {
    if (seen[from]) continue;
    const on = o[from] > 0.5, patch = [from]; let edge = false; seen[from] = 1;
    for (let k = 0; k < patch.length; k++) { const i = patch[k], x = i % n, y = (i - x) / n; if (!x || !y || x === n - 1 || y === n - 1) edge = true; for (const j of [x ? i - 1 : -1, x < n - 1 ? i + 1 : -1, y ? i - n : -1, y < n - 1 ? i + n : -1]) if (j >= 0 && !seen[j] && o[j] > 0.5 === on) { seen[j] = 1; patch.push(j); } }
    if (on ? patch.length < n * n * 0.002 : !edge && patch.length < n * n * 0.004) for (const i of patch) o[i] = on ? 0 : 1;
  }
  return o;
}
/** pure: the outline of someone: neither a crumb nor the whole panel, and on the face */
export function someone(m: Float32Array, face: Rect | null, n = N): boolean {
  const s = share(m); if (s < 0.04 || s > 0.9) return false;
  if (!face) return true;
  let all = 0, on = 0; const x0 = Math.max(0, Math.floor((face.x + face.w * 0.25) * n)), x1 = Math.min(n, (face.x + face.w * 0.75) * n), y0 = Math.max(0, Math.floor((face.y + face.h * 0.25) * n)), y1 = Math.min(n, (face.y + face.h * 0.85) * n);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { all++; if (m[y * n + x] > 0.5) on++; }
  return on >= all * 0.6;
}
/** pure: a mask that knows what it follows: most of it is certain (a face taken for hair comes back grey) */
export function sure(m: Float32Array): boolean { let any = 0, full = 0; for (const v of m) { if (v > 0.25) any++; if (v > 0.8) full++; } return full > any * 0.45; }
/** pure: hair that hangs or flies, not a cropped head nor an eyebrow: a good part of it goes past the skull */
export function longHair(m: Float32Array, face: Rect, n = N): boolean {
  // the head and what is combed on it: wider than the face, and well above it
  const cx = face.x + face.w / 2, cy = face.y + face.h * 0.375, rx = face.w * 0.75, ry = face.h * 0.725; let all = 0, out = 0;
  for (let i = 0; i < m.length; i++) if (m[i] > 0.5) { all++; if ((((i % n) + 0.5) / n - cx) ** 2 / rx ** 2 + ((Math.floor(i / n) + 0.5) / n - cy) ** 2 / ry ** 2 >= 1) out++; }
  return out > n * n * 0.02 && out > all * 0.2;
}
/** pure: the eyes of this face among what the finder framed: inside it, of a size an eye has, and two at most */
export function eyesOf(found: (Rect & { s: number })[], face: Rect): Rect[] {
  const out: Rect[] = [];
  for (const e of [...found].sort((a, b) => b.s - a.s)) {
    const x = e.x + e.w / 2, y = e.y + e.h / 2;
    if (e.s < 0.25 || x < face.x - face.w * 0.1 || x > face.x + face.w * 1.1 || y < face.y + face.h * 0.1 || y > face.y + face.h * 0.75 || e.h > face.h * 0.34) continue;
    // both eyes framed together: one on each side
    if (e.w > face.w * 0.5) { if (e.w <= face.w * 1.15 && !out.length) return [0.24, 0.76].map((k) => ({ x: e.x + e.w * k - e.w * 0.15, y: e.y, w: e.w * 0.3, h: e.h })); continue; }
    if (out.some((o) => Math.abs(o.x + o.w / 2 - x) < face.w * 0.18)) continue;
    out.push({ x: e.x, y: e.y, w: e.w, h: e.h }); if (out.length === 2) break;
  }
  return out;
}
/** pure: the hair of this face: around the top of it */
export function hairOf(found: (Rect & { s: number })[], face: Rect): Rect | null {
  const l = found.filter((b) => b.s >= 0.3 && b.w > face.w * 0.6 && b.w * b.h < 0.75 && b.x < face.x + face.w * 0.6 && b.x + b.w > face.x + face.w * 0.4 && b.y < face.y + face.h * 0.35 && b.y + b.h > face.y).sort((a, b) => b.s - a.s)[0];
  return l ? { x: l.x, y: l.y, w: l.w, h: l.h } : null;
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** the figure's own opacity carried under what floats: each hidden cell takes after the nearest one that is seen */
export function carried(rest: Float32Array, hidden: Float32Array, n: number): Float32Array {
  const out = Float32Array.from(rest), from = new Int32Array(n * n).fill(-1); let ring: number[] = [];
  for (let i = 0; i < out.length; i++) if (hidden[i] <= 0.5) { from[i] = i; ring.push(i); }
  while (ring.length) { const next: number[] = []; for (const i of ring) { const x = i % n, y = (i - x) / n; for (const j of [x ? i - 1 : -1, x < n - 1 ? i + 1 : -1, y ? i - n : -1, y < n - 1 ? i + n : -1]) if (j >= 0 && from[j] < 0) { from[j] = from[i]; next.push(j); } } ring = next; }
  for (let i = 0; i < out.length; i++) if (from[i] >= 0 && from[i] !== i) out[i] = rest[from[i]];
  return blur(out, n, 1).map((v, i) => Math.max(rest[i], v));
}
/** the outline alone, in a square: the shadow it throws */
function outline(m: Float32Array, ratio: number): ImageData | null {
  let x0 = N, x1 = 0, y0 = N, y1 = 0; for (let i = 0; i < m.length; i++) if (m[i] > 0.5) { const x = i % N, y = Math.floor(i / N); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // a head cut by the edge of the panel throws the shadow of a box
  if (y0 < N * 0.03) return null;
  const a = veil(m, N * Math.max(1, ratio), N * Math.max(1, 1 / ratio), 2), kx = a.width / N, ky = a.height / N, s = Math.max((x1 - x0) * kx, (y1 - y0) * ky) * 1.12, o = sheet(192, 192);
  o.x.fillStyle = '#fff'; o.x.imageSmoothingQuality = 'high'; o.x.drawImage(a, ((x0 + x1) / 2) * kx - s / 2, y0 * ky - s * 0.06, s, s, 0, 0, 192, 192); o.x.globalCompositeOperation = 'source-in'; o.x.fillRect(0, 0, 192, 192);
  const d = o.x.getImageData(0, 0, 192, 192); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 3]; d.data[i + 3] = 255; } return d;
}
/** without the model: the colours around the hole carried into it, wider and wider */
export function spread(art: HTMLCanvasElement, hole: HTMLCanvasElement, box: Rect): HTMLCanvasElement {
  const k = Math.min(1, 512 / Math.max(box.w, box.h)), a = sheet(box.w * k, box.h * k); a.x.drawImage(art, box.x, box.y, box.w, box.h, 0, 0, a.c.width, a.c.height);
  a.x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 3; i++) a.x.drawImage(hole, box.x, box.y, box.w, box.h, 0, 0, a.c.width, a.c.height);
  const out = sheet(a.c.width, a.c.height);
  for (const r of [90, 45, 22, 11, 5]) { out.x.filter = `blur(${r}px)`; for (let i = 0; i < 5; i++) out.x.drawImage(a.c, 0, 0); }
  out.x.filter = 'none'; out.x.globalCompositeOperation = 'destination-over'; out.x.fillStyle = '#777'; out.x.fillRect(0, 0, out.c.width, out.c.height); return out.c;
}

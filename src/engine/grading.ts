/**
 * COLOUR GRADING of the whole picture: exposure, temperature, contrast, saturation, then a LUT (.cube).
 * Everything is folded into one 33³ table, so a frame costs one pass whatever is set. Drawn on the
 * graphics card, or by the processor when there is none; preview = export. Subtitles and titles are
 * drawn after it: their colours never move. The imported pages are never modified.
 */
import { drawLutPass } from './gl';

export interface Grading {
  /** exposure in stops (-1.5..1.5), then -1..1 around 0 = untouched */
  exposure?: number; temp?: number; contrast?: number; saturation?: number;
  lut?: { name: string; size: number; /** base64 RGB bytes, red fastest (as in .cube) */ data: string };
  /** how much of the LUT, 0..1 */
  amount?: number;
}

const N = 33;
const num = (v: unknown, a: number, b: number, d = 0) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v as number)) : d);
const c01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const isNeutral = (g?: Grading | null) => !g || (!num(g.exposure, -1.5, 1.5) && !num(g.temp, -1, 1) && !num(g.contrast, -1, 1) && !num(g.saturation, -1, 1) && !(g.lut && num(g.amount, 0, 1, 1)));

/* ---------------------------------------------------------------- .cube files */

export interface Cube { name: string; size: number; data: Float32Array }
/** reads a .cube file (3D, or 1D turned into a 3D one); says in French what is wrong with a bad file */
export function parseCube(text: string, fallbackName = 'LUT'): Cube {
  let name = fallbackName, n3 = 0, n1 = 0; const lo = [0, 0, 0], hi = [1, 1, 1], v: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim(); if (!l || l[0] === '#') continue;
    const p = l.split(/\s+/);
    if (p[0] === 'TITLE') { name = l.slice(5).trim().replace(/^"|"$/g, '') || name; continue; }
    if (p[0] === 'LUT_3D_SIZE') { n3 = +p[1]; continue; }
    if (p[0] === 'LUT_1D_SIZE') { n1 = +p[1]; continue; }
    if (p[0] === 'DOMAIN_MIN') { for (let i = 0; i < 3; i++) lo[i] = +p[i + 1]; continue; }
    if (p[0] === 'DOMAIN_MAX') { for (let i = 0; i < 3; i++) hi[i] = +p[i + 1]; continue; }
    if (/^[A-Z_]/i.test(p[0]) && !/^(nan|inf)/i.test(p[0])) continue;
    const t = p.slice(0, 3).map(Number); if (t.length < 3 || t.some((x) => !Number.isFinite(x))) throw new Error('Ce fichier LUT contient une ligne illisible.');
    v.push(t[0], t[1], t[2]);
  }
  const n = n3 || n1;
  if (!n) throw new Error('Ce fichier n’est pas une LUT .cube (taille absente).');
  if (n3 && (n3 < 2 || n3 > 129)) throw new Error('Cette LUT a une taille que Forge ne lit pas (2 à 129).');
  if (v.length !== (n3 ? n3 ** 3 : n1) * 3) throw new Error('Ce fichier LUT est incomplet.');
  if (lo.some((x) => x !== 0) || hi.some((x) => x !== 1)) throw new Error('Cette LUT attend des couleurs hors de la plage vidéo habituelle (0 à 1) : Forge ne la lit pas.');
  if (n3) return { name, size: n3, data: Float32Array.from(v) };
  const at = (x: number, k: number) => { const f = x * (n1 - 1), i = Math.floor(f), j = Math.min(n1 - 1, i + 1); return v[i * 3 + k] + (v[j * 3 + k] - v[i * 3 + k]) * (f - i); };
  const data = new Float32Array(N ** 3 * 3); let o = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { data[o++] = at(r / (N - 1), 0); data[o++] = at(g / (N - 1), 1); data[o++] = at(b / (N - 1), 2); }
  return { name, size: N, data };
}

/** colour of a table at r, g, b (0..1), trilinear */
export function sample(t: ArrayLike<number>, n: number, r: number, g: number, b: number): [number, number, number] {
  const x = c01(r) * (n - 1), y = c01(g) * (n - 1), z = c01(b) * (n - 1), x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z), x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1), z1 = Math.min(n - 1, z0 + 1), fx = x - x0, fy = y - y0, fz = z - z0;
  const at = (i: number, j: number, k: number, c: number) => t[(i + j * n + k * n * n) * 3 + c];
  const out = [0, 0, 0] as [number, number, number];
  for (let c = 0; c < 3; c++) {
    const a = at(x0, y0, z0, c) * (1 - fx) + at(x1, y0, z0, c) * fx, d = at(x0, y1, z0, c) * (1 - fx) + at(x1, y1, z0, c) * fx, e = at(x0, y0, z1, c) * (1 - fx) + at(x1, y0, z1, c) * fx, f = at(x0, y1, z1, c) * (1 - fx) + at(x1, y1, z1, c) * fx;
    out[c] = (a * (1 - fy) + d * fy) * (1 - fz) + (e * (1 - fy) + f * fy) * fz;
  }
  return out;
}

/** what the project keeps: at most 33 points a side, one byte a channel (about 140 KB) */
export function packCube(c: Cube): NonNullable<Grading['lut']> {
  const n = Math.min(N, c.size); let s = '';
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) for (const v of sample(c.data, c.size, r / (n - 1), g / (n - 1), b / (n - 1))) s += String.fromCharCode(Math.round(c01(v) * 255));
  return { name: c.name.slice(0, 60), size: n, data: btoa(s) };
}
function unpack(l: Grading['lut']): { n: number; t: Float32Array } | null {
  try { const s = atob(l!.data), n = l!.size; if (s.length !== n ** 3 * 3) return null; return { n, t: Float32Array.from(s, (ch) => ch.charCodeAt(0) / 255) }; } catch { return null; }
}

/* ---------------------------------------------------------------- the table */

/** the whole grading as one table (pure, tested): light first (exposure, temperature), then contrast, saturation, LUT */
export function gradingTable(g: Grading): Float32Array {
  const ev = 2 ** num(g.exposure, -1.5, 1.5), tp = num(g.temp, -1, 1) * 0.22, k = 1 + num(g.contrast, -1, 1) * 0.6, sat = 1 + num(g.saturation, -1, 1), am = num(g.amount, 0, 1, 1), lut = g.lut && am ? unpack(g.lut) : null;
  const gain = [ev * (1 + tp), ev, ev * (1 - tp)], light = ev !== 1 || tp !== 0, out = new Float32Array(N ** 3 * 3); let o = 0;
  for (let b = 0; b < N; b++) for (let gr = 0; gr < N; gr++) for (let r = 0; r < N; r++) {
    let c = [r / (N - 1), gr / (N - 1), b / (N - 1)];
    // exposure in linear light, with a soft shoulder so whites never turn into a flat patch
    if (light) c = c.map((v, i) => { const l = v ** 2.2, q = gain[i]; return c01(q > 1 ? (q * l) / (1 + (q - 1) * l) : q * l) ** (1 / 2.2); });
    if (k !== 1) c = c.map((v) => c01(0.5 + (v - 0.5) * k));
    if (sat !== 1) { const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; c = c.map((v) => c01(y + (v - y) * sat)); }
    if (lut) { const q = sample(lut.t, lut.n, c[0], c[1], c[2]); c = c.map((v, i) => v + (q[i] - v) * am); }
    out[o++] = c[0]; out[o++] = c[1]; out[o++] = c[2];
  }
  return out;
}

/* ---------------------------------------------------------------- drawing */

let last: { key: Grading; table: Uint8ClampedArray; strip: HTMLCanvasElement } | null = null;
function tableOf(g: Grading) {
  if (last?.key === g) return last;
  const f = gradingTable(g), table = Uint8ClampedArray.from(f, (v) => Math.round(v * 255)), strip = document.createElement('canvas'); strip.width = N * N; strip.height = N;
  const x = strip.getContext('2d')!, im = x.createImageData(N * N, N);
  for (let b = 0; b < N; b++) for (let gr = 0; gr < N; gr++) for (let r = 0; r < N; r++) { const i = (r + gr * N + b * N * N) * 3, o = (gr * N * N + b * N + r) * 4; im.data[o] = table[i]; im.data[o + 1] = table[i + 1]; im.data[o + 2] = table[i + 2]; im.data[o + 3] = 255; }
  x.putImageData(im, 0, 0);
  return (last = { key: g, table, strip });
}

/** the processor's version: same table, same interpolation */
function onCpu(ctx: CanvasRenderingContext2D, T: Uint8ClampedArray) {
  const { width: w, height: h } = ctx.canvas, im = ctx.getImageData(0, 0, w, h), p = im.data, X = new Int32Array(256), F = new Float32Array(256), J = N * 3, K = N * N * 3;
  for (let i = 0; i < 256; i++) { const f = (i / 255) * (N - 1); X[i] = Math.min(N - 2, Math.floor(f)); F[i] = f - X[i]; }
  let prev = -1, a = 0, b = 0, c = 0;
  for (let i = 0; i < p.length; i += 4) {
    const key = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
    if (key !== prev) {
      prev = key; const fx = F[p[i]], fy = F[p[i + 1]], fz = F[p[i + 2]], o = X[p[i]] * 3 + X[p[i + 1]] * J + X[p[i + 2]] * K, gx = 1 - fx, gy = 1 - fy, gz = 1 - fz;
      const w0 = gx * gy * gz, w1 = fx * gy * gz, w2 = gx * fy * gz, w3 = fx * fy * gz, w4 = gx * gy * fz, w5 = fx * gy * fz, w6 = gx * fy * fz, w7 = fx * fy * fz;
      a = T[o] * w0 + T[o + 3] * w1 + T[o + J] * w2 + T[o + J + 3] * w3 + T[o + K] * w4 + T[o + K + 3] * w5 + T[o + J + K] * w6 + T[o + J + K + 3] * w7;
      b = T[o + 1] * w0 + T[o + 4] * w1 + T[o + J + 1] * w2 + T[o + J + 4] * w3 + T[o + K + 1] * w4 + T[o + K + 4] * w5 + T[o + J + K + 1] * w6 + T[o + J + K + 4] * w7;
      c = T[o + 2] * w0 + T[o + 5] * w1 + T[o + J + 2] * w2 + T[o + J + 5] * w3 + T[o + K + 2] * w4 + T[o + K + 5] * w5 + T[o + J + K + 2] * w6 + T[o + J + K + 5] * w7;
    }
    p[i] = a; p[i + 1] = b; p[i + 2] = c;
  }
  ctx.putImageData(im, 0, 0);
}

/** grade the finished picture in place */
export function drawGrading(ctx: CanvasRenderingContext2D, g?: Grading | null) {
  if (isNeutral(g) || !ctx.canvas.width) return;
  const t = tableOf(g!);
  if (!drawLutPass(ctx, t.strip, N)) onCpu(ctx, t.table);
}

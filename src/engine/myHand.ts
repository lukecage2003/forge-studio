/**
 * THE USER'S OWN HANDWRITING AS A LETTERING — a sheet to print, filled in with a felt pen, photographed; Forge finds the
 * sheet in the photo by its four corners, lays it flat, follows the ink of every letter and writes a real font with it.
 * Nothing is invented: a letter left empty is simply not in the font (the next one of the list is used), and the accents
 * written once are laid on every letter that takes them. All on this computer; the font stays in this browser.
 *
 * Idea of Handwrite and Calligraphr; the code is Forge's own (outlines followed at sub-pixel, TrueType written by hand).
 */
import { HAND_FONT, HAND_KEY, HAND_TURN } from './livingSubs';

export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789´`^¨¸œ!?.,'-:;&%€()\"+"];
const COLS = 8;
/** the sheet, in its own units (A4) */
const PAPER = { w: 2000, h: 2828, x: 100, y: 300, cw: 225, ch: 212, mark: 76, inset: 62 };
/** where the letters stand in a cell */
const TOP = 0.24, BASE = 0.7, GUARD = 0.05;
const cellAt = (i: number) => ({ x: PAPER.x + (i % COLS) * PAPER.cw, y: PAPER.y + Math.floor(i / COLS) * PAPER.ch });
const CORNERS = [[PAPER.inset, PAPER.inset], [PAPER.w - PAPER.inset, PAPER.inset], [PAPER.w - PAPER.inset, PAPER.h - PAPER.inset], [PAPER.inset, PAPER.h - PAPER.inset]] as const;

export type Pt = [number, number];
/** a letter: its outlines in font units (y up, 700 for a capital), every point a control point of a smooth curve */
export interface Glyph { ch: string; width: number; rings: Pt[][] }

export function drawSheet(x: CanvasRenderingContext2D, font = 'Inter Variable, Arial, sans-serif') {
  const { w, h, mark, cw, ch } = PAPER;
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#000';
  for (const [cx, cy] of CORNERS) x.fillRect(cx - mark / 2, cy - mark / 2, mark, mark);
  // the first corner has a hole: the sheet is read whichever way it was photographed
  x.fillStyle = '#fff'; x.fillRect(CORNERS[0][0] - mark * 0.2, CORNERS[0][1] - mark * 0.2, mark * 0.4, mark * 0.4);
  x.fillStyle = '#222'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  x.font = `700 44px ${font}`; x.fillText('Mon écriture', 160, 130);
  x.font = `400 30px ${font}`; x.fillText('Un feutre noir, une lettre par case, posée sur le trait du bas.', 160, 184);
  x.fillText('Puis une photo bien à plat, en pleine lumière, avec les quatre carrés noirs visibles.', 160, 226);
  LETTERS.forEach((l, i) => {
    const c = cellAt(i);
    x.strokeStyle = '#d5dbe2'; x.lineWidth = 2; x.strokeRect(c.x, c.y, cw, ch);
    x.beginPath(); x.moveTo(c.x + 14, c.y + ch * BASE); x.lineTo(c.x + cw - 14, c.y + ch * BASE); x.moveTo(c.x + 14, c.y + ch * TOP); x.lineTo(c.x + cw - 14, c.y + ch * TOP); x.stroke();
    x.fillStyle = '#b4bcc6'; x.font = `500 30px ${font}`; x.fillText(l, c.x + 10, c.y + 32);
  });
}

/** pure: the plane map that takes four points to four others */
export function planeMap(from: readonly (readonly [number, number])[], to: readonly (readonly [number, number])[]): (x: number, y: number) => Pt {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) { const [x, y] = from[i], [u, v] = to[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
  for (let i = 0; i < 8; i++) {
    let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 9; c++) A[r][c] -= f * A[i][c]; }
  }
  const m = A.map((r, i) => r[8] / r[i]);
  return (x, y) => { const d = m[6] * x + m[7] * y + 1; return [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d]; };
}

export interface Grey { v: Float32Array; w: number; h: number }
/** pure: the paper made even: each point divided by the light of the paper around it (a shadow, a yellow lamp) */
export function evenLight({ v, w, h }: Grey, size = Math.max(8, Math.round(Math.max(w, h) / 60))): Grey {
  const W = Math.ceil(w / size), H = Math.ceil(h / size); let lit = new Float32Array(W * H);
  // the paper is the light part of each square; the ink is what is left
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { const l: number[] = []; for (let y = Y * size; y < Math.min(h, (Y + 1) * size); y += 2) for (let x = X * size; x < Math.min(w, (X + 1) * size); x += 2) l.push(v[y * w + x]); l.sort((a, b) => a - b); lit[Y * W + X] = l[Math.floor(l.length * 0.85)] ?? 1; }
  for (const near of [Math.max, null]) {
    const next = new Float32Array(W * H);
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { let m = 0, n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = X + i, b = Y + j; if (a < 0 || b < 0 || a >= W || b >= H) continue; const z = lit[b * W + a]; if (near) m = near(m, z); else m += z; n++; } next[Y * W + X] = near ? m : m / n; }
    lit = next;
  }
  const out = new Float32Array(w * h), at = (X: number, Y: number) => lit[Math.min(H - 1, Math.max(0, Y)) * W + Math.min(W - 1, Math.max(0, X))];
  for (let y = 0; y < h; y++) { const fy = (y + 0.5) / size - 0.5, j = Math.floor(fy), b = fy - j; for (let x = 0; x < w; x++) { const fx = (x + 0.5) / size - 0.5, i = Math.floor(fx), a = fx - i, l = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; out[y * w + x] = Math.min(1, v[y * w + x] / Math.max(0.05, l)); } }
  return { v: out, w, h };
}

/** pure: the four corners of the sheet in the photo, the one with a hole first, then clockwise; null when they are not all seen */
export function findCorners(g: Grey): Pt[] | null {
  const { v, w, h } = g, seen = new Uint8Array(w * h), marks: { x: number; y: number; s: number; ring: boolean }[] = [], stack: number[] = [];
  for (let k = 0; k < w * h; k++) {
    if (seen[k] || v[k] > 0.5) continue;
    let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, sx = 0, sy = 0; stack.push(k); seen[k] = 1;
    while (stack.length) { const q = stack.pop()!, x = q % w, y = (q / w) | 0; n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const o of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1]) if (o >= 0 && !seen[o] && v[o] <= 0.5) { seen[o] = 1; stack.push(o); } }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, s = Math.sqrt(bw * bh), full = n / (bw * bh);
    if (s < Math.max(w, h) * 0.008 || s > Math.max(w, h) * 0.08 || bw / bh > 1.9 || bh / bw > 1.9 || full < 0.5) continue;
    const cx = sx / n, cy = sy / n;
    marks.push({ x: cx, y: cy, s, ring: v[Math.round(cy) * w + Math.round(cx)] > 0.6 });
  }
  const big = marks.sort((a, b) => b.s - a.s).slice(0, 14); let best: typeof marks | null = null, most = w * h * 0.12;
  for (let a = 0; a < big.length; a++) for (let b = a + 1; b < big.length; b++) for (let c = b + 1; c < big.length; c++) for (let d = c + 1; d < big.length; d++) {
    const q = [big[a], big[b], big[c], big[d]], mx = q.reduce((n, z) => n + z.x, 0) / 4, my = q.reduce((n, z) => n + z.y, 0) / 4;
    if (q.filter((z) => z.ring).length !== 1 || Math.max(...q.map((z) => z.s)) > 2.2 * Math.min(...q.map((z) => z.s))) continue;
    q.sort((m, n) => Math.atan2(m.y - my, m.x - mx) - Math.atan2(n.y - my, n.x - mx));
    const area = Math.abs(q.reduce((n, z, i) => { const o = q[(i + 1) % 4]; return n + z.x * o.y - o.x * z.y; }, 0)) / 2;
    if (area > most) { most = area; best = q; }
  }
  if (!best) return null;
  const k = best.findIndex((z) => z.ring); return [0, 1, 2, 3].map((i) => { const z = best![(k + i) % 4]; return [z.x, z.y] as Pt; });
}

/** pure: the outlines of the ink (what is darker than `iso`), followed between the pixels; a hole turns the other way */
export function outlines({ v, w, h }: Grey, iso = 0.55): Pt[][] {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 1 : v[y * w + x]), W = w + 2, next = new Map<number, number>();
  // an edge of the grid: horizontal (0) or vertical (1), from the point (x, y)
  const id = (x: number, y: number, k: 0 | 1) => ((y + 1) * W + x + 1) * 2 + k;
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const c = (at(x, y) < iso ? 1 : 0) | (at(x + 1, y) < iso ? 2 : 0) | (at(x + 1, y + 1) < iso ? 4 : 0) | (at(x, y + 1) < iso ? 8 : 0); if (!c || c === 15) continue;
    const T = id(x, y, 0), B = id(x, y + 1, 0), L = id(x, y, 1), R = id(x + 1, y, 1);
    const go: Record<number, number[]> = { 1: [L, T], 2: [T, R], 4: [R, B], 8: [B, L], 3: [L, R], 6: [T, B], 12: [R, L], 9: [B, T], 7: [L, B], 11: [B, R], 13: [R, T], 14: [T, L], 5: [L, T, R, B], 10: [T, R, B, L] };
    const s = go[c]; for (let i = 0; i < s.length; i += 2) next.set(s[i], s[i + 1]);
  }
  const point = (e: number): Pt => { const k = e & 1, n = e >> 1, x = (n % W) - 1, y = Math.floor(n / W) - 1, a = at(x, y), b = k ? at(x, y + 1) : at(x + 1, y), t = a === b ? 0.5 : (iso - a) / (b - a); return k ? [x, y + t] : [x + t, y]; };
  const out: Pt[][] = [];
  while (next.size) { const first = next.keys().next().value!, ring: Pt[] = []; let e: number | undefined = first; while (e !== undefined && next.has(e)) { ring.push(point(e)); const to: number = next.get(e)!; next.delete(e); e = to; } if (ring.length > 8) out.push(ring); }
  return out;
}
const areaOf = (r: Pt[]) => r.reduce((n, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return n + x * b - a * y; }, 0) / 2;
/** pure: an outline with the trembling of the pixels taken out, and few points */
export function smoothRing(r: Pt[], every = 4): Pt[] {
  let q = r;
  for (let k = 0; k < 3; k++) { const n = q.length; q = q.map(([x, y], i) => { const a = q[(i + n - 1) % n], b = q[(i + 1) % n]; return [(a[0] + 2 * x + b[0]) / 4, (a[1] + 2 * y + b[1]) / 4]; }); }
  const n = Math.max(6, Math.round(q.length / every)); return Array.from({ length: n }, (_, i) => q[Math.floor((i * q.length) / n)]);
}

/** pure: every letter of the sheet laid flat (`PAPER` size, paper at 1) */
export function lettersOf(sheet: Grey): Glyph[] {
  const { cw, ch } = PAPER, k = sheet.w / PAPER.w, unit = 700 / ((BASE - TOP) * ch), out: Glyph[] = [];
  LETTERS.forEach((l, i) => {
    const c = cellAt(i), gx = cw * GUARD, gy = ch * GUARD, x0 = Math.round((c.x + gx) * k), y0 = Math.round((c.y + gy) * k), w = Math.round((cw - 2 * gx) * k), h = Math.round((ch - 2 * gy) * k), v = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = sheet.v[(y0 + y) * sheet.w + x0 + x];
    const rings = outlines({ v, w, h }).filter((r) => Math.abs(areaOf(r)) > 14 * k * k);
    if (!rings.length) return;
    const xs = rings.flatMap((r) => r.map((p) => p[0])), left = Math.min(...xs), wide = (Math.max(...xs) - left) / k * unit, side = 34, base = (BASE * ch - gy) * k;
    out.push({ ch: l, width: Math.round(wide + 2 * side), rings: rings.map((r) => smoothRing(r).map(([x, y]) => [Math.round(((x - left) / k) * unit + side), Math.round(((base - y) / k) * unit)] as Pt)) });
  });
  return out;
}

const box = (g: Glyph) => { const p = g.rings.flat(), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
const ACCENTS: Record<string, string> = { '\u0301': '´', '\u0300': '`', '\u0302': '^', '\u0308': '¨', '\u0327': '¸' };
/** pure: the accented letters, made of the letter and the accent the user wrote; the signs that are others in disguise */
export function withAccents(list: Glyph[]): Glyph[] {
  const by = new Map(list.map((g) => [g.ch, g])), out = [...list];
  for (const ch of 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜàâäçéèêëîïôöùûüñáíóú') {
    const [base, mark] = [...ch.normalize('NFD')], g = by.get(base), a = by.get(ACCENTS[mark] ?? ''); if (!g || !a) continue;
    // the dot of an « i » leaves its place to the accent
    const tops = g.rings.map((r) => Math.min(...r.map((p) => p[1]))), body = base === 'i' && g.rings.length > 1 ? g.rings.filter((_, i) => tops[i] < 380) : g.rings, stem = { ...g, rings: body.length ? body : g.rings };
    const b = box(stem), m = box(a), dx = (b.x0 + b.x1) / 2 - (m.x0 + m.x1) / 2, dy = mark === '\u0327' ? b.y0 - m.y1 + 30 : b.y1 + 45 - m.y0;
    out.push({ ch, width: g.width, rings: [...stem.rings, ...a.rings.map((r) => r.map(([x, y]) => [Math.round(x + dx), Math.round(y + dy)] as Pt))] });
  }
  const same = (to: string, from: string, times = 1) => { const g = by.get(from); if (g) out.push({ ch: to, width: g.width * times, rings: Array.from({ length: times }, (_, k) => g.rings.map((r) => r.map(([x, y]) => [x + k * g.width, y] as Pt))).flat() }); };
  same('’', "'"); same('…', '.', 3); same('–', '-'); same('«', '"'); same('»', '"');
  return out;
}

/** pure: a TrueType file. Every point is an « off » point: the curve passes half-way between two, as drawn by a hand */
export function writeFont(list: Glyph[], name = HAND_FONT): Uint8Array {
  const em = 1000, up = 980, down = 320, u16 = (...n: number[]) => n.flatMap((x) => [(x >> 8) & 255, x & 255]), u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const gs = [{ ch: '', width: 420, rings: [] as Pt[][] }, { ch: ' ', width: 270, rings: [] as Pt[][] }, ...list.filter((g) => g.ch.length === 1 && g.ch.charCodeAt(0) < 0xffff).sort((a, b) => a.ch.charCodeAt(0) - b.ch.charCodeAt(0))];
  const glyf: number[] = [], loca: number[] = [], hmtx: number[] = []; let most = 0, rings = 0; const all = { x0: 0, y0: 0, x1: 0, y1: 0 };
  for (const g of gs) {
    loca.push(...u32(glyf.length)); const b = g.rings.length ? box(g) : { x0: 0, y0: 0, x1: 0, y1: 0 }; hmtx.push(...u16(g.width, b.x0));
    if (!g.rings.length) continue;
    all.x0 = Math.min(all.x0, b.x0); all.y0 = Math.min(all.y0, b.y0); all.x1 = Math.max(all.x1, b.x1); all.y1 = Math.max(all.y1, b.y1);
    const pts = g.rings.flat(); most = Math.max(most, pts.length); rings = Math.max(rings, g.rings.length);
    let e = -1; glyf.push(...u16(g.rings.length, b.x0, b.y0, b.x1, b.y1), ...g.rings.flatMap((r) => u16((e += r.length))), 0, 0, ...pts.map(() => 0));
    for (const k of [0, 1] as const) { let was = 0; for (const p of pts) { glyf.push(...u16(p[k] - was)); was = p[k]; } }
    while (glyf.length % 4) glyf.push(0);
  }
  loca.push(...u32(glyf.length));
  const codes = gs.slice(1).map((g, i) => [g.ch.charCodeAt(0), i + 1]), seg = [...codes, [0xffff, 0]], n = seg.length, p2 = 2 ** Math.floor(Math.log2(n)) * 2;
  const sub = [...u16(4, 16 + 8 * n, 0, n * 2, p2, Math.log2(p2 / 2), n * 2 - p2), ...seg.flatMap(([c]) => u16(c)), 0, 0, ...seg.flatMap(([c]) => u16(c)), ...seg.flatMap(([c, g]) => u16(c === 0xffff ? 1 : (g - c) & 0xffff)), ...seg.flatMap(() => [0, 0])];
  const cmap = [...u16(0, 1, 3, 1), ...u32(12), ...sub], wide = Math.max(...gs.map((g) => g.width)), avg = Math.round(gs.reduce((a, g) => a + g.width, 0) / gs.length);
  const names = ([[1, name], [2, 'Regular'], [3, name], [4, name], [5, 'Version 1.0'], [6, name.replace(/\s/g, '')]] as [number, string][]).map(([i, t]) => [i, [...t].flatMap((c) => u16(c.charCodeAt(0)))] as const); let off = 0;
  const nameT = [...u16(0, names.length, 6 + 12 * names.length), ...names.flatMap(([i, b]) => { const r = u16(3, 1, 0x409, i, b.length, off); off += b.length; return r; }), ...names.flatMap(([, b]) => b)];
  const T: [string, number[]][] = [
    ['OS/2', [...u16(4, avg, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), ...Array(10).fill(0), ...u32(3), ...u32(0), ...u32(0), ...u32(0), 70, 82, 71, 69, ...u16(0x40, 32, codes.at(-1)![0], up, -down, 0, up, down), ...u32(1), ...u32(0), ...u16(480, 700, 0, 32, 1)]],
    ['cmap', cmap], ['glyf', glyf.length ? glyf : [0, 0, 0, 0]],
    ['head', [...u32(0x10000), ...u32(0x10000), ...u32(0), ...u32(0x5f0f3cf5), ...u16(3, em), ...Array(16).fill(0), ...u16(all.x0, all.y0, all.x1, all.y1, 0, 8, 2, 1, 0)]],
    ['hhea', [...u32(0x10000), ...u16(up, -down, 0, wide, 0, 0, all.x1, 1, 0, 0, 0, 0, 0, 0, 0, gs.length)]],
    ['hmtx', hmtx], ['loca', loca], ['maxp', [...u32(0x10000), ...u16(gs.length, most, rings, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)]], ['name', nameT], ['post', [...u32(0x30000), ...u32(0), ...u16(-100, 50), ...u32(0), ...Array(16).fill(0)]]];
  const sum = (b: number[]) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
  const q = 2 ** Math.floor(Math.log2(T.length)) * 16; let at = 12 + 16 * T.length; const head = [...u32(0x10000), ...u16(T.length, q, Math.log2(q / 16), T.length * 16 - q)], body: number[] = []; let headAt = 0;
  for (const [tag, b] of T) { if (tag === 'head') headAt = at; head.push(...[...tag].map((c) => c.charCodeAt(0)), ...u32(sum(b)), ...u32(at), ...u32(b.length)); for (const x of b) body.push(x); while (body.length % 4) body.push(0); at = 12 + 16 * T.length + body.length; }
  const file = new Uint8Array(head.length + body.length); file.set(head); file.set(body, head.length);
  file.set(u32((0xb1b0afba - sum(Array.from(file))) >>> 0), headAt + 8);
  return file;
}

/* ---------------------------------------------------------------- in the browser */
const KEY = HAND_KEY;
const greyOf = (img: CanvasImageSource, w: number, h: number): Grey => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, v = new Float32Array(w * h); for (let i = 0; i < w * h; i++) v[i] = (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) / 255; return { v, w, h }; };

/** the letters written on a photographed sheet; an error that says what to do when it can't be read */
export function readSheet(img: CanvasImageSource, W: number, H: number): Glyph[] {
  const k = Math.min(1, 1300 / Math.max(W, H)), found = findCorners(evenLight(greyOf(img, Math.round(W * k), Math.round(H * k))));
  if (!found) throw new Error('je ne vois pas les quatre carrés noirs de la feuille : reprends la photo de face, feuille entière, sans ombre dessus');
  const z = Math.min(1, 3600 / Math.max(W, H)), g = greyOf(img, Math.round(W * z), Math.round(H * z)), to = planeMap(CORNERS, found.map(([x, y]) => [(x * z) / k, (y * z) / k] as Pt)), flat = new Float32Array(PAPER.w * PAPER.h);
  for (let y = 0; y < PAPER.h; y++) for (let x = 0; x < PAPER.w; x++) { const [u, v] = to(x, y), i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= g.w - 1 || j >= g.h - 1) { flat[y * PAPER.w + x] = 1; continue; } const a = u - i, b = v - j, o = j * g.w + i; flat[y * PAPER.w + x] = (g.v[o] * (1 - a) + g.v[o + 1] * a) * (1 - b) + (g.v[o + g.w] * (1 - a) + g.v[o + g.w + 1] * a) * b; }
  const list = lettersOf(evenLight({ v: flat, w: PAPER.w, h: PAPER.h }));
  if (list.length < 20) throw new Error(`je ne lis que ${list.length} lettre${list.length > 1 ? 's' : ''} : écris au feutre noir, et prends la photo en pleine lumière`);
  return list;
}

let face: FontFace | null = null;
async function setFace(file: Uint8Array) { const f = new FontFace(HAND_FONT, file as Uint8Array<ArrayBuffer>); await f.load(); if (face) document.fonts.delete(face); document.fonts.add(f); face = f; HAND_TURN.n++; }
/** the font kept in this browser, ready to be drawn with; false when there is none */
export async function loadHand(): Promise<boolean> {
  if (face) return true;
  try { const t = localStorage.getItem(KEY); if (!t) return false; await setFace(Uint8Array.from(atob(t), (c) => c.charCodeAt(0))); return true; } catch { return false; }
}
/** the letters made into the font of this browser: how many, and those that are missing */
export async function keepHand(list: Glyph[]): Promise<{ n: number; missing: string[] }> {
  const file = writeFont(withAccents(list)); await setFace(file);
  let t = ''; for (let i = 0; i < file.length; i += 32768) t += String.fromCharCode(...file.subarray(i, i + 32768));
  localStorage.setItem(KEY, btoa(t));
  return { n: list.length, missing: LETTERS.filter((l) => !list.some((g) => g.ch === l)) };
}
export function forgetHand() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } if (face) { document.fonts.delete(face); face = null; } }

/** the sheet as a page to print: a PDF of one picture */
export async function sheetPdf(): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = PAPER.w; c.height = PAPER.h; drawSheet(c.getContext('2d')!);
  const jpg = new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image illisible'))), 'image/jpeg', 0.92))).arrayBuffer()), enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = []; let n = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); n += b.length; }, obj = (i: number, head: string, data?: string | Uint8Array) => { at[i] = n; put(`${i} 0 obj\n${head}\n`); if (data !== undefined) { put('stream\n'); put(data); put('\nendstream\n'); } put('endobj\n'); };
  const draw = 'q 595 0 0 842 0 0 cm /P Do Q';
  put('%PDF-1.4\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'); obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /XObject << /P 5 0 R >> >> >>');
  obj(4, `<< /Length ${draw.length} >>`, draw); obj(5, `<< /Type /XObject /Subtype /Image /Width ${PAPER.w} /Height ${PAPER.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  const x = n; put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((i) => `${String(at[i]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(parts as Uint8Array<ArrayBuffer>[], { type: 'application/pdf' });
}

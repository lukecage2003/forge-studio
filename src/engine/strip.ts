import type { Rect } from '../types';
import type { PageImage } from './importers';
import type { PageCut } from './detect';
import { comicOrder, detectWithAI, type Box } from './panelAI';

/**
 * WEBTOONS AND MANHWAS — one long strip read by scrolling, but handed out in slices cut every so many pixels, right
 * through the drawings. The slices are put back end to end, then the strip is cut again where nothing is drawn, into
 * pages about as tall as a comic page (so every tool that reads a page sees it as well). The picture is only cut:
 * same pixels, same size. On such a page a panel is what stands between two empty stretches, with the balloons
 * floating next to it; the staging then scrolls from one to the next (engine/staging).
 */
/** columns a row is looked at: the whole analysis is counted in rows of a picture this wide */
export const COLS = 160;
export interface Rows { n: number; /** rows of one colour from side to side */ flat: Uint8Array; /** how much is drawn on each row, 0..255 */ ink: Uint8Array; /** where the drawing starts and ends on each row (columns) */ from: Uint8Array; to: Uint8Array; /** first and last rows, RGB */ first: Uint8Array; last: Uint8Array }

/** what each row holds (pure): `d` = RGBA of a picture COLS wide */
export function readRows(d: ArrayLike<number>, n: number): Rows {
  const flat = new Uint8Array(n), ink = new Uint8Array(n), from = new Uint8Array(n), to = new Uint8Array(n), row = (y: number) => { const o = new Uint8Array(COLS * 3); for (let x = 0; x < COLS; x++) for (let c = 0; c < 3; c++) o[x * 3 + c] = d[(y * COLS + x) * 4 + c]; return o; };
  for (let y = 0; y < n; y++) {
    // the paper is what both edges show; a drawing that runs off the page has none
    const at = (x: number, c: number) => d[(y * COLS + x) * 4 + c], paper = [0, 1, 2].map((c) => { const l = [0, 1, 2, 3, COLS - 4, COLS - 3, COLS - 2, COLS - 1].map((x) => at(x, c)).sort((a, b) => a - b); return (l[3] + l[4]) / 2; });
    let off = 0, a = COLS, b = 0;
    for (let x = 0; x < COLS; x++) if (Math.max(Math.abs(at(x, 0) - paper[0]), Math.abs(at(x, 1) - paper[1]), Math.abs(at(x, 2) - paper[2])) > 16) { off++; if (x < a) a = x; b = x + 1; }
    flat[y] = off <= COLS * 0.012 ? 1 : 0; ink[y] = Math.round((off / COLS) * 255); from[y] = flat[y] ? 0 : a; to[y] = flat[y] ? 0 : b;
  }
  return { n, flat, ink, from, to, first: n ? row(0) : new Uint8Array(COLS * 3), last: n ? row(n - 1) : new Uint8Array(COLS * 3) };
}
/** the drawing goes on from the last row of this slice to the first row of the next */
export function torn(a: Rows, b: Rows): boolean {
  if (!a.n || !b.n || a.flat[a.n - 1] || b.flat[0]) return false;
  let s = 0; for (let i = 0; i < a.last.length; i++) s += Math.abs(a.last[i] - b.first[i]);
  return s / a.last.length < 20;
}
/** are these pictures, in order, a strip? Very tall ones; slices of one width whose drawings go on from one to the next, or of all heights. The pages of a comic never do that */
export function isStrip(list: { w: number; h: number; rows: Rows }[]): boolean {
  if (!list.length) return false;
  if (list.filter((q) => q.h / q.w > 2.4).length >= Math.max(1, list.length * 0.4)) return true;
  const w = [...list].sort((a, b) => a.w - b.w)[list.length >> 1].w;
  if (list.length < 4 || list.filter((q) => Math.abs(q.w - w) <= 2).length < list.length * 0.8) return false;
  const tall = [...list].sort((a, b) => a.h - b.h)[list.length >> 1].h;
  if (list.every((q) => q.h >= q.w) && list.filter((q) => Math.abs(q.h - tall) > tall * 0.08).length >= list.length * 0.4) return true;
  return list.slice(1).filter((q, i) => torn(list[i].rows, q.rows)).length >= (list.length - 1) * 0.3;
}

/** the empty stretches of a strip: [first row, last row + 1] */
export function gaps(flat: ArrayLike<number>, n: number, least = 3): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < n; y++) if (flat[y]) { let e = y; while (e < n && flat[e]) e++; if (e - y >= least || !y || e === n) out.push([y, e]); y = e; }
  return out;
}
const LOW = COLS * 0.9, GOOD = COLS * 1.5, HIGH = COLS * 2.3, MOST = COLS * 5;
/** where the strip is cut into pages (rows): in the widest empty stretches, a change of scene, never through a drawing unless it goes on for five screens */
export function pagesOf(rows: { flat: ArrayLike<number>; ink: ArrayLike<number>; n: number }): [number, number][] {
  const { flat, ink, n } = rows, G = gaps(flat, n), out: [number, number][] = [], air = Math.round(COLS * 0.05);
  const add = (a: number, b: number) => { while (a < b && flat[a]) a++; while (b > a && flat[b - 1]) b--; if (b - a <= COLS * 0.06) return; let p = a, q = b; while (p > 0 && a - p < air && flat[p - 1]) p--; while (q < n && q - b < air && flat[q]) q++; out.push([p, q]); };
  let pos = 0;
  while (pos < n) {
    while (pos < n && flat[pos]) pos++;
    if (n - pos <= HIGH) { add(pos, n); break; }
    const ahead = G.filter(([a]) => a > pos + COLS * 0.2 && a < pos + MOST).map(([a, b]) => ({ a, b, h: a - pos })), fits = ahead.filter((g) => g.h >= LOW && g.h <= HIGH);
    const best = fits.sort((p, q) => score(q) - score(p))[0] ?? ahead.filter((g) => g.h > HIGH)[0] ?? ahead[ahead.length - 1];
    if (best) { add(pos, best.a); pos = best.b; continue; }
    // nothing empty for five screens: where the least is drawn
    let y = Math.round(pos + COLS * 2.2); for (let k = y; k < Math.min(n, pos + MOST); k++) if (ink[k] < ink[y]) y = k;
    out.push([pos, y]); pos = y;
  }
  return out;
  function score(g: { a: number; b: number; h: number }) { return Math.min(g.b - g.a, COLS * 1.2) / COLS - (Math.abs(g.h - GOOD) / COLS) * 0.3; }
}

/** a stretch of drawing between two empty ones, in rows and columns */
export interface Band { y0: number; y1: number; x0: number; x1: number; /** only balloons, a narration, a sound */ talk?: boolean }
export function bandsOf(rows: Rows): Band[] {
  const out: Band[] = [];
  for (let y = 0; y < rows.n; y++) if (!rows.flat[y]) {
    let e = y, x0 = COLS, x1 = 0, quiet = 0;
    // one or two empty rows inside a drawing are not a gap
    for (; e < rows.n && quiet < 3; e++) { if (rows.flat[e]) quiet++; else { quiet = 0; x0 = Math.min(x0, rows.from[e]); x1 = Math.max(x1, rows.to[e]); } }
    e -= quiet;
    if (e - y >= COLS * 0.03) out.push({ y0: y, y1: e, x0, x1 });
    y = e;
  }
  return out;
}
/** the panels: each drawing with the balloons that float next to it */
export function joinTalk(bands: Band[]): Band[] {
  const art = bands.filter((b) => !b.talk);
  if (!art.length) return bands.length ? [bands.reduce(both)] : [];
  const out = art.map((b) => ({ ...b }));
  for (const t of bands.filter((b) => b.talk)) {
    const far = (b: Band) => Math.max(b.y0 - t.y1, t.y0 - b.y1), i = art.reduce((k, b, j) => (far(b) < far(art[k]) ? j : k), 0);
    // further away they would only bring emptiness into the picture
    if (far(art[i]) <= COLS * 0.3) out[i] = both(out[i], t);
  }
  return out.sort((a, b) => a.y0 - b.y0).map(({ talk: _, ...b }) => b);
  function both(a: Band, b: Band): Band { return { y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1) }; }
}
const inside = (a: Rect, b: Rect) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.max(1, a.w * a.h) : 0; };
/** the panels of a page of strip, in page pixels (pure): the empty stretches first, the panels the AI sees inside a stretch when several share it */
export function stripPanels(rows: Rows, width: number, height: number, seen: { panels: Box[]; bubbles: Box[]; texts?: Box[] } | null): Rect[] {
  const k = width / COLS, talk = [...(seen?.bubbles ?? []), ...(seen?.texts ?? [])].filter((b) => b.s >= 0.35), box = (b: Band): Rect => ({ x: b.x0 * k, y: b.y0 * k, w: (b.x1 - b.x0) * k, h: (b.y1 - b.y0) * k });
  const bands = bandsOf(rows).map((b) => { let ink = 0; for (let y = b.y0; y < b.y1; y++) ink += rows.ink[y]; const share = ink / 255 / (b.y1 - b.y0), r = box(b), said = talk.reduce((n, t) => n + inside(r, t), 0); return { ...b, talk: said > 0.5 || (share < 0.14 && b.y1 - b.y0 < COLS * 0.6) }; });
  return joinTalk(bands).flatMap((b) => {
    const r = box(b), own = (seen?.panels ?? []).filter((q) => q.s >= 0.35 && inside(q, r) > 0.85 && q.w * q.h > r.w * r.h * 0.1).filter((q, i, l) => !l.some((o, j) => j !== i && o.w * o.h >= q.w * q.h && inside(q, o) > 0.7)), covered = own.reduce((n, q) => n + inside(r, q), 0);
    if (own.length > 1 && covered > 0.7) {
      const l: Rect[] = own.map(({ x, y, w, h }) => ({ x, y, w, h })), far = (q: Rect, t: Rect) => Math.max(0, q.y - t.y - t.h, t.y - q.y - q.h) + Math.max(0, q.x - t.x - t.w, t.x - q.x - q.w);
      // a balloon that floats above or below them stays with the nearest
      for (const t of talk) if (inside(t, r) > 0.8 && !l.some((q) => inside(t, q) > 0.9)) { const i = l.reduce((k, q, j) => (far(q, t) < far(l[k], t) ? j : k), 0), q = l[i], x = Math.min(q.x, t.x), y = Math.min(q.y, t.y); l[i] = { x, y, w: Math.max(q.x + q.w, t.x + t.w) - x, h: Math.max(q.y + q.h, t.y + t.h) - y }; }
      return comicOrder(l);
    }
    return [r];
  }).map((r) => { const x = Math.max(0, r.x <= k * 1.5 ? 0 : r.x - k), y = Math.max(0, r.y - k), x1 = r.x + r.w >= width - k * 1.5 ? width : r.x + r.w + k; return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.min(width, x1) - x), h: Math.round(Math.min(height, r.y + r.h + k) - y) }; }).filter((r) => r.w > width * 0.1 && r.h > width * 0.06);
}

/* ---------------------------------------------------------------- pictures */
function rowsFrom(img: CanvasImageSource, w: number, h: number): Rows {
  const n = Math.max(1, Math.round((h * COLS) / w)), c = document.createElement('canvas'), at = 4096; c.width = COLS;
  // a very long picture is read in stretches: a canvas has a limit
  const d = new Uint8ClampedArray(COLS * n * 4);
  for (let y = 0; y < n; y += at) { const k = Math.min(at, n - y); c.height = k; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, (y * h) / n, w, (k * h) / n, 0, 0, COLS, k); d.set(x.getImageData(0, 0, COLS, k).data, y * COLS * 4); }
  return readRows(d, n);
}
/** the panels of a page cut from a strip */
export async function cutStrip(key: string, img: CanvasImageSource, width: number, height: number): Promise<PageCut & { by: 'ia' | 'algo'; bubbles: number }> {
  const seen = await detectWithAI(key, img, width, height).catch(() => null), rects = stripPanels(rowsFrom(img, width, height), width, height, seen), bubbles = seen ? seen.bubbles.filter((b) => b.s >= 0.35).length : -1;
  return { rects: rects.length ? rects : [{ x: 0, y: 0, w: width, h: height }], kind: 'panels', note: 'bande verticale : une case entre deux vides', diag: { n: rects.length }, by: seen ? 'ia' : 'algo', bubbles };
}
/** the pictures of an import, each strip among them cut again at the right places; everything else is given back as it is */
export async function joinStrips(pages: PageImage[], progress?: (label: string) => void): Promise<PageImage[]> {
  const out: PageImage[] = [];
  for (const source of new Set(pages.map((q) => q.source))) {
    const mine = pages.filter((q) => q.source === source), list: { w: number; h: number; rows: Rows }[] = [];
    try {
      for (const q of mine) { const b = await createImageBitmap(q.blob); list.push({ w: b.width, h: b.height, rows: rowsFrom(b, b.width, b.height) }); b.close(); if (list.length === 12 && !isStrip(list) && !list.some((x, i) => i && torn(list[i - 1].rows, x.rows))) break; }
      if (list.length < mine.length || !isStrip(list)) { out.push(...mine); continue; }
      out.push(...(await recut(mine, list, progress)));
    } catch { out.push(...mine); }
  }
  return out;
}
async function recut(mine: PageImage[], list: { w: number; h: number; rows: Rows }[], progress?: (label: string) => void): Promise<PageImage[]> {
  const n = list.reduce((s, q) => s + q.rows.n, 0), flat = new Uint8Array(n), ink = new Uint8Array(n), width = [...list].sort((a, b) => b.h - a.h)[0].w, start: number[] = [];
  let y = 0; for (const q of list) { start.push(y); flat.set(q.rows.flat, y); ink.set(q.rows.ink, y); y += q.rows.n; }
  const cuts = pagesOf({ flat, ink, n }), out: PageImage[] = [], open = new Map<number, ImageBitmap>();
  for (const [i, [a, b]] of cuts.entries()) {
    progress?.(`Bande verticale : découpe aux bons endroits ${i + 1} / ${cuts.length}…`);
    const parts = list.flatMap((q, k) => { const p0 = Math.max(a, start[k]), p1 = Math.min(b, start[k] + q.rows.n); return p1 > p0 ? [{ k, sy: ((p0 - start[k]) * q.h) / q.rows.n, sh: ((p1 - p0) * q.h) / q.rows.n, z: width / q.w }] : []; });
    const c = document.createElement('canvas'); c.width = width; c.height = Math.round(parts.reduce((s, q) => s + Math.round(q.sh * q.z), 0));
    const x = c.getContext('2d')!; let at = 0;
    for (const [k, bmp] of open) if (k < parts[0].k) { bmp.close(); open.delete(k); }
    for (const q of parts) { if (!open.has(q.k)) open.set(q.k, await createImageBitmap(mine[q.k].blob)); const h = Math.round(q.sh * q.z), sy = Math.round(q.sy); x.drawImage(open.get(q.k)!, 0, sy, list[q.k].w, Math.min(Math.round(q.sh), list[q.k].h - sy), 0, at, width, h); at += h; }
    // without loss: the same pixels
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((f) => (f ? ok(f) : no(new Error('image trop grande'))), 'image/webp', 1));
    out.push({ ...mine[0], name: `${mine[0].source === 'images' ? 'bande' : mine[0].source} ${String(i + 1).padStart(2, '0')}`, blob, srcIndex: i, srcCount: cuts.length, hint: undefined, strip: true });
  }
  for (const bmp of open.values()) bmp.close();
  return out;
}

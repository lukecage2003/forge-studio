/**
 * THE COVER OPENS THE VIDEO — the title printed on the real cover comes off the paper and towards the viewer, then goes
 * past him, and the story starts. The letters are the ones that were printed (engine/coverTitle); only what they hid
 * is filled, from what surrounds them. A cover whose title does not stand out is shown as it is.
 */
import { idb } from '../lib/db';
import type { Page, Project, Rect, Shot } from '../types';
import { coverTitle } from './coverTitle';
import { getImage, notifyMedia, type ImageAsset } from './media';
import { sharpest } from './upscale';

export interface CoverParts { /** the letters alone, and their dark side */ title: HTMLCanvasElement; side: HTMLCanvasElement; /** the cover where they were */ bare: HTMLCanvasElement; /** in page px */ box: Rect; /** the squares of the box that hold ink, as shares of it */ ink: { x: number; y: number }[]; /** the faces drawn on the cover, page px */ faces: Rect[] }
type Box = { x: number; y: number; w: number; h: number };
const cache = new Map<string, CoverParts | 'pending' | 'none'>(), jobs = new Map<string, Promise<void>>();
const pageOf = (p: Project, s: Shot) => p.pages.find((g) => g.id === s.pageId);
const sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return { c, x: c.getContext('2d', { willReadFrequently: true })! }; };

export function coverFor(p: Project, s: Shot): CoverParts | null { const g = pageOf(p, s), v = g && cache.get(g.fine ?? g.mediaId); return v && typeof v === 'object' ? v : null; }
export async function ensureCover(p: Project, s: Shot): Promise<void> {
  const g = pageOf(p, s), page = g && getImage(g.mediaId), k = g && (g.fine ?? g.mediaId); if (!g || !page || !k) return;
  if (cache.has(k)) return jobs.get(k);
  cache.set(k, 'pending');
  const job = make(p, g, page, k).catch((e) => { console.warn('Titre de couverture :', (e as Error).message); cache.set(k, 'none'); }).finally(() => { jobs.delete(k); notifyMedia(); }); jobs.set(k, job);
  return job;
}

/** how wide the cover is looked at, and how far down a title is searched */
const LOOK = 900, DEEP = 0.55;
interface Kept { v: 1; box: Rect | null; ink: { x: number; y: number }[]; title: Blob | null; bare: Blob | null; faces: Rect[] }
async function make(p: Project, g: Page, page: ImageAsset, k: string): Promise<void> {
  const id = 'couverture:' + k, had = await idb.get<Kept>('media', id).catch(() => undefined);
  if (had?.v === 1) { cache.set(k, had.box && had.title && had.bare ? { box: had.box, ink: had.ink, faces: had.faces, bare: await read(had.bare), ...sided(await read(had.title)) } : 'none'); return; }
  const { img, k: q } = sharpest(g, page), z = LOOK / g.width, small = sheet(LOOK, g.height * z * DEEP), keep = (v: Kept) => void idb.put('media', id, v).catch(() => undefined);
  small.x.imageSmoothingQuality = 'high'; small.x.drawImage(img, 0, 0, g.width * q, (small.c.height / z) * q, 0, 0, small.c.width, small.c.height);
  const w = small.c.width, h = small.c.height, found = coverTitle(small.x.getImageData(0, 0, w, h).data, w, h);
  if (!found) { cache.set(k, 'none'); keep({ v: 1, box: null, ink: [], title: null, bare: null, faces: [] }); return; }
  const faces: Rect[] = (g.faces?.length ? g.faces : await (await import('./drawnFaces')).drawnFaces(page.img, page.width, page.height).catch(() => [])).map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h }));
  // a margin around the letters, for the paper that is filled under them
  const m = Math.round(found.box.h * 0.12 + 10), b: Box = { x: Math.max(0, found.box.x - m), y: Math.max(0, found.box.y - m), w: 0, h: 0 }; b.w = Math.min(w, found.box.x + found.box.w + m) - b.x; b.h = Math.min(h, found.box.y + found.box.h + m) - b.y;
  const box: Rect = { x: b.x / z, y: b.y / z, w: b.w / z, h: b.h / z }, scale = Math.min(q * 2, 1500 / Math.max(box.w, box.h)), W = Math.round(box.w * scale), H = Math.round(box.h * scale);
  const art = sheet(W, H); art.x.imageSmoothingQuality = 'high'; art.x.drawImage(img, box.x * q, box.y * q, box.w * q, box.h * q, 0, 0, W, H);
  const shape = sheet(b.w, b.h), px = shape.x.createImageData(b.w, b.h), ink: Kept['ink'] = [], cells = new Set<number>();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (found.mask[(y + b.y) * w + x + b.x]) { px.data[(y * b.w + x) * 4 + 3] = 255; cells.add(Math.floor((y / b.h) * 24) * 24 + Math.floor((x / b.w) * 24)); }
  shape.x.putImageData(px, 0, 0); for (const c of cells) ink.push({ x: ((c % 24) + 0.5) / 24, y: (Math.floor(c / 24) + 0.5) / 24 });
  // the letters: the mask made as large as the scan, its edge kept narrow
  const cut = sheet(W, H); cut.x.imageSmoothingQuality = 'high'; cut.x.filter = `blur(${Math.max(0.6, scale / z / 1.8)}px)`; cut.x.drawImage(shape.c, 0, 0, W, H); cut.x.filter = 'none';
  // along the edge, each pixel of the scan says how much of the letter it holds
  const edge = cut.x.getImageData(0, 0, W, H), scan = art.x.getImageData(0, 0, W, H).data, far = (i: number, q: number[]) => Math.hypot(scan[i] - q[0], scan[i + 1] - q[1], scan[i + 2] - q[2]);
  for (let i = 0; i < edge.data.length; i += 4) { const v = edge.data[i + 3] / 255; if (v <= 0.06 || v >= 0.94) { edge.data[i + 3] = v < 0.5 ? 0 : 255; continue; } const a = far(i, found.ink), b = far(i, found.back), own = Math.max(0, Math.min(1, (b / Math.max(1, a + b) - 0.38) * 4)), side = Math.max(0, Math.min(1, (v - 0.25) * 2)); edge.data[i + 3] = 255 * Math.min(1, own * Math.min(1, v * 2.4) * 0.6 + side * 0.4 + (own > 0.7 && v > 0.4 ? 0.4 : 0)); }
  // then a clean line, as a blade would leave: the grain of the paper is no part of the shape
  const line = sheet(W, H), a0 = Math.max(1, W / 420); cut.x.putImageData(edge, 0, 0); line.x.filter = `blur(${a0}px)`; line.x.drawImage(cut.c, 0, 0);
  const l = line.x.getImageData(0, 0, W, H); for (let i = 3; i < l.data.length; i += 4) l.data[i] = Math.max(0, Math.min(255, (l.data[i] - 128) * a0 * 2.2 + 118)); cut.x.putImageData(l, 0, 0);
  const title = sheet(W, H); title.x.drawImage(art.c, 0, 0); title.x.globalCompositeOperation = 'destination-in'; title.x.drawImage(cut.c, 0, 0);
  // what they hid: wider than them, so that nothing of their colour is left around
  const hole = sheet(W, H), wide = Math.max(4, W / 80); for (const r of [wide, wide / 2]) for (let i = 0; i < 16; i++) hole.x.drawImage(cut.c, Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r); hole.x.drawImage(cut.c, 0, 0);
  const [{ fillHole }, { spread }] = await Promise.all([import('./lama'), import('./alivePrep')]), all = { x: 0, y: 0, w: W, h: H };
  const fill = (p.look?.parallaxFill === 'blur' ? null : await fillHole(art.c, all, 1, hole.c, all).catch(() => null)) ?? spread(art.c, hole.c, all);
  const patch = sheet(W, H), soft = sheet(W, H); patch.x.imageSmoothingQuality = 'high'; patch.x.drawImage(fill, 0, 0, W, H); soft.x.filter = 'blur(1.5px)'; for (let i = 0; i < 2; i++) soft.x.drawImage(hole.c, 0, 0);
  patch.x.globalCompositeOperation = 'destination-in'; patch.x.drawImage(soft.c, 0, 0);
  cache.set(k, { box, ink, faces, bare: patch.c, ...sided(title.c) });
  keep({ v: 1, box, ink, faces, title: await blob(title.c), bare: await blob(patch.c) });
}
const blob = (c: HTMLCanvasElement) => new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
async function read(b: Blob): Promise<HTMLCanvasElement> { const m = await createImageBitmap(b), s = sheet(m.width, m.height); s.x.drawImage(m, 0, 0); m.close(); return s.c; }
/** the letters are cut in something thick: the same, much darker, for their sides */
function sided(title: HTMLCanvasElement): { title: HTMLCanvasElement; side: HTMLCanvasElement } {
  const s = sheet(title.width, title.height); s.x.drawImage(title, 0, 0); s.x.globalCompositeOperation = 'source-atop'; s.x.fillStyle = 'rgba(8,6,10,0.72)'; s.x.fillRect(0, 0, s.c.width, s.c.height); return { title, side: s.c };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** seconds: the title comes off the paper, and at the very end goes past the viewer */
export const COVER_TIME = { off: 0.55, past: 0.3 };
/**
 * Pure: how large and where the title stands once in front of the cover — as large as it can be inside the picture without
 * hiding a face, `most` being where the scan stops being sharp.
 */
export function titlePlace(box: Rect, ink: { x: number; y: number }[], view: Rect, faces: Rect[], most: number): { s: number; cx: number; cy: number } {
  const seen = faces.filter((f) => f.w * f.h > view.w * view.h * 0.0012), at = { cx: box.x + box.w / 2, cy: box.y + box.h / 2 }, edge = view.w * 0.05;
  const put = (s: number) => { const w = box.w * s, h = box.h * s; return { s, cx: clamp(at.cx, view.x + edge + w / 2, view.x + view.w - edge - w / 2), cy: clamp(at.cy, view.y + edge * 1.6 + h / 2, view.y + view.h - edge - h / 2) }; };
  const hides = (q: { s: number; cx: number; cy: number }) => seen.some((f) => ink.some((i) => { const x = q.cx + (i.x - 0.5) * box.w * q.s, y = q.cy + (i.y - 0.5) * box.h * q.s; return x > f.x && x < f.x + f.w && y > f.y && y < f.y + f.h; }));
  const top = Math.max(1.06, Math.min(most, (view.w - edge * 2) / box.w, 2.4));
  for (let s = top; s > 1.12; s -= 0.04) { const q = put(s); if (!hides(q)) return q; }
  return put(Math.min(top, 1.12));
}

/** over the cover, in page px; `t` seconds since it comes off (negative: still printed), `left` seconds before the next picture */
export function drawCover(c: CanvasRenderingContext2D, A: CoverParts, view: Rect, most: number, t: number, left: number): void {
  if (t <= 0) return;
  const { box } = A, to = titlePlace(box, A.ink, view, A.faces, most), k = clamp(t / COVER_TIME.off, 0, 1), out = 1 - (1 - k) ** 3, gone = clamp(1 - left / COVER_TIME.past, 0, 1), past = gone * gone * gone;
  c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(A.bare, box.x, box.y, box.w, box.h);
  // the cover falls a little into the dark behind it
  c.fillStyle = `rgba(5,5,9,${0.3 * out * (1 - past)})`; c.fillRect(view.x - 4, view.y - 4, view.w + 8, view.h + 8);
  // it never stops: slowly nearer, then past the lens
  const s = lerp(1, to.s, out) * (1 + 0.022 * Math.max(0, t - COVER_TIME.off * 0.5)) * (1 + past * 3.2), cx = lerp(lerp(box.x + box.w / 2, to.cx, out), view.x + view.w / 2, past), cy = lerp(lerp(box.y + box.h / 2, to.cy, out), view.y + view.h * 0.44, past);
  const mid = { x: view.x + view.w / 2, y: view.y + view.h / 2 }, high = out * Math.max(0.35, to.s - 1), at = (img: HTMLCanvasElement, n: number, dx = 0, dy = 0) => {
    // seen in perspective: what is farther is smaller, and nearer the middle of the picture
    const x = mid.x + (cx - mid.x) * n + dx, y = mid.y + (cy - mid.y) * n + dy, w = box.w * s * n, h = box.h * s * n; c.drawImage(img, x - w / 2, y - h / 2, w, h);
  };
  if (out > 0.02 && past < 0.9) {
    // its shadow on the cover: further and softer as it comes nearer
    c.save(); c.globalAlpha = 0.62 * Math.min(1, out * 2.4) * (1 - past); c.filter = 'brightness(0) blur(' + (2 + high * 11).toFixed(1) + 'px)'; at(A.side, 1 - 0.02 * high, box.h * 0.05 * high, box.h * 0.13 * high); c.restore();
  }
  const thick = 0.03 * out, n = Math.max(1, Math.round(9 * out)); c.globalAlpha = 1 - past * past;
  for (let i = 0; i < n; i++) at(A.side, 1 - thick * (1 - i / n));
  at(A.title, 1);
  c.restore();
}

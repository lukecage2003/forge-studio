import type { Page, Project, Rect, Shot } from '../types';
import { getImage, notifyMedia, type ImageAsset } from './media';
import { sharpest } from './upscale';
import { cutoutOf, depthOf, hasWebGPU } from './vision';
import { hashSeed } from './rng';
import { idb } from '../lib/db';
import { fillHole, holeBox, lamaAllowed } from './lama';
import { pageBudget, toSleep } from './pageMemory';

/**
 * 2.5D motion-comic layers for a panel: the closest elements (characters,
 * foreground) are lifted onto their own layer using the depth map, and the
 * hole they leave in the background is filled from the surroundings, so the two
 * layers can drift apart without ghosting: redrawn by LaMa (lama.ts) when the
 * PC has a graphics card, a soft blur otherwise. Only what the character hid is
 * filled; the drawing itself is never touched.
 */
export interface Layers { fg: HTMLCanvasElement; bg: HTMLCanvasElement; /** the middle of the figure (0..1 of the panel) */ at: { x: number; y: number }; /** the scenery out of focus, made when first asked for */ soft?: HTMLCanvasElement; /** the scenery behind was redrawn: the layers may part further */ redrawn?: boolean }
const cache = new Map<string, Layers | 'pending' | 'none'>();
/** the panels looked at the latest come last; a lifted panel weighs up to 30 MB, so the oldest ones go (their outline stays in the browser: they come back in a moment) */
const seen = new Map<string, true>();
const layerBudget = pageBudget(typeof navigator === 'undefined' ? null : (navigator as Navigator & { deviceMemory?: number }).deviceMemory) * 0.6;
const weigh = (L: Layers) => (L.fg.width * L.fg.height + L.bg.width * L.bg.height) * 4;
function keepLayers(k: string, v: Layers | 'none') {
  cache.set(k, v);
  if (v === 'none') return;
  seen.delete(k); seen.set(k, true);
  const all = [...seen.keys()].flatMap((id, used) => { const L = cache.get(id); return L && L !== 'pending' && L !== 'none' ? [{ id, bytes: weigh(L), used }] : []; });
  for (const id of toSleep(all, layerBudget, new Set([k]))) { cache.delete(id); seen.delete(id); }
}
/** in memory, a change of filling builds the layers again */
const memo = (p: Project, k: string) => `${p.look?.parallaxFill ?? 'auto'}|${k}`;
const key = (mediaId: string, r: Rect) => `${mediaId}:${Math.round(r.x)}:${Math.round(r.y)}:${Math.round(r.w)}:${Math.round(r.h)}`;

/** the panel the figure is lifted from: the shot's own, or the one it films inside its page (engine/relief) */
const region = (s: Shot): Rect => s.relief?.rect ?? s.rect;
/** another figure shown by hand in the same panel is another cut-out */
const shown = (s: Shot) => (s.relief?.by ? ':' + hashSeed(JSON.stringify(s.relief.by)) : '');
/** 2.5D is for one panel, never a whole page (several panels would drift apart) */
function oneImage(p: Project, s: Shot) {
  const pg = p.pages.find((x) => x.id === s.pageId);
  if (!pg) return null;
  if (s.relief) return pg;
  // filmed along a path with no relief of its own: nothing would be drawn from the layers
  if (s.path?.length) return null;
  const share = (s.rect.w * s.rect.h) / Math.max(1, pg.width * pg.height);
  // a whole page is often several panels the detector could not split: parallax only on a real panel
  return share > 0.6 ? null : pg;
}

export function layersFor(p: Project, s: Shot): Layers | null {
  const pg = oneImage(p, s);
  if (!pg) return null;
  const v = cache.get(memo(p, key(pg.fine ?? pg.mediaId, region(s)) + shown(s)));
  return v && v !== 'pending' && v !== 'none' ? v : null;
}

/** the scenery out of focus (half size: a blur has no detail to lose) */
export function softOf(L: Layers): HTMLCanvasElement {
  if (L.soft) return L.soft;
  const c = document.createElement('canvas'); c.width = Math.max(4, L.bg.width >> 1); c.height = Math.max(4, L.bg.height >> 1);
  const x = c.getContext('2d')!, b = Math.max(1.5, Math.min(c.width, c.height) / 90);
  // drawn a little larger, so that the blur has no dark rim on the sides of the panel
  x.drawImage(L.bg, 0, 0, c.width, c.height);
  x.filter = `blur(${b}px)`; x.drawImage(L.bg, -b * 2, -b * 2, c.width + b * 4, c.height + b * 4);
  return (L.soft = c);
}

/** the depth of a whole panel (white = near), kept in the browser once worked out */
export async function depthMap(p: Project, s: Shot, onLoad?: (pr: number) => void): Promise<HTMLCanvasElement | null> {
  const pg = p.pages.find((x) => x.id === s.pageId), a = pg && getImage(pg.mediaId);
  if (!pg || !a) return null;
  const k = key(pg.fine ?? pg.mediaId, s.rect), had = await storedDepth(k);
  if (had) return had;
  const d = await depthOf(a.img, s.rect, onLoad);
  if (d) void storeDepth(k, d);
  return d;
}

/** being worked out right now: whoever needs the same panel waits for it (the export must never draw without it) */
const jobs = new Map<string, Promise<void>>();
export async function ensureLayers(p: Project, s: Shot, onLoad?: (pr: number) => void): Promise<void> {
  if (s.stage?.cover) return (await import('./coverShot')).ensureCover(p, s);
  if (s.stage?.moment?.kind === 'vit' || s.stage?.moment?.kind === 'grand') return (await import('./aliveShot')).ensureAlive(p, s, onLoad);
  if (s.stage?.moment?.kind === 'relief') return (await import('./deep')).ensureDeep(p, s, onLoad);
  const pg = oneImage(p, s);
  const a = pg && getImage(pg.mediaId);
  if (!pg || !a) return;
  const id = memo(p, key(pg.fine ?? pg.mediaId, region(s)) + shown(s));
  if (cache.get(id) === 'pending') return jobs.get(id);
  const job = makeLayers(p, s, pg, a, onLoad).finally(() => { if (jobs.get(id) === job) jobs.delete(id); });
  jobs.set(id, job);
  return job;
}
async function makeLayers(p: Project, s: Shot, pg: Page, a: ImageAsset, onLoad?: (pr: number) => void): Promise<void> {
  const k = key(pg.fine ?? pg.mediaId, region(s)) + shown(s);
  const mk = memo(p, k), r = region(s);
  if (cache.has(mk)) { if (seen.delete(mk)) seen.set(mk, true); return; }
  cache.set(mk, 'pending');
  try {
    // with a graphics card: the character's real silhouette (BiRefNet cut-out) is the front layer,
    // sharper than a depth threshold; otherwise (or if it finds no clear figure) the depth map
    let L: Layers | null = null;
    if (s.relief) {
      // filmed inside the page: a real outline or nothing (a depth map cuts through heads and arms, and here it would show)
      const { figureOf } = await import('./figure'), id = 'fig1:' + k;
      const fig = (await storedDepth(id)) ?? (await figureOf(k, a.img, r, pg.faces ?? (await (await import('./drawnFaces')).drawnFaces(a.img, a.width, a.height).catch(() => [])), s.relief.by, pg.bodies));
      if (fig) void storeDepth(id, fig);
      const cut = fig ?? (await hasWebGPU() ? alphaToGrey(await cutoutOf(a.img, r, onLoad)) : null);
      const own = cut && await build(sharpest(pg, a), r, cut, s.balloons ?? [], true, (await lamaAllowed(p.look?.parallaxFill)) ? k : null, s.relief.by ? 0.01 : 0.04);
      keepLayers(mk, own ?? 'none');
      if (own) notifyMedia();
      return;
    }
    const redraw = (await lamaAllowed(p.look?.parallaxFill)) ? k : null;
    if (p.look?.parallaxCut !== 'depth' && (p.look?.parallaxCut === 'cutout' || await hasWebGPU())) {
      const cut = (await storedDepth('cut:' + k)) ?? (await cutoutOf(a.img, r, onLoad).then((c) => { const m = alphaToGrey(c); void storeDepth('cut:' + k, m); return m; }).catch(() => null));
      if (cut) L = await build(sharpest(pg, a), r, cut, s.balloons ?? [], true, redraw);
    }
    if (!L) {
      const depth = (await storedDepth(k)) ?? (await depthOf(a.img, r, onLoad).then((d) => { if (d) void storeDepth(k, d); return d; }));
      if (!depth) { cache.set(mk, 'none'); return; }
      L = await build(sharpest(pg, a), r, depth, s.balloons ?? [], false, redraw);
    }
    keepLayers(mk, L ?? 'none');
    if (L) notifyMedia();
  } catch {
    cache.set(mk, 'none');
  }
}

/*
 * The depth map is the only costly part (the local depth model, about a second per
 * panel without a graphics card): it is kept in the browser, a small grey picture per
 * panel, so the first export after a reload does not run the model again.
 */
async function storedDepth(k: string): Promise<HTMLCanvasElement | null> {
  try {
    const b = await idb.get<Blob>('media', 'depth:' + k);
    if (!b) return null;
    const bmp = await createImageBitmap(b);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
    return c;
  } catch { return null; }
}
export async function storeDepth(k: string, c: HTMLCanvasElement) {
  try { const b = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png')); if (b) await idb.put('media', 'depth:' + k, b); } catch { /* storage full: computed again next time */ }
}

/** the biggest solid part holds most of the foreground (coarse grid): a real figure, not speckle */
function compact(d: Uint8ClampedArray, W: number, H: number): boolean {
  const S = 6, gw = Math.ceil(W / S), gh = Math.ceil(H / S), on = new Uint8Array(gw * gh);
  let total = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (d[(Math.min(H - 1, y * S) * W + Math.min(W - 1, x * S)) * 4 + 3] > 127) { on[y * gw + x] = 1; total++; }
  if (!total) return false;
  const seen = new Uint8Array(gw * gh); let best = 0; const q: number[] = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || seen[i]) continue;
    let n = 0; seen[i] = 1; q.push(i);
    while (q.length) { const j = q.pop()!; n++; const x = j % gw; for (const k of [x > 0 ? j - 1 : -1, x < gw - 1 ? j + 1 : -1, j - gw, j + gw]) if (k >= 0 && k < on.length && on[k] && !seen[k]) { seen[k] = 1; q.push(k); } }
    best = Math.max(best, n);
  }
  return best / total >= 0.6;
}

/**
 * push-pull fill: at a small size, the pixels outside the (widened) subject are averaged down a
 * pyramid, then every hidden pixel takes the colour of its level below — the scenery around,
 * smoothly; returned at full size
 */
function inpaint(img: CanvasImageSource, r: Rect, hole: HTMLCanvasElement, W: number, H: number): HTMLCanvasElement {
  const k = Math.min(1, 384 / Math.max(W, H));
  const w = Math.max(4, Math.round(W * k)), h = Math.max(4, Math.round(H * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h);
  const m = document.createElement('canvas'); m.width = w; m.height = h;
  const mx = m.getContext('2d', { willReadFrequently: true })!; mx.drawImage(hole, 0, 0, w, h);
  const md = mx.getImageData(0, 0, w, h).data;
  // level 0: colour × weight (weight = visible scenery)
  type Lv = { w: number; h: number; c: Float32Array; a: Float32Array };
  const l0: Lv = { w, h, c: new Float32Array(w * h * 3), a: new Float32Array(w * h) };
  for (let i = 0; i < w * h; i++) { const a = 1 - md[i * 4 + 3] / 255; l0.a[i] = a; for (let j = 0; j < 3; j++) l0.c[i * 3 + j] = px.data[i * 4 + j] * a; }
  const lv: Lv[] = [l0];
  while (lv[lv.length - 1].w > 1 || lv[lv.length - 1].h > 1) {
    const p = lv[lv.length - 1], nw = Math.max(1, Math.ceil(p.w / 2)), nh = Math.max(1, Math.ceil(p.h / 2));
    const n: Lv = { w: nw, h: nh, c: new Float32Array(nw * nh * 3), a: new Float32Array(nw * nh) };
    for (let y = 0; y < p.h; y++) for (let X = 0; X < p.w; X++) { const s = y * p.w + X, d = (y >> 1) * nw + (X >> 1); n.a[d] += p.a[s]; for (let j = 0; j < 3; j++) n.c[d * 3 + j] += p.c[s * 3 + j]; }
    // normalise to a weighted mean, capped weight (a fully visible cell counts 1)
    for (let i = 0; i < nw * nh; i++) { const a = n.a[i]; if (a > 0) { for (let j = 0; j < 3; j++) n.c[i * 3 + j] /= a; n.a[i] = Math.min(1, a); for (let j = 0; j < 3; j++) n.c[i * 3 + j] *= n.a[i]; } }
    lv.push(n);
  }
  // pull: coarse to fine, the missing weight takes the coarser level's colour
  for (let L = lv.length - 2; L >= 0; L--) {
    const f = lv[L], g = lv[L + 1];
    for (let y = 0; y < f.h; y++) for (let X = 0; X < f.w; X++) {
      const i = y * f.w + X, gi = (y >> 1) * g.w + (X >> 1), ga = g.a[gi] || 1e-6, miss = 1 - f.a[i];
      if (miss <= 0) continue;
      for (let j = 0; j < 3; j++) f.c[i * 3 + j] += miss * (g.c[gi * 3 + j] / ga);
      f.a[i] = 1;
    }
  }
  for (let i = 0; i < w * h; i++) { for (let j = 0; j < 3; j++) px.data[i * 4 + j] = l0.c[i * 3 + j]; px.data[i * 4 + 3] = 255; }
  x.putImageData(px, 0, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const ox = out.getContext('2d')!; ox.imageSmoothingQuality = 'high'; ox.filter = `blur(${Math.max(1, W / 400)}px)`;
  ox.drawImage(c, 0, 0, W, H);
  return out;
}

/** a cut-out (transparent background) as a grey mask: white = the character */
function alphaToGrey(c: HTMLCanvasElement): HTMLCanvasElement {
  const x = c.getContext('2d', { willReadFrequently: true })!, id = x.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < id.data.length; i += 4) { const a = id.data[i + 3]; id.data[i] = id.data[i + 1] = id.data[i + 2] = a; id.data[i + 3] = 255; }
  const m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
  m.getContext('2d')!.putImageData(id, 0, 0);
  return m;
}

async function build(art: { img: CanvasImageSource; k: number }, r: Rect, depth: HTMLCanvasElement, balloons: Rect[] = [], silhouette = false, redraw: string | null = null, least = 0): Promise<Layers | null> {
  // long pixel passes: the interface gets a frame between each (preview and live view stay fluid)
  const { yieldToUI } = await import('./resources');
  // full resolution of the panel (up to 2400 px): a zoomed 2.5D shot is as sharp as the plain one
  const k = Math.min(art.k, 2400 / Math.max(r.w, r.h));
  // the same frame, in the pixels of the picture it is cut from (the page, or its enlarged copy)
  const img = art.img, q: Rect = { x: r.x * art.k, y: r.y * art.k, w: r.w * art.k, h: r.h * art.k };
  const W = Math.max(8, Math.round(r.w * k)), H = Math.max(8, Math.round(r.h * k));
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  // depth → foreground mask (closest ~35 % of the panel), feathered
  const dm = mk(), dx = dm.getContext('2d', { willReadFrequently: true })!;
  dx.drawImage(depth, 0, 0, W, H);
  const id = dx.getImageData(0, 0, W, H);
  const vals: number[] = [];
  for (let i = 0; i < W * H; i += 7) vals.push(id.data[i * 4]);
  vals.sort((a, b) => a - b);
  // a silhouette is already black and white: its own edge, not the closest 35 %
  const thr = silhouette ? 128 : vals[Math.floor(vals.length * 0.65)];
  const lo = thr - 12, hi = thr + 12;
  let fgN = 0, sx = 0, sy = 0;
  for (let i = 0; i < W * H; i++) {
    const v = id.data[i * 4];
    const a = v <= lo ? 0 : v >= hi ? 255 : Math.round(((v - lo) / (hi - lo)) * 255);
    id.data[i * 4 + 3] = a;
    if (a > 127) { fgN++; sx += i % W; sy += Math.floor(i / W); }
  }
  const at = { x: sx / Math.max(1, fgN) / W, y: sy / Math.max(1, fgN) / H };
  // balloons and captions stay on the drawing (background layer): lettering never floats
  for (const b of balloons) {
    const x0 = Math.max(0, Math.floor((b.x - r.x) * k) - 3), y0 = Math.max(0, Math.floor((b.y - r.y) * k) - 3);
    const x1 = Math.min(W, Math.ceil((b.x + b.w - r.x) * k) + 3), y1 = Math.min(H, Math.ceil((b.y + b.h - r.y) * k) + 3);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4 + 3; if (id.data[i] > 127) fgN--; id.data[i] = 0; }
  }
  await yieldToUI();
  const share = fgN / (W * H);
  // a clear subject only (not a flat panel, not half the picture): otherwise no parallax at all
  if (least ? share < least || share > 0.85 : share < 0.1 || share > 0.55) return null;
  // the subject must be one solid figure, not depth noise scattered over the panel
  if (!least && !compact(id.data, W, H)) return null;
  dx.putImageData(id, 0, 0);
  const mask = mk(), mx = mask.getContext('2d')!;
  mx.filter = `blur(${Math.max(1, W / 300)}px)`;
  mx.drawImage(dm, 0, 0);
  // layers
  const fg = mk(), fx = fg.getContext('2d')!;
  fx.drawImage(img, q.x, q.y, q.w, q.h, 0, 0, W, H);
  fx.globalCompositeOperation = 'destination-in';
  fx.drawImage(mask, 0, 0);
  const bg = mk(), bx = bg.getContext('2d')!;
  bx.drawImage(img, q.x, q.y, q.w, q.h, 0, 0, W, H);
  // fill behind the subject: blurred surroundings through a widened mask
  const wide = mk(), wx = wide.getContext('2d')!;
  wx.filter = `blur(${Math.max(4, W / 40)}px)`;
  wx.drawImage(mask, 0, 0);
  wx.drawImage(mask, 0, 0);
  // the hole is rebuilt from the scenery AROUND the subject only (push-pull inpainting), so the
  // subject's own colours never bleed into a dark halo when it drifts
  await yieldToUI();
  const fill = inpaint(img, q, wide, W, H);
  await yieldToUI();
  let redrawn = false;
  if (redraw) {
    // the scenery redrawn behind the character, kept in the browser like the depth map
    // (its own key per kind of cut-out: the hidden part is not the same)
    const box = holeBox(wide);
    const id = `fill1${silhouette ? 's' : 'd'}:${redraw}`;
    let drawn = box && await storedDepth(id);
    if (box && !drawn) { drawn = await fillHole(img, q, k / art.k, wide, box); if (drawn) void storeDepth(id, drawn); }
    redrawn = !!(box && drawn);
    if (box && drawn) { const x = fill.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(drawn, box.x, box.y, box.w, box.h); }
    await yieldToUI();
  }
  const fl = fill.getContext('2d')!;
  fl.globalCompositeOperation = 'destination-in';
  fl.drawImage(wide, 0, 0);
  bx.drawImage(fill, 0, 0);
  return { fg, bg, redrawn, at };
}

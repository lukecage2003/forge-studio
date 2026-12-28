import { ORT_CARD } from './aiLibs';
import { FORMATS } from '../types';
import type { Page, Project, Rect } from '../types';
import { noteDevice } from './hardware';
import { HF_FILE, hfKept, hfUrl } from './hfModel';
import { heavy, onRelease } from './jobs';
import { getImage, importImage } from './media';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';

/**
 * SMALL SCANS, TWICE AS LARGE. waifu2x (nagadomi, MIT, https://github.com/nagadomi/nunif; the « ncnn-vulkan » program
 * by nihui, MIT, runs the same networks) enlarges drawings: ink lines stay lines. Network « cunet, art, noise 1 »,
 * 5 MB. Measured by halving three pages and enlarging them back: 32.5, 29.3 and 32.3 dB of fidelity, where the
 * ordinary enlargement of a browser gives 28.6, 23.9 and 27.2; the larger « art scan » network did less well.
 *
 * The page keeps its picture (`mediaId`), its size and every frame on it; the enlarged copy (`page.fine`) is only
 * what the renderer draws with. Taking it away gives the page back exactly.
 */
const URL_ = hfUrl('deepghs/waifu2x_onnx', '333b95cc88a6a9f39abb6426ab580f0d673f1185', '20250502/onnx_models/cunet/art/noise1_scale2x.onnx');
/** side of a piece given to the network, and what it eats on each side of it */
const TILE = 256, EDGE = 18, CORE = TILE - 2 * EDGE;

/** pure: the pieces of a page, each its top left corner in the page and what is kept of it */
export function tilesOf(w: number, h: number): { x: number; y: number; w: number; h: number }[] {
  const out = [];
  for (let y = 0; y < h; y += CORE) for (let x = 0; x < w; x += CORE) out.push({ x, y, w: Math.min(CORE, w - x), h: Math.min(CORE, h - y) });
  return out;
}

/** how much a page is enlarged on screen at most, over the shots that use it (1 = its own pixels) */
export function zoomOf(p: Project, pageId: string, outW = 1080): number {
  let z = 0;
  for (const s of p.shots) if (s.pageId === pageId && !s.diagram) z = Math.max(z, outW / Math.max(1, (s.stage?.aim ?? s.rect).w));
  return z;
}
/** can the network be had here: already kept on this computer, or a connection to fetch its 5 MB */
export const canEnlarge = async () => navigator.onLine || hfKept(URL_);
/** pages of the edit too small for how close the camera goes, the most enlarged first; as many as this computer can hold */
export function pagesToEnlarge(p: Project, memoryGb = 8): Page[] {
  const used = p.pages.filter((g) => !g.skip && !g.fine && g.width < 1800).map((g) => ({ g, z: Math.min(2.2, zoomOf(p, g.id, FORMATS[p.format]?.w)) })).filter((x) => x.z > 1.15).sort((a, b) => b.z - a.z);
  return used.slice(0, memoryGb >= 8 ? 40 : memoryGb >= 4 ? 12 : 4).map((x) => x.g);
}

const code = `
${ORT_CARD}
${HF_FILE}
let sess = null, device = 'wasm';
const load = async () => {
  const buf = await (await hfFile('${URL_}', () => self.postMessage({ alive: true }))).arrayBuffer();
  await engine();
  if (await gpuPick()) { try { sess = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); device = 'webgpu'; return; } catch {} }
  sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
};
self.onmessage = async (ev) => {
  const { id, rgba } = ev.data, P = ${TILE * TILE};
  try {
    if (!sess) await load();
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, ${TILE}, ${TILE}]) });
    const d = o[sess.outputNames[0]].data, Q = ${4 * CORE * CORE}, out = new Uint8ClampedArray(Q * 4);
    if (d.length !== 3 * Q) throw new Error('taille inattendue');
    for (let i = 0; i < Q; i++) { for (let c = 0; c < 3; c++) { const v = d[c * Q + i]; if (!Number.isFinite(v)) throw new Error('résultat invalide'); out[i * 4 + c] = v * 255; } out[i * 4 + 3] = 255; }
    self.postMessage({ id, ok: true, out, device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
const pool: Worker[] = [];
let seq = 0;
const stop = () => { for (const w of pool) w.terminate(); pool.length = 0; };
onRelease('upscale', stop);
const fresh = () => { const w = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' }); pool.push(w); return w; };

const piece = (w: Worker, rgba: Uint8ClampedArray) => withQuietLimit<{ out: Uint8ClampedArray; device: 'webgpu' | 'wasm' }>((alive, fail) => new Promise((resolve, reject) => {
  const id = ++seq, watch = watchWorker(w, fail);
  w.onmessage = (ev) => {
    alive();
    if (ev.data.id !== id) return;
    watch.done();
    if (ev.data.ok) resolve(ev.data); else reject(new Error(ev.data.message));
  };
  w.postMessage({ id, rgba }, [rgba.buffer]);
}), QUIET_MS);

/** pieces worked on at the same time on the processor (one per worker; each holds about 300 MB) */
export const lanes = (cores = 2, memoryGb = 8, isolated = false) => (isolated ? 1 : Math.max(1, Math.min(4, Math.floor(cores / 2), Math.floor(memoryGb / 2))));

/**
 * The page drawn twice as large. With a graphics card, all of it. On the processor (seconds per piece), only the
 * pieces that `seen` touches, several at once; the rest is enlarged the ordinary way and looks as it did before.
 */
export async function enlarge(img: CanvasImageSource, w: number, h: number, step?: (done: number, total: number) => Promise<void>, seen?: Rect[]): Promise<HTMLCanvasElement> {
  const src = document.createElement('canvas'); src.width = w + 2 * EDGE + CORE; src.height = h + 2 * EDGE + CORE;
  const x = src.getContext('2d', { willReadFrequently: true })!;
  // around the page: its own edge again, never a black border that would bleed into it
  x.fillStyle = '#fff'; x.fillRect(0, 0, src.width, src.height);
  const R = src.width - EDGE - w, B = src.height - EDGE - h;
  x.drawImage(img, 0, 0, 1, h, 0, EDGE, EDGE, h); x.drawImage(img, w - 1, 0, 1, h, EDGE + w, EDGE, R, h);
  x.drawImage(img, 0, 0, w, 1, EDGE, 0, w, EDGE); x.drawImage(img, 0, h - 1, w, 1, EDGE, EDGE + h, w, B);
  x.drawImage(img, 0, 0, w, h, EDGE, EDGE, w, h);
  const out = document.createElement('canvas'); out.width = w * 2; out.height = h * 2;
  const o = out.getContext('2d')!;
  o.imageSmoothingQuality = 'high'; o.drawImage(img, 0, 0, w * 2, h * 2);
  const all = tilesOf(w, h), touched = seen?.length ? all.filter((t) => seen.some((r) => t.x < r.x + r.w && t.x + t.w > r.x && t.y < r.y + r.h && t.y + t.h > r.y)) : all;
  return heavy('upscale', async () => {
    try {
      let done = 0, total = touched.length;
      const one = async (wk: Worker, t: { x: number; y: number; w: number; h: number }) => {
        const r = await piece(wk, x.getImageData(t.x, t.y, TILE, TILE).data);
        o.putImageData(new ImageData(r.out as Uint8ClampedArray<ArrayBuffer>, CORE * 2, CORE * 2), t.x * 2, t.y * 2, 0, 0, t.w * 2, t.h * 2);
        done++;
        return r.device;
      };
      if (!touched.length) return out;
      const first = pool[0] ?? fresh(), device = await one(first, touched[0]);
      noteDevice('Pages agrandies (waifu2x)', device);
      const gpu = device === 'webgpu', rest = gpu ? all.filter((t) => t !== touched[0]) : touched.slice(1);
      total = rest.length + 1;
      const n = gpu ? 1 : Math.min(rest.length, lanes(navigator.hardwareConcurrency, (navigator as Navigator & { deviceMemory?: number }).deviceMemory, self.crossOriginIsolated));
      while (pool.length < n) fresh();
      // the task can be paused or cancelled between two pieces; the first lane speaks for all
      let failed: unknown = null;
      await Promise.all(pool.slice(0, Math.max(1, n)).map(async (wk, lane) => {
        try {
          for (let t = rest.shift(); t && !failed; t = rest.shift()) { await one(wk, t); if (!lane) await step?.(done, total); }
        } catch (e) { failed ??= e; }
      }));
      if (failed) throw failed;
      return out;
    } catch (e) { stop(); throw e; }
  });
}

/** how close the camera may go on small panels drawn a second time (`page.closer`), against 1.4 on a copy drawn once (engine/render) */
export const CLOSER = 1.9;
/** pure: how many times larger than the page the copy is kept when it holds such panels: up to three, within 16 million pixels */
export const copyScale = (w: number, h: number) => Math.min(3, Math.max(2, Math.sqrt(16e6 / Math.max(1, w * h))));

/**
 * The enlarged copy of a page, saved as a media of its own; its id goes in `page.fine`. The `small` panels, which the
 * edit shows as large as the others, go through the network twice: measured by reducing three drawings four times and
 * bringing them back, 26.2, 27.2 and 38.3 dB of fidelity, against 24.1, 25.1 and 34.6 after a single pass.
 */
export async function finePage(p: Project, pg: Page, step?: (done: number, total: number) => Promise<void>, small: Rect[] = []): Promise<{ id: string; closer?: number } | null> {
  const a = getImage(pg.mediaId);
  if (!a) return null;
  const tiles = (w: number, h: number) => tilesOf(w, h).length, parts = small.map((r) => partOf(r, a.width, a.height)).filter((r) => r.w > 8 && r.h > 8);
  // one progress for the page and its panels
  const more = parts.reduce((n, r) => n + tiles(r.w * 2, r.h * 2), 0); let before = 0, page = 0;
  let c = await enlarge(a.img, a.width, a.height, step && (async (d, n) => { page = n; await step(d, n + more); }), p.shots.filter((s) => s.pageId === pg.id && !s.diagram).map((s) => s.rect));
  if (parts.length) {
    const k = copyScale(a.width, a.height), big = document.createElement('canvas');
    big.width = Math.round(a.width * k); big.height = Math.round(a.height * k);
    const x = big.getContext('2d')!, q = big.width / a.width, v = big.height / a.height;
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, big.width, big.height);
    for (const r of parts) {
      const cut = document.createElement('canvas'); cut.width = r.w * 2; cut.height = r.h * 2;
      cut.getContext('2d')!.drawImage(c, -r.x * 2, -r.y * 2);
      const n = tiles(cut.width, cut.height), from = before, d = await enlarge(cut, cut.width, cut.height, step && (async (i) => step(page + from + i, page + more)));
      x.drawImage(d, r.x * q, r.y * v, r.w * q, r.h * v); before += n;
      cut.width = cut.height = d.width = d.height = 1;
    }
    c.width = c.height = 1; c = big;
  }
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.94));
  c.width = c.height = 1;
  return b ? { id: (await importImage(b)).id, ...(parts.length ? { closer: CLOSER } : {}) } : null;
}
/** pure: a panel with a few pixels around it, on whole pixels, inside its page */
export function partOf(r: Rect, w: number, h: number): Rect {
  const x = Math.max(0, Math.floor(r.x - 4)), y = Math.max(0, Math.floor(r.y - 4));
  return { x, y, w: Math.min(w, Math.ceil(r.x + r.w + 4)) - x, h: Math.min(h, Math.ceil(r.y + r.h + 4)) - y };
}

/** what the renderer draws a page with: `k` picture pixels per page pixel */
export function sharpest(pg: Page | undefined, a: { img: CanvasImageSource; width: number }): { img: CanvasImageSource; k: number } {
  const f = pg?.fine ? getImage(pg.fine) : undefined;
  return f ? { img: f.img, k: f.width / a.width } : { img: a.img, k: 1 };
}

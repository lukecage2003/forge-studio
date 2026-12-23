import { CPU_THREADS, GPU_PICK, noteDevice, STRONG_CARD } from './hardware';
import { HF_FILE, hfUrl } from './hfModel';
import { heavy, onRelease } from './jobs';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';
import type { PageFace } from './pageFaces';
import type { Rect } from '../types';

/**
 * DRAWN faces on a whole page. MediaPipe (./faces) learnt from photographs and misses most of a comic; this small
 * detector learnt from drawings. It comes from imgutils (DeepGHS, MIT, https://github.com/deepghs/imgutils: the
 * preparation and the sorting of the boxes follow `imgutils/generic/yolo.py`), model « face_detect_v1.4_n » (MIT
 * as published). Measured on seven pages of a recent Marvel issue: 32 faces, all right, where MediaPipe gave 7
 * right and 2 wrong. Runs on this computer, about 0.3 s a page.
 */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const URL_ = hfUrl('deepghs/anime_face_detection', '784dc4c0bb692351ddcdbe6131a050b17d3025d5', 'face_detect_v1.4_n/model.onnx');
const SIDE = 1216;
/** below, the shapes of a costume or a tree start to look like faces */
const FACE_MIN = 0.35;

/** size given to the network: the page at most SIDE wide or high, in steps of 32 */
export function netSize(w: number, h: number, side = SIDE): { w: number; h: number } {
  const k = Math.min(side / w, side / h), step = (v: number) => Math.max(32, Math.round((v * k) / 32) * 32);
  return { w: step(w), h: step(h) };
}

/** pure: the network's N boxes (cx, cy, w, h, score, one row after the other) → faces in page pixels, the same face once */
export function readBoxes(d: ArrayLike<number>, n: number, kx: number, ky: number, min = FACE_MIN): PageFace[] {
  const all: PageFace[] = [], out: PageFace[] = [];
  for (let i = 0; i < n; i++) {
    const s = d[4 * n + i];
    if (!(s >= min)) continue;
    const w = d[2 * n + i] * kx, h = d[3 * n + i] * ky;
    all.push({ n: 1, x: d[i] * kx - w / 2, y: d[n + i] * ky - h / 2, w, h, s });
  }
  for (const f of all.sort((a, b) => b.s - a.s)) {
    const same = out.some((o) => {
      const w = Math.min(o.x + o.w, f.x + f.w) - Math.max(o.x, f.x), h = Math.min(o.y + o.h, f.y + f.h) - Math.max(o.y, f.y);
      return w > 0 && h > 0 && (w * h) / (o.w * o.h + f.w * f.h - w * h) > 0.5;
    });
    if (!same) out.push(f);
  }
  return out;
}

const code = `
import * as ort from '${ORT}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = ${CPU_THREADS};
${STRONG_CARD}
${HF_FILE}
${GPU_PICK}
let sess = null, device = '';
self.onmessage = async (ev) => {
  const { id, rgba, w, h } = ev.data, P = w * h;
  try {
    const open = async (on) => { const s = await ort.InferenceSession.create(await (await hfFile('${URL_}', () => self.postMessage({ alive: true }))).arrayBuffer(), { executionProviders: [on] }); device = on; return s; };
    if (!sess) { if (await gpuPick()) { try { sess = await open('webgpu'); } catch {} } sess ??= await open('wasm'); }
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const feed = () => ({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, h, w]) });
    // a card that gives up on the way (memory, driver): the processor finishes the job
    const o = await sess.run(feed()).catch(async (e) => { if (device !== 'webgpu') throw e; sess = await open('wasm'); return sess.run(feed()); });
    const r = o[sess.outputNames[0]], out = r.data.slice();
    self.postMessage({ id, ok: true, out, n: r.dims[2], device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
/** several looks at once where the processor has the cores for it (12 MB of model each), one at a time elsewhere */
const workers: Worker[] = [];
const LANES = () => { const c = navigator.hardwareConcurrency || 2; return c >= 8 ? 3 : c >= 4 ? 2 : 1; };
let seq = 0;
const stop = () => { for (const w of workers.splice(0)) w.terminate(); };
onRelease('faces', stop);

/** the faces of a page; throws when the model can't run here (the caller takes its fallback) */
export const drawnFaces = (img: CanvasImageSource, W: number, H: number) => heavy('faces', () => look(img, { x: 0, y: 0, w: W, h: H }, SIDE, FACE_MIN, false));

/** one look at a part of the page, at a given size, straight or mirrored; boxes in page pixels */
async function look(img: CanvasImageSource, part: Rect, side: number, min: number, mirror: boolean, lane = 0): Promise<PageFace[]> {
  const { w, h } = netSize(part.w, part.h, side), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high'; if (mirror) { x.translate(w, 0); x.scale(-1, 1); }
  x.drawImage(img, part.x, part.y, part.w, part.h, 0, 0, w, h);
  const rgba = x.getImageData(0, 0, w, h).data;
  const r = await withQuietLimit<{ out: Float32Array; n: number }>((alive, fail) => new Promise((resolve, reject) => {
    const wk = (workers[lane] ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' })), id = ++seq, watch = watchWorker(wk, fail);
    wk.onmessage = (ev) => {
      alive();
      if (ev.data.id !== id) return;
      watch.done();
      if (ev.data.device) noteDevice('Visages dessinés', ev.data.device);
      if (ev.data.ok) resolve(ev.data); else reject(new Error(ev.data.message));
    };
    wk.postMessage({ id, rgba, w, h }, [rgba.buffer]);
  }), QUIET_MS).catch((e) => { stop(); throw e; });
  return readBoxes(r.out, r.n, part.w / w, part.h / h, min).map((f) => ({ ...f, x: part.x + (mirror ? part.w - f.x - f.w : f.x), y: part.y + f.y }));
}

const overlap = (a: Rect, b: Rect) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w <= 0 || h <= 0 ? 0 : (w * h) / (a.w * a.h + b.w * b.h - w * h); };
/** pure: what several looks at one panel agree on, away from the faces already known. A mask is never sure in one look; seen in several, it is one. */
export function agreed(looks: PageFace[][], known: Rect[], part: Rect): PageFace[] {
  const votes: { f: PageFace; n: number; sum: number }[] = [];
  for (const l of looks) for (const f of l) {
    const v = votes.find((q) => overlap(q.f, f) > 0.35);
    if (v) { v.n++; v.sum += f.s; } else votes.push({ f, n: 1, sum: f.s });
  }
  return votes.filter(({ f, n, sum }) => {
    const r = f.w / f.h;
    // very narrow: lightning, a fold; very wide: a strip of eyes when all agree, rocks otherwise
    return n >= 2 && sum >= 0.9 && r > 0.5 && (r < 1.8 || sum >= 1.5) && f.w * f.h > part.w * part.h * 0.004 && known.every((k) => overlap(k, f) < 0.3);
  }).map(({ f, n, sum }) => ({ ...f, n, s: Math.min(0.9, sum / Math.max(2, n)) }));
}
/**
 * The masked heroes, the profiles and the faces in shadow the whole page did not give: each panel is looked at
 * again from closer, at three sizes, straight and mirrored, with a low bar, and only what several looks agree on
 * is kept. Measured on 25 pages of one issue: 13 more faces for 75 known, none wrong; on 11 pages
 * of other series, 10 more, 1 of them wrong.
 */
export async function closerFaces(img: CanvasImageSource, panels: Rect[], known: PageFace[], rest: () => Promise<void> = async () => {}): Promise<PageFace[]> {
  const out: PageFace[] = [];
  for (const p of panels) {
    if (p.w < 40 || p.h < 40) continue;
    const see = async (list: [number, boolean][]) => {
      const got: PageFace[][] = [], n = LANES();
      for (let i = 0; i < list.length; i += n) { got.push(...(await heavy('faces', () => Promise.all(list.slice(i, i + n).map(([side, mirror], k) => look(img, p, side, 0.12, mirror, k)))))); await rest(); }
      return got;
    };
    const looks = await see([[640, false], [960, false]]);
    // nobody new at two sizes: no need for the slower looks
    if (!looks.some((l) => l.some((f) => [...known, ...out].every((k) => overlap(k, f) < 0.3)))) continue;
    looks.push(...(await see([[448, false], [448, true], [640, true], [960, true]])));
    out.push(...agreed(looks, [...known, ...out], p));
  }
  return out;
}

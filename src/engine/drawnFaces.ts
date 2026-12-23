import { CPU_THREADS } from './hardware';
import { HF_FILE, hfUrl } from './hfModel';
import { heavy, onRelease } from './jobs';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';
import type { PageFace } from './pageFaces';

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
export const FACE_MIN = 0.35;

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
import * as ort from '${ORT}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = ${CPU_THREADS};
${HF_FILE}
let sess = null;
self.onmessage = async (ev) => {
  const { id, rgba, w, h } = ev.data, P = w * h;
  try {
    sess ??= await ort.InferenceSession.create(await (await hfFile('${URL_}', () => self.postMessage({ alive: true }))).arrayBuffer(), { executionProviders: ['wasm'] });
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, h, w]) });
    const r = o[sess.outputNames[0]], out = r.data.slice();
    self.postMessage({ id, ok: true, out, n: r.dims[2] }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
let worker: Worker | null = null;
let seq = 0;
const stop = () => { worker?.terminate(); worker = null; };
onRelease('faces', stop);

/** the faces of a page; throws when the model can't run here (the caller takes its fallback) */
export async function drawnFaces(img: CanvasImageSource, W: number, H: number): Promise<PageFace[]> {
  const { w, h } = netSize(W, H), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
  const rgba = x.getImageData(0, 0, w, h).data;
  const r = await heavy('faces', () => withQuietLimit<{ out: Float32Array; n: number }>((alive, fail) => new Promise((resolve, reject) => {
    worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    const wk = worker, id = ++seq, watch = watchWorker(wk, fail);
    wk.onmessage = (ev) => {
      alive();
      if (ev.data.id !== id) return;
      watch.done();
      if (ev.data.ok) resolve(ev.data); else reject(new Error(ev.data.message));
    };
    wk.postMessage({ id, rgba, w, h }, [rgba.buffer]);
  }), QUIET_MS)).catch((e) => { stop(); throw e; });
  return readBoxes(r.out, r.n, W / w, H / h);
}

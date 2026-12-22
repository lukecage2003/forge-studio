import { CPU_THREADS } from './hardware';
import { HF_FILE, hfUrl } from './hfModel';
import { heavy, onRelease } from './jobs';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';

/**
 * Cut-out shown by hand: a frame around the character, then a click to add or remove a part. SAM 2.1 (Meta,
 * Apache-2.0, 62 MB) reads the picture once (1 to 10 s on the processor), then each gesture answers at once.
 * It is the way out when the automatic cut-out finds no character. The picture itself is never changed: a mask.
 */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const file = (n: string) => hfUrl('onnx-community/sam2.1-hiera-tiny-ONNX', 'b9034919d2d898944252ac8984061e0efa48ed21', `onnx/${n}`);
const FILES = ['vision_encoder_uint8.onnx', 'vision_encoder_uint8.onnx_data', 'prompt_encoder_mask_decoder_uint8.onnx', 'prompt_encoder_mask_decoder_uint8.onnx_data'];
/** side of the picture the network reads, and of the mask it gives */
const N = 1024;
export const MASK = 256;

/** gestures, in fractions of the picture (0..1) */
export interface Gestures { box: { x: number; y: number; w: number; h: number } | null; points: { x: number; y: number; keep: boolean }[] }

const code = `
import * as ort from '${ORT}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = ${CPU_THREADS};
${HF_FILE}
let enc = null, dec = null, emb = null, embKey = '';
const load = async (urls) => {
  const got = [0, 0, 0, 0], all = [0, 0, 0, 0], buf = [];
  for (let i = 0; i < 4; i++) buf.push(await (await hfFile(urls[i], (d, t) => self.postMessage({ load: (i + (t ? d / t : 0)) / 4 }))).arrayBuffer());
  const names = urls.map((u) => u.split('/').pop());
  const o = (k) => ({ executionProviders: ['wasm'], externalData: [{ path: names[k], data: new Uint8Array(buf[k]) }] });
  enc = await ort.InferenceSession.create(buf[0], o(1));
  dec = await ort.InferenceSession.create(buf[2], o(3));
};
self.onmessage = async (ev) => {
  const { id, urls, key, rgba, box, points } = ev.data;
  try {
    if (!dec) await load(urls);
    if (rgba) {
      const n = ${N * N}, x = new Float32Array(n * 3), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225];
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / 255 - M[c]) / D[c];
      emb = await enc.run({ pixel_values: new ort.Tensor('float32', x, [1, 3, ${N}, ${N}]) }); embKey = key;
    }
    if (embKey !== key) { self.postMessage({ id, again: true }); return; }
    if (!box && !points.length) { self.postMessage({ id, ready: true }); return; }
    const k = points.length, feeds = {
      input_points: new ort.Tensor('float32', Float32Array.from(points.flatMap((p) => [p.x * ${N}, p.y * ${N}])), [1, 1, k, 2]),
      input_labels: new ort.Tensor('int64', BigInt64Array.from(points.map((p) => (p.keep ? 1n : 0n))), [1, 1, k]),
      input_boxes: new ort.Tensor('float32', Float32Array.from(box || []), [1, box ? 1 : 0, 4]),
    };
    for (let i = 0; i < 3; i++) feeds['image_embeddings.' + i] = emb['image_embeddings.' + i];
    const r = await dec.run(feeds);
    self.postMessage({ id, iou: Array.from(r.iou_scores.data), masks: new Float32Array(r.pred_masks.data) });
  } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};`;

/** which of the three proposals: the surest; for one lone click, the largest that is nearly as sure (a character, not a button) */
export function chooseMask(iou: number[], areas: number[], lone: boolean): number {
  const best = Math.max(...iou);
  let k = iou.indexOf(best);
  if (lone) iou.forEach((v, i) => { if (v >= Math.max(0.6, best - 0.2) && areas[i] > areas[k]) k = i; });
  return k;
}

/** the mask made clean: smoothed edge, no crumbs (parts under 5 % of the biggest), no pinholes. Opacity 0..1, `n` × `n` */
export function cleanMask(logits: Float32Array, n = MASK): Float32Array {
  const G = [0.05448868, 0.24420134, 0.40261996, 0.24420134, 0.05448868];
  const a = new Float32Array(n * n), b = new Float32Array(n * n);
  const at = (v: number) => Math.max(0, Math.min(n - 1, v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += G[k + 2] * Math.max(-8, Math.min(8, logits[y * n + at(x + k)])); a[y * n + x] = s; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -2; k <= 2; k++) s += G[k + 2] * a[at(y + k) * n + x]; b[y * n + x] = s; }
  const label = (inside: (i: number) => boolean) => {
    const lab = new Int32Array(n * n), size = [0], edge = [false], q: number[] = [];
    for (let i = 0; i < n * n; i++) {
      if (lab[i] || !inside(i)) continue;
      const L = size.length; size.push(0); edge.push(false); lab[i] = L; q.push(i);
      while (q.length) {
        const j = q.pop()!, x = j % n, y = (j - x) / n; size[L]++;
        if (!x || !y || x === n - 1 || y === n - 1) edge[L] = true;
        for (const k of [x ? j - 1 : -1, x < n - 1 ? j + 1 : -1, y ? j - n : -1, y < n - 1 ? j + n : -1]) if (k >= 0 && !lab[k] && inside(k)) { lab[k] = L; q.push(k); }
      }
    }
    return { lab, size, edge };
  };
  const on = label((i) => b[i] > 0), big = Math.max(0, ...on.size);
  for (let i = 0; i < b.length; i++) if (b[i] > 0 && on.size[on.lab[i]] < big * 0.05) b[i] = -8;
  // a pinhole is filled; a real opening (an arm on the hip) stays
  const off = label((i) => b[i] <= 0);
  for (let i = 0; i < b.length; i++) if (b[i] <= 0 && !off.edge[off.lab[i]] && off.size[off.lab[i]] < Math.max(12, big * 0.004)) b[i] = 1;
  return b.map((v) => Math.max(0, Math.min(1, v + 0.5)));
}

let worker: Worker | null = null, seq = 0, held = '';
onRelease('sam', () => { worker?.terminate(); worker = null; held = ''; });

type Reply = { iou?: number[]; masks?: Float32Array; ready?: boolean; again?: boolean };
function ask(key: string, src: HTMLCanvasElement, g: Gestures, onLoad: (p: number) => void): Promise<Reply> {
  return heavy('sam', () => withQuietLimit<Reply>((alive, fail) => new Promise((resolve, reject) => {
    worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    const w = worker, id = ++seq, watch = watchWorker(w, fail);
    w.onmessage = (ev) => {
      alive();
      if (ev.data.load != null) { onLoad(ev.data.load); return; }
      if (ev.data.id !== id) return;
      watch.done();
      if (ev.data.error) reject(new Error(ev.data.error)); else { held = key; resolve(ev.data); }
    };
    let rgba: Uint8ClampedArray | null = null;
    if (held !== key) {
      const c = document.createElement('canvas'); c.width = N; c.height = N;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, N, N);
      rgba = x.getImageData(0, 0, N, N).data;
    }
    const b = g.box;
    w.postMessage({ id, urls: FILES.map(file), key, rgba, box: b ? [b.x * N, b.y * N, (b.x + b.w) * N, (b.y + b.h) * N] : null, points: g.points }, rgba ? [rgba.buffer as ArrayBuffer] : []);
  }), QUIET_MS)).catch((e) => { worker?.terminate(); worker = null; held = ''; throw e; });
}

/** read the picture ahead of the first gesture */
export const samReady = (key: string, src: HTMLCanvasElement, onLoad: (p: number) => void = () => {}) => ask(key, src, { box: null, points: [] }, onLoad).then(() => {});

/** the mask for these gestures (opacity, MASK × MASK over the whole picture), or null when nothing is designated */
export async function samMask(key: string, src: HTMLCanvasElement, g: Gestures): Promise<Float32Array | null> {
  if (!g.box && !g.points.some((p) => p.keep)) return null;
  const r = await ask(key, src, g, () => {});
  if (!r.masks || !r.iou) return null;
  const S = MASK * MASK, areas = r.iou.map((_, i) => { let n = 0; for (let j = i * S; j < (i + 1) * S; j++) if (r.masks![j] > 0) n++; return n; });
  const k = chooseMask(r.iou, areas, !g.box && g.points.length === 1);
  return areas[k] ? cleanMask(r.masks.subarray(k * S, (k + 1) * S)) : null;
}

/** the picture through its mask */
export function maskedPicture(src: HTMLCanvasElement, mask: Float32Array): HTMLCanvasElement {
  const m = document.createElement('canvas'); m.width = MASK; m.height = MASK;
  const mx = m.getContext('2d')!, id = mx.createImageData(MASK, MASK);
  for (let i = 0; i < mask.length; i++) id.data[i * 4 + 3] = Math.round(mask[i] * 255);
  mx.putImageData(id, 0, 0);
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, c.width, c.height);
  // enlarged four times or more, the soft edge would be a haze: tightened back to about two pixels
  const d = x.getImageData(0, 0, c.width, c.height), k = Math.max(1, Math.max(c.width, c.height) / MASK / 2);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.max(0, Math.min(255, (d.data[i] - 128) * k + 128));
  x.putImageData(d, 0, 0);
  x.globalCompositeOperation = 'source-in'; x.drawImage(src, 0, 0);
  return c;
}

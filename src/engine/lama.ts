import type { Rect } from '../types';
import { noteDevice } from './hardware';
import { heavy, onRelease } from './jobs';
import { LOAD_LIMIT_MS } from './modelWait';
import { hasWebGPU } from './vision';

/**
 * LaMa (Apache-2.0, https://github.com/advimman/lama): redraws the scenery a
 * character hid, so the 2.5D background shows lines and shapes behind it, not a
 * blur. Model shipped in public/models (52 MB, see NOTICE.md), run locally by
 * onnxruntime-web in a Web Worker. It only ever fills the hole of the 2.5D
 * background layer: the page and the character are never redrawn.
 *
 * Without a graphics card it takes tens of seconds per panel, so it stays off
 * unless asked for (« Décor derrière le personnage »); the blur is used then.
 */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const N = 512;

const code = `
import * as ort from '${ORT}ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
let sess = null, device = 'wasm';
async function load(url) {
  if (sess) return sess;
  const res = await fetch(url);
  if (!res.ok) throw new Error('modèle introuvable (' + res.status + ')');
  const buf = await res.arrayBuffer();
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch {}
  if (gpu) { try { sess = await ort.InferenceSession.create(buf, { executionProviders: ['webgpu'] }); device = 'webgpu'; return sess; } catch {} }
  sess = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
  return sess;
}
self.onmessage = async (ev) => {
  const { id, url, rgba, hole } = ev.data, P = ${N * N};
  try {
    const s = await load(url);
    self.postMessage({ id, loaded: true });
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = rgba[i * 4 + c] / 255;
    const o = await s.run({ image: new ort.Tensor('float32', t, [1, 3, ${N}, ${N}]), mask: new ort.Tensor('float32', hole, [1, 1, ${N}, ${N}]) });
    const d = o.output.data, out = new Uint8ClampedArray(P * 4);
    for (let i = 0; i < P; i++) { for (let c = 0; c < 3; c++) { const v = d[c * P + i]; if (!Number.isFinite(v)) throw new Error('résultat invalide'); out[i * 4 + c] = v * 255; } out[i * 4 + 3] = 255; }
    self.postMessage({ id, ok: true, out, device }, [out.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;

let worker: Worker | null = null;
let seq = 0;
let broken = false;
onRelease('lama', () => { worker?.terminate(); worker = null; });
export const lamaState = () => ({ broken });

export type FillMode = 'auto' | 'lama' | 'blur';
/** may this PC redraw the scenery? automatic: only with a graphics card */
export async function lamaAllowed(mode: FillMode = 'auto'): Promise<boolean> {
  if (mode === 'blur' || broken || typeof Worker === 'undefined') return false;
  return mode === 'lama' || hasWebGPU();
}

function modelUrl() {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return new URL(`${base}models/lama-512.onnx`, location.href).href;
}

/** a mask box and enough scenery around it: the model sees at its best size only what it needs */
export function around(b: Rect, W: number, H: number): Rect {
  const m = Math.max(24, 0.45 * Math.max(b.w, b.h));
  const x = Math.max(0, Math.floor(b.x - m)), y = Math.max(0, Math.floor(b.y - m));
  return { x, y, w: Math.min(W, Math.ceil(b.x + b.w + m)) - x, h: Math.min(H, Math.ceil(b.y + b.h + m)) - y };
}

/** the part of the picture to redraw: the hole and its surroundings; null when there is nothing to fill */
export function holeBox(hole: HTMLCanvasElement): Rect | null {
  const k = Math.min(1, 256 / Math.max(hole.width, hole.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(hole.width * k)); c.height = Math.max(1, Math.round(hole.height * k));
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(hole, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let X = 0; X < c.width; X++) if (d[(y * c.width + X) * 4 + 3] > 8) { x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return x1 < 0 ? null : around({ x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k }, hole.width, hole.height);
}

/**
 * `box` of the panel (in the layer's pixels, `k` per page pixel) with the hole
 * redrawn; null when the model can't run here, the blur stays.
 */
export async function fillHole(img: CanvasImageSource, r: Rect, k: number, hole: HTMLCanvasElement, box: Rect): Promise<HTMLCanvasElement | null> {
  if (broken) return null;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high';
  x.drawImage(img, r.x + box.x / k, r.y + box.y / k, box.w / k, box.h / k, 0, 0, N, N);
  const rgba = x.getImageData(0, 0, N, N).data;
  x.clearRect(0, 0, N, N); x.drawImage(hole, box.x, box.y, box.w, box.h, 0, 0, N, N);
  const m = x.getImageData(0, 0, N, N).data, mask = new Float32Array(N * N);
  // every pixel the soft edge touches is redrawn: none of the character's colours is left to spread
  for (let i = 0; i < mask.length; i++) mask[i] = m[i * 4 + 3] > 8 ? 1 : 0;
  const out = await heavy('lama', () => new Promise<Uint8ClampedArray | null>((resolve) => {
    if (broken) { resolve(null); return; }
    const w = worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    const id = ++seq;
    let limit: ReturnType<typeof setTimeout>;
    const end = (v: Uint8ClampedArray | null, why?: string) => {
      clearTimeout(limit);
      if (why) { broken = true; w.terminate(); worker = null; console.warn('Décor redessiné indisponible :', why); }
      resolve(v);
    };
    // a stalled download gives no error; once loaded, a slow PC gets the time it needs
    limit = setTimeout(() => end(null, 'aucune réponse'), LOAD_LIMIT_MS);
    w.onerror = (e) => end(null, e.message || 'moteur non chargé');
    w.onmessage = (ev) => {
      const d = ev.data;
      if (d.id !== id) return;
      if (d.loaded) { clearTimeout(limit); limit = setTimeout(() => end(null, 'trop long'), 240_000); return; }
      if (!d.ok) { end(null, d.message); return; }
      noteDevice('Décor derrière les personnages (LaMa)', d.device);
      end(d.out);
    };
    w.postMessage({ id, url: modelUrl(), rgba, hole: mask }, [rgba.buffer, mask.buffer]);
  }));
  if (!out) return null;
  x.putImageData(new ImageData(out as Uint8ClampedArray<ArrayBuffer>, N, N), 0, 0);
  return c;
}

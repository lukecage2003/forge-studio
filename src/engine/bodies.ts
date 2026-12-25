import { noteDevice } from './hardware';
import { heavy, onRelease } from './jobs';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';
import { ORT_CPU } from './aiLibs';
import type { Rect } from '../types';

/**
 * WHOLE CHARACTERS on a page, from head to feet: masked, seen from behind or tiny, where no face can be found. The
 * camera keeps them whole when it can, aims at the hero who has no visible face, and the words stay off them.
 * Manga Panel Detector (RF-DETR Medium, by forkger, trained on Manga109-s, Apache-2.0, public/models/NOTICE.md), its
 * « body » answers only: Forge's own network stays better on the panels. Stored in 8 bits (38 MB for 121): on 22 pages
 * of a recent issue, 113 of its 116 characters found the same, the 3 others were at the very limit.
 */
const N = 576;
/** sure enough to be a character */
export const BODY_MIN = 0.5;
export interface Body extends Rect { s: number }

const inter = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const same = (a: Rect, b: Rect) => { const i = inter(a, b); return i / Math.max(1e-9, a.w * a.h + b.w * b.h - i); };

/** pure: the network's answers (cx, cy, w, h as shares of the part looked at; five scores each, the 4th = a character) → boxes in page pixels, each character once */
export function readBodies(dets: ArrayLike<number>, labels: ArrayLike<number>, part: Rect, min = BODY_MIN): Body[] {
  const n = Math.floor(dets.length / 4), of = labels.length / Math.max(1, n), all: Body[] = [], out: Body[] = [];
  for (let i = 0; i < n; i++) {
    const s = 1 / (1 + Math.exp(-labels[i * of + 3]));
    if (!(s >= min)) continue;
    const w = dets[i * 4 + 2] * part.w, h = dets[i * 4 + 3] * part.h;
    all.push({ x: part.x + dets[i * 4] * part.w - w / 2, y: part.y + dets[i * 4 + 1] * part.h - h / 2, w, h, s });
  }
  for (const b of all.sort((a, c) => c.s - a.s)) if (!out.some((o) => same(o, b) > 0.7)) out.push(b);
  return out;
}

/** pure: each character kept to the panel that holds most of it (an arm that bursts out is not on screen with the rest) */
export function inPanels(bodies: Body[], panels: Rect[], W: number, H: number): Body[] {
  const out: Body[] = [];
  for (const b of bodies) {
    const home = panels.reduce<Rect | null>((a, r) => (inter(b, r) > (a ? inter(b, a) : 0) ? r : a), null), r = home ?? { x: 0, y: 0, w: W, h: H };
    const x = Math.max(r.x, b.x), y = Math.max(r.y, b.y), w = Math.min(r.x + r.w, b.x + b.w) - x, h = Math.min(r.y + r.h, b.y + b.h) - y;
    if (w > 8 && h > 8) out.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), s: +b.s.toFixed(2) });
  }
  return out;
}

const code = `
${ORT_CPU}
let sess = null;
self.onmessage = async (ev) => {
  const { id, url, rgba } = ev.data, P = ${N} * ${N}, M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225];
  try {
    // 8-bit network: made for the processor, slower on a graphics card
    sess ??= await ort.InferenceSession.create(await (await fetch(url)).arrayBuffer(), { executionProviders: ['wasm'] });
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = (rgba[i * 4 + c] / 255 - M[c]) / D[c];
    const o = await sess.run({ input: new ort.Tensor('float32', t, [1, 3, ${N}, ${N}]) }), dets = o.dets.data.slice(), labels = o.labels.data.slice();
    self.postMessage({ id, ok: true, dets, labels }, [dets.buffer, labels.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
let worker: Worker | null = null, seq = 0;
const stop = () => { worker?.terminate(); worker = null; };
onRelease('faces', stop);

async function look(img: CanvasImageSource, part: Rect): Promise<Body[]> {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, N, N); x.imageSmoothingQuality = 'high';
  x.drawImage(img, part.x, part.y, part.w, part.h, 0, 0, N, N);
  const rgba = x.getImageData(0, 0, N, N).data;
  const r = await withQuietLimit<{ dets: Float32Array; labels: Float32Array }>((alive, fail) => new Promise((resolve, reject) => {
    const w = (worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' })), id = ++seq, watch = watchWorker(w, fail);
    w.onmessage = (ev) => {
      alive();
      if (ev.data.id !== id) return;
      watch.done();
      if (ev.data.ok) { noteDevice('Personnages entiers', 'wasm'); resolve(ev.data); } else reject(new Error(ev.data.message));
    };
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    w.postMessage({ id, url: new URL(`${base}models/comic-bodies-576.onnx`, location.href).href, rgba }, [rgba.buffer]);
  }), QUIET_MS).catch((e) => { stop(); throw e; });
  return readBodies(r.dets, r.labels, part);
}

/** every character of a page; a panel where the whole page showed nobody is looked at again from closer. Throws when the model can't run here. */
export async function pageBodies(img: CanvasImageSource, W: number, H: number, panels: Rect[] = [], rest: () => Promise<void> = async () => {}): Promise<Body[]> {
  const all = await heavy('faces', () => look(img, { x: 0, y: 0, w: W, h: H }));
  for (const r of panels) {
    if (r.w * r.h < W * H * 0.02 || r.w * r.h > W * H * 0.7 || all.some((b) => inter(b, r) > 0.5 * b.w * b.h)) continue;
    await rest();
    all.push(...(await heavy('faces', () => look(img, r))));
  }
  return inPanels(all, panels, W, H);
}

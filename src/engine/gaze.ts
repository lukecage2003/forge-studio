import { noteDevice } from './hardware';
import { heavy, onRelease } from './jobs';
import { LOAD_LIMIT_MS, watchWorker, withQuietLimit } from './modelWait';
import { GAZE, ORT_CARD } from './aiLibs';
import { HF_FILE, hfUrl } from './hfModel';
import type { Page, Project, Rect } from '../types';
import { faceFocus } from './pageFaces';
import { isWide } from './cases';

/**
 * WHERE THEY LOOK — someone in a panel looks at something: the camera leaves the face and goes there, as a camera
 * operator would. Gaze-LLE (Ryan et al., CVPR 2025, MIT) over DINOv2 (Meta, Apache-2.0), both on this computer.
 * Made for photos; measured on 16 drawn faces whose look is plain to see, three in profile: the right side 15 times.
 * (The smaller networks were right 7 and 11 times; the one built on DINOv3 16 times, under a licence that is not free.)
 * Only the panels of the edit wide enough for the camera to travel are looked at.
 */
const SIDE = 448, CELLS = 32, MAP = 64;

/** pure: the cells of the picture a face covers (the network is told who is asked about) */
export function faceCells(f: Rect, r: Rect): Float32Array {
  const m = new Float32Array(CELLS * CELLS), c = (v: number) => Math.min(CELLS, Math.max(0, Math.round(v * CELLS)));
  const x0 = Math.min(CELLS - 1, c((f.x - r.x) / r.w)), y0 = Math.min(CELLS - 1, c((f.y - r.y) / r.h)), x1 = Math.max(x0 + 1, c((f.x + f.w - r.x) / r.w)), y1 = Math.max(y0 + 1, c((f.y + f.h - r.y) / r.h));
  for (let y = y0; y < y1; y++) m.fill(1, y * CELLS + x0, y * CELLS + x1);
  return m;
}
/** pure: the likeliest place in the answer, on the page */
export function gazeAt(map: ArrayLike<number>, r: Rect): { x: number; y: number } {
  let k = 0;
  for (let i = 1; i < MAP * MAP; i++) if (map[i] > map[k]) k = i;
  return { x: Math.round(r.x + (((k % MAP) + 0.5) / MAP) * r.w), y: Math.round(r.y + ((Math.floor(k / MAP) + 0.5) / MAP) * r.h) };
}
/** pure: the faces worth asking about: the one the camera aims at, in the panels of this edit where it has room to travel */
export function wantedLooks(p: Project, aspect: number, tight: (pg: Page) => number, most: number): { pageId: string; panel: Rect; face: Rect }[] {
  const out: { pageId: string; panel: Rect; face: Rect }[] = [];
  for (const s of p.shots) {
    const pg = p.pages.find((g) => g.id === s.pageId), r = s.stage?.aim ?? s.rect;
    if (!pg || s.diagram || s.duration < 1 || !isWide(r, aspect, tight(pg))) continue;
    const face = faceFocus(r, pg.faces)?.face;
    if (!face || face.look || face.h < r.h * 0.12 || out.some((o) => o.pageId === pg.id && o.face.x === face.x && o.face.y === face.y)) continue;
    out.push({ pageId: pg.id, panel: r, face });
  }
  return out.slice(0, most);
}

const code = `
${ORT_CARD}
${HF_FILE}
let body = null, head = null, dev = 'wasm';
const open = async (id, urls) => {
  await engine();
  const data = await (await hfFile(urls.body, (d, n) => self.postMessage({ id, load: n ? d / n : 0 }))).arrayBuffer(), card = await gpuPick();
  if (card) { try { body = await ort.InferenceSession.create(data, { executionProviders: ['webgpu'] }); dev = 'webgpu'; } catch {} }
  body ??= await ort.InferenceSession.create(data, { executionProviders: ['wasm'] });
  head = await ort.InferenceSession.create(await (await fetch(urls.head)).arrayBuffer(), { executionProviders: ['wasm'] });
};
self.onmessage = async (ev) => {
  const { id, urls, rgba, cells } = ev.data, N = ${SIDE}, P = N * N, M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225];
  try {
    if (!head) await open(id, urls);
    const t = new Float32Array(3 * P);
    for (let i = 0; i < P; i++) for (let c = 0; c < 3; c++) t[c * P + i] = (rgba[i * 4 + c] / 255 - M[c]) / D[c];
    const seen = Object.values(await body.run({ pixel_values: new ort.Tensor('float32', t, [1, 3, N, N]) }))[0], all = await seen.getData(), wide = seen.dims[2], C = ${CELLS * CELLS};
    const o = await head.run({ features: new ort.Tensor('float32', all.slice(wide, wide * (C + 1)), [1, C, wide]), heads: new ort.Tensor('float32', cells, [cells.length / C, C, 1]) });
    self.postMessage({ id, ok: true, map: o.heatmap.data.slice(), dev });
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
let worker: Worker | null = null, seq = 0;
const stop = () => { worker?.terminate(); worker = null; };
onRelease('faces', stop);

async function look(img: CanvasImageSource, r: Rect, face: Rect, onLoad?: (k: number) => void): Promise<{ x: number; y: number }> {
  const c = document.createElement('canvas'); c.width = c.height = SIDE;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, SIDE, SIDE); x.imageSmoothingQuality = 'high'; x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, SIDE, SIDE);
  const rgba = x.getImageData(0, 0, SIDE, SIDE).data, cells = faceCells(face, r);
  const map = await withQuietLimit<Float32Array>((alive, fail) => new Promise((resolve, reject) => {
    const w = (worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' })), id = ++seq, watch = watchWorker(w, fail);
    w.onmessage = (ev) => {
      alive();
      if (ev.data.id !== id) return;
      if (ev.data.load !== undefined) { onLoad?.(ev.data.load); return; }
      watch.done();
      if (ev.data.ok) { noteDevice('Regard des personnages', ev.data.dev); resolve(ev.data.map); } else reject(new Error(ev.data.message));
    };
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    w.postMessage({ id, urls: { body: hfUrl(GAZE.repo, GAZE.rev, GAZE.file), head: new URL(`${base}models/gaze-head.onnx`, location.href).href }, rgba, cells }, [rgba.buffer, cells.buffer]);
  }), LOAD_LIMIT_MS).catch((e) => { stop(); throw e; });
  return gazeAt(map, r);
}
/** the tool runs here: one small look (lib/offlineModels) */
export const gazeWorks = (img: CanvasImageSource, W: number, H: number) => heavy('faces', () => look(img, { x: 0, y: 0, w: W, h: H }, { x: 0, y: 0, w: W / 2, h: H / 2 }));

/** the edit, with where its people look written on their faces; as it was when the network can't run here */
export async function withLooks(p: Project, aspect: number, tight: (pg: Page) => number, step?: (i: number, n: number, load?: number) => void): Promise<Project> {
  const { drawingCard, smallCard } = await import('./hardware'), card = drawingCard(), strong = !!card && !smallCard(card) && !/swiftshader|llvmpipe|basic render/i.test(card);
  // a second and a half each on a processor: the first ones only, the opening is what counts most
  const todo = wantedLooks(p, aspect, tight, strong ? 60 : 12);
  if (!todo.length) return p;
  const { ensureMedia, getImage } = await import('./media'), { cachedAnalysis, pageSignature } = await import('../lib/analysisCache'), found = new Map<string, { x: number; y: number }>(), key = (id: string, f: Rect) => `${id}|${f.x},${f.y}`;
  for (const [i, t] of todo.entries()) {
    step?.(i, todo.length);
    const pg = p.pages.find((g) => g.id === t.pageId)!;
    await ensureMedia(pg.mediaId, 'image').catch(() => undefined);
    const a = getImage(pg.mediaId);
    if (!a) continue;
    const x = Math.max(0, t.panel.x), y = Math.max(0, t.panel.y), r = { x, y, w: Math.min(t.panel.w, a.width - x), h: Math.min(t.panel.h, a.height - y) };
    try { found.set(key(pg.id, t.face), await cachedAnalysis('look', pageSignature(a.img, a.width, a.height), [r.x, r.y, r.w, r.h, t.face.x, t.face.y].map(Math.round).join(), () => heavy('faces', () => look(a.img, r, t.face, (k) => step?.(i, todo.length, k))))); }
    catch (e) { console.warn('Regard des personnages :', (e as Error).message); break; }
  }
  return found.size ? { ...p, pages: p.pages.map((g) => (g.faces?.some((f) => found.has(key(g.id, f))) ? { ...g, faces: g.faces.map((f) => { const l = found.get(key(g.id, f)); return l ? { ...f, look: l } : f; }) } : g)) } : p;
}

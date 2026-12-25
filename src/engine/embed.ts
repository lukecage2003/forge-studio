/**
 * Local meaning models: a French sentence and an English balloon that say the same thing end up close,
 * without any cloud service. They run in a Web Worker, are downloaded once and kept by the browser:
 *  - `large`: BGE-M3 (MIT, ~570 MB), the most accurate, for a computer with 8 GB of memory;
 *  - `small`: multilingual E5 small (MIT, ~118 MB), for the others and when the large one fails;
 *  - `picture`: the multilingual text side of CLIP (Apache-2.0, ~135 MB): the French sentence itself is
 *    compared with the drawings (engine/clip gives the picture side), no translation in between.
 * Always the compact version on the processor: the same answer on every machine, the one that was measured.
 */
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';

import { heavy, onRelease } from './jobs';
import { hfFile, hfUrl, PATIENT_WORKER } from './hfModel';
import { QUIET_MS, watchWorker } from './modelWait';

export type Meaning = 'large' | 'small' | 'picture';
interface Model { repo: string; rev: string; pooling: 'cls' | 'mean'; options: Record<string, string>; label: string }
const CLIP_TEXT = 'sentence-transformers/clip-ViT-B-32-multilingual-v1';
const MODELS: Record<Meaning, Model> = {
  large: { repo: 'Xenova/bge-m3', rev: '4de13258303883538bd53b696b452bf8099f0858', pooling: 'cls', options: { dtype: 'q8' }, label: 'compréhension du récit' },
  small: { repo: 'Xenova/multilingual-e5-small', rev: '761b726dd34fb83930e26aab4e9ac3899aa1fa78', pooling: 'mean', options: { dtype: 'q8' }, label: 'compréhension du récit' },
  picture: { repo: CLIP_TEXT, rev: '58edf8cada9e398793dca955574a48cbb7f18be2', pooling: 'mean', options: { dtype: 'fp32', model_file_name: 'model_quint8_avx2' }, label: 'phrases ↔ dessins' },
};

/** the meaning model this computer can hold */
export const meaningFor = (memoryGb: number | null | undefined): 'large' | 'small' => ((memoryGb ?? 8) >= 8 ? 'large' : 'small');

/** what the match by meaning loads on this computer (for the check-up) */
export const MODELS_ON_DISK = (memoryGb?: number) => [MODELS[meaningFor(memoryGb)], MODELS.picture];

const code = `
import { pipeline, env } from '${LIB}';
env.allowLocalModels = false;
${PATIENT_WORKER}
let fe = null, loaded = '';
self.onmessage = async (ev) => {
  const { id, texts, model } = ev.data;
  try {
    if (loaded !== model.repo) {
      if (fe) await fe.dispose();
      fe = null; loaded = '';
      const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', p: (p.progress || 0) / 100 }); };
      fe = await pipeline('feature-extraction', model.repo, { ...model.options, revision: model.rev, device: 'wasm', progress_callback });
      loaded = model.repo;
    }
    const out = [];
    // one by one: a text padded to the longest of its batch does not give quite the same vector in a compact model
    for (let i = 0; i < texts.length; i++) {
      const t = await fe(texts[i], { pooling: model.pooling, normalize: true });
      out.push(Float32Array.from(t.data));
      self.postMessage({ id, type: 'step', p: (i + 1) / texts.length });
    }
    self.postMessage({ id, type: 'done', out });
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`;

let worker: Worker | null = null;
let seq = 0;
const cache = new Map<string, Float32Array>();
onRelease('meaning', () => { worker?.terminate(); worker = null; });

/** last layer of the multilingual CLIP text model (768 → 512), kept in a small file of its own */
let dense: Promise<Float32Array> | null = null;
const denseLayer = () => (dense ??= (async () => {
  const b = await (await hfFile(hfUrl(CLIP_TEXT, MODELS.picture.rev, '2_Dense/model.safetensors'))).arrayBuffer();
  const n = Number(new DataView(b).getBigUint64(0, true));
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))) as Record<string, { data_offsets: [number, number]; shape: number[] }>;
  const [from, to] = head['linear.weight'].data_offsets;
  return new Float32Array(b.slice(8 + n + from, 8 + n + to));
})().catch((e) => { dense = null; throw e; }));

/** matrix × vector, normalised (pure) */
export function project(w: Float32Array, v: Float32Array): Float32Array {
  const rows = w.length / v.length, out = new Float32Array(rows);
  let n = 0;
  for (let r = 0; r < rows; r++) { let s = 0; for (let k = 0; k < v.length; k++) s += w[r * v.length + k] * v[k]; out[r] = s; n += s * s; }
  n = Math.sqrt(n) || 1;
  return out.map((x) => x / n);
}

/** one normalised vector per text; `role` matters to the small model, which was taught questions and passages apart */
export async function embed(texts: string[], which: Meaning = 'small', role: 'query' | 'passage' = 'query', onProgress?: (label: string, p: number) => void): Promise<Float32Array[]> {
  const m = MODELS[which];
  const key = (t: string) => `${which}|${which === 'small' ? role : ''}|${t}`;
  const todo = [...new Set(texts.filter((t) => t && !cache.has(key(t))))];
  if (todo.length) await heavy('meaning', async () => {
    const w0 = which === 'picture' ? await denseLayer() : null;
    worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    const id = ++seq;
    const vecs: Float32Array[] = await new Promise((res, rej) => {
      const w = worker!;
      const fail = (msg: string) => { watch.done(); w.removeEventListener('message', h); rej(new Error('Modèle de compréhension : ' + msg)); };
      // library or model that never arrives: the worker is dropped (the next edit tries again), the match goes on without it
      const watch = watchWorker(w, (e) => { w.terminate(); if (worker === w) worker = null; fail(e.message); }, QUIET_MS);
      const h = (ev: MessageEvent) => {
        const d = ev.data;
        if (d.id !== id) return;
        watch.alive();
        if (d.type === 'load') onProgress?.(`Chargement du modèle : ${m.label} (une seule fois)…`, d.p);
        if (d.type === 'step') onProgress?.(which === 'picture' ? 'Tes phrases face aux dessins…' : 'Compréhension du récit…', d.p);
        if (d.type === 'error') fail(d.message);
        if (d.type === 'done') { watch.done(); w.removeEventListener('message', h); res(d.out); }
      };
      w.addEventListener('message', h);
      w.postMessage({ id, texts: which === 'small' ? todo.map((t) => `${role}: ${t}`) : todo, model: m });
    });
    todo.forEach((t, i) => cache.set(key(t), w0 ? project(w0, vecs[i]) : vecs[i]));
  });
  return texts.map((t) => cache.get(key(t)) ?? new Float32Array(0));
}


import { heavy, onRelease } from './jobs';
import { LOAD_LIMIT_MS } from './modelWait';

/**
 * Who speaks, and when: the Silero voice detector (v5, MIT, 2 MB in public/models,
 * see NOTICE.md) run by onnxruntime-web in a Web Worker. It tells a voice from a
 * breath, a knock or a fan, which a sound level alone can't. The processor is enough
 * (a minute of voice takes about a second) and the answer is the same on every machine.
 * When it can't run, engine/speech goes on with the sound level, as before.
 */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';

const code = `
import * as ort from '${ORT}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = 1;
let sess = null;
self.onmessage = async (ev) => {
  const { id, url, pcm } = ev.data;
  try {
    if (!sess) sess = await ort.InferenceSession.create(await (await fetch(url)).arrayBuffer(), { executionProviders: ['wasm'] });
    const N = 512, C = 64, n = Math.ceil(pcm.length / N), out = new Float32Array(n), x = new Float32Array(C + N);
    let state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
    const sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []);
    for (let i = 0; i < n; i++) {
      const f = pcm.subarray(i * N, (i + 1) * N);
      x.fill(0, C); x.set(f, C);
      const r = await sess.run({ input: new ort.Tensor('float32', x.slice(), [1, C + N]), state, sr });
      state = r.stateN; out[i] = r.output.data[0];
      x.copyWithin(0, N);
    }
    self.postMessage({ id, out }, [out.buffer]);
  } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};`;

let worker: Worker | null = null, seq = 0, broken = false;
const waiting = new Map<number, (v: Float32Array | null) => void>();
const stop = () => { worker?.terminate(); worker = null; for (const f of waiting.values()) f(null); waiting.clear(); };
onRelease('vad', stop);

/** probability of a voice every 32 ms (16 kHz mono in), or null when the detector can't run here */
export function speechProbs(pcm: Float32Array): Promise<Float32Array | null> {
  if (broken || typeof Worker === 'undefined' || !pcm.length) return Promise.resolve(null);
  return heavy('vad', () => new Promise<Float32Array | null>((resolve) => {
    if (broken) { resolve(null); return; }
    const fail = (why: string) => { broken = true; console.warn('Détection de la voix indisponible :', why); stop(); };
    if (!worker) {
      worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
      worker.onmessage = (ev) => {
        const { id, out, error } = ev.data;
        if (error) { fail(error); return; }
        const f = waiting.get(id); waiting.delete(id); f?.(out);
      };
      worker.onerror = () => fail('le module n’a pas pu se charger (connexion ?)');
    }
    const id = ++seq;
    // a stalled download gives no error; a long take needs time in proportion
    const limit = setTimeout(() => { if (waiting.has(id)) fail('aucune réponse'); }, LOAD_LIMIT_MS + pcm.length / 16);
    waiting.set(id, (v) => { clearTimeout(limit); resolve(v); });
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    const copy = pcm.slice();
    worker.postMessage({ id, url: new URL(`${base}models/silero-vad-v5.onnx`, location.href).href, pcm: copy }, [copy.buffer]);
  }));
}

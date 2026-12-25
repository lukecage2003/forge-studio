import { ORT_CPU } from './aiLibs';
import { HF_FILE, hfUrl } from './hfModel';
import { heavy, onRelease } from './jobs';
import { MOOD_VECTORS } from './moodVectors';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';

/**
 * Three small models that look at and listen to finished media, on the processor, nothing sent:
 *   shots — TransNetV2 (Souček and Lokoč, MIT): where one shot ends and the next begins, dissolves included
 *   beats — Beat This! small (Foscarin et al., MIT): the beats of a music, any tempo, any bar
 *   mood  — CLAP (LAION, Apache-2.0 weights): what a music feels like
 * Each is loaded alone, the first time it is needed.
 */
const MEDIA_MODELS = {
  shots: [hfUrl('elya5/transnetv2', 'e1cfcb717af91e41ffb84b5fd851505682c576ee', 'transnetv2.onnx')],
  beats: [
    hfUrl('tuneperfect/beat-this-onnx', '93b53ffd41d7c69044b658a298b12278318c614d', 'logmel.onnx'),
    hfUrl('jenila-ai/beat-this-small0-onnx', 'a1e1e4a99a55e167f4a7dc2df254ae404c2729ec', 'beat_this_small0.onnx'),
  ],
  mood: [hfUrl('Xenova/clap-htsat-unfused', 'c28f2883575e590e04d3146ff0713c2448d691ba', 'onnx/audio_model_quantized.onnx')],
};

const code = `
${ORT_CPU}
${HF_FILE}
const kept = {};
const sessions = async (kind, urls) => kept[kind] ??= await (async () => {
  const out = [];
  for (let i = 0; i < urls.length; i++) {
    const b = await hfFile(urls[i], (d, t) => self.postMessage({ load: (i + (t ? d / t : 0)) / urls.length }));
    out.push(await ort.InferenceSession.create(await b.arrayBuffer(), { executionProviders: ['wasm'] }));
  }
  return out;
})();
const run = {
  // 100 pictures of 48 × 27 at a time, the middle 50 kept; the first and last pictures are repeated around
  // « first » and « total » place this part in the whole video; answers for « count » pictures from « from »
  shots: async ([net], { frames, first, total, from, count }) => {
    const F = 48 * 27 * 3, n = count, one = new Float32Array(n), many = new Float32Array(n), names = net.outputNames;
    for (let i = 0; i < n; i += 50) {
      const x = new Float32Array(100 * F);
      for (let k = 0; k < 100; k++) { const j = (Math.max(0, Math.min(total - 1, from + i - 25 + k)) - first) * F; for (let q = 0; q < F; q++) x[k * F + q] = frames[j + q]; }
      const r = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 100, 27, 48, 3]) });
      for (let k = 0; k < 50 && i + k < n; k++) { one[i + k] = r[names[0]].data[25 + k]; many[i + k] = r[names[1]].data[25 + k]; }
      self.postMessage({ step: Math.min(1, (i + 50) / n) });
    }
    return { one, many };
  },
  // 22 050 Hz, 50 pictures of the spectrum per second, 30 s at a time
  beats: async ([mel, net], { pcm }) => {
    const SR = 22050, HOP = 441, LEN = 1500, EDGE = 6, total = Math.floor(pcm.length / HOP) + 1, out = new Float32Array(total).fill(-9), down = new Float32Array(total).fill(-9);
    for (let i = 0; i < total; i += LEN - 2 * EDGE) {
      const a = Math.max(0, i - EDGE), part = pcm.subarray(a * HOP, Math.min(pcm.length, (a + LEN) * HOP));
      if (part.length < SR / 2) break;
      const spect = (await mel.run({ [mel.inputNames[0]]: new ort.Tensor('float32', part, [part.length]) }))[mel.outputNames[0]];
      const T = Math.min(LEN, spect.dims[0]);
      const r = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', spect.data.slice(0, T * 128), [1, T, 128]) });
      for (let k = i ? EDGE : 0; k < T && a + k < total; k++) if (out[a + k] === -9) { out[a + k] = r[net.outputNames[0]].data[k]; down[a + k] = r[net.outputNames[1]].data[k]; }
      self.postMessage({ step: Math.min(1, (a + T) / total) });
    }
    return { beat: out, down };
  },
  // 10 s at 48 kHz: 64 mel bands (Slaney), as CLAP was trained
  mood: async ([net], { pcm }) => {
    const N = 1024, HOP = 480, BANDS = 64, T = 1001, SR = 48000;
    const hz2 = (f) => (f < 1000 ? f / (200 / 3) : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27)), mel2 = (m) => (m < 15 ? m * (200 / 3) : 1000 * Math.exp((m - 15) * Math.log(6.4) / 27));
    const lo = hz2(50), hi = hz2(14000), pts = Array.from({ length: BANDS + 2 }, (_, i) => mel2(lo + (hi - lo) * i / (BANDS + 1)));
    const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)), out = new Float32Array(T * BANDS);
    const at = (i) => { const L = pcm.length; if (i < 0) i = -i; if (i >= L) i = 2 * L - 2 - i; return pcm[Math.max(0, Math.min(L - 1, i))]; };
    const re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2 + 1);
    for (let t = 0; t < T; t++) {
      for (let i = 0; i < N; i++) { let r = 0; for (let b = 0, q = i; b < 10; b++, q >>= 1) r = r << 1 | q & 1; re[r] = at(t * HOP - N / 2 + i) * win[i]; im[r] = 0; }
      for (let s = 2; s <= N; s *= 2) { const w = -2 * Math.PI / s; for (let k = 0; k < s / 2; k++) { const c = Math.cos(w * k), d = Math.sin(w * k); for (let i = k; i < N; i += s) { const j = i + s / 2, x = re[j] * c - im[j] * d, y = re[j] * d + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
      for (let i = 0; i <= N / 2; i++) P[i] = re[i] * re[i] + im[i] * im[i];
      for (let b = 0; b < BANDS; b++) {
        const A = pts[b], B = pts[b + 1], C = pts[b + 2]; let v = 0;
        for (let i = Math.floor(A * N / SR); i <= Math.min(N / 2, Math.ceil(C * N / SR)); i++) { const f = i * SR / N, w = Math.max(0, Math.min((f - A) / (B - A), (C - f) / (C - B))); v += w * P[i]; }
        out[t * BANDS + b] = 10 * Math.log10(Math.max(1e-10, v * 2 / (C - A)));
      }
    }
    const r = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', out, [1, 1, T, BANDS]) });
    return { vector: new Float32Array(r[net.outputNames[0]].data) };
  },
};
self.onmessage = async (ev) => {
  const { id, kind, urls, data } = ev.data;
  try { self.postMessage({ id, result: await run[kind](await sessions(kind, urls), data) }); }
  catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};`;

/** workers kept between two calls: the first does everything, the others only help with the cuts */
let workers: Worker[] = [], seq = 0;
const stop = () => { workers.forEach((w) => w.terminate()); workers = []; };
onRelease('media', stop);
/** progress of one call: download of the model (first time), then the work */
export type MediaProgress = (stage: 'load' | 'step', p: number) => void;

function send<T>(at: number, kind: keyof typeof MEDIA_MODELS, data: unknown, move: Transferable[], onProgress: MediaProgress): Promise<T> {
  return withQuietLimit<T>((alive, fail) => new Promise((resolve, reject) => {
    const w = (workers[at] ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' })), id = ++seq, watch = watchWorker(w, fail);
    w.onmessage = (ev) => {
      alive();
      if (ev.data.load != null) { onProgress('load', ev.data.load); return; }
      if (ev.data.step != null) { onProgress('step', ev.data.step); return; }
      if (ev.data.id !== id) return;
      watch.done();
      if (ev.data.error) reject(new Error(ev.data.error)); else resolve(ev.data.result as T);
    };
    w.postMessage({ id, kind, urls: MEDIA_MODELS[kind], data }, move);
  }), QUIET_MS);
}
const ask = <T>(kind: keyof typeof MEDIA_MODELS, data: unknown, move: Transferable[], on: MediaProgress): Promise<T> =>
  heavy('media', () => send<T>(0, kind, data, move, on)).catch((e) => { stop(); throw e; });

/**
 * How many copies of the cut finder work side by side. A website gets one core per model, so the video is
 * shared out between several (half of the cores, 4 at most, about 200 MB each); the PC app already gives
 * several cores to one. The parts are independent: the answer is the same with any number.
 */
export function shotWorkers(windows: number, cores = navigator.hardwareConcurrency || 2, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4, isolated = self.crossOriginIsolated): number {
  return isolated ? 1 : Math.max(1, Math.min(4, Math.floor(cores / 2), Math.floor(memory / 2), Math.ceil(windows / 3)));
}

/** frames: 48 × 27 RGB pictures one after the other. Chance of a cut at each one, and of being inside a transition */
export async function shotChances(frames: Uint8Array, on: MediaProgress = () => {}): Promise<{ one: Float32Array; many: Float32Array }> {
  const F = 48 * 27 * 3, total = frames.length / F, windows = Math.ceil(total / 50), n = shotWorkers(windows), per = Math.ceil(windows / n) * 50;
  const one = new Float32Array(total), many = new Float32Array(total), done = Array(n).fill(0);
  const part = async (k: number) => {
    const from = k * per, count = Math.min(per, total - from);
    if (count <= 0) { done[k] = 1; return; }
    const first = Math.max(0, from - 25), piece = frames.slice(first * F, Math.min(total, from + Math.ceil(count / 50) * 50 + 25) * F);
    const r = await send<{ one: Float32Array; many: Float32Array }>(k, 'shots', { frames: piece, first, total, from, count }, [piece.buffer], (s, p) => {
      if (s === 'load') { if (!k) on(s, p); return; }
      done[k] = p; on('step', done.reduce((a, b) => a + b, 0) / n);
    });
    one.set(r.one, from); many.set(r.many, from);
  };
  try {
    // the first part brings the model into the browser's cache, the others then read it from there
    await heavy('media', async () => { if (n > 1) await send(0, 'shots', { frames: new Uint8Array(F), first: 0, total: 1, from: 0, count: 1 }, [], (s, p) => { if (s === 'load') on(s, p); }); await Promise.all(done.map((_, k) => part(k))); });
  } catch (e) { stop(); throw e; }
  // the helpers give their memory back at once
  workers.splice(1).forEach((w) => w.terminate());
  return { one, many };
}

/** the mono sound at another rate, resampled by the browser */
async function monoAt(buf: AudioBuffer, sr: number, from = 0, to = buf.duration): Promise<Float32Array> {
  const len = Math.max(1, Math.round((to - from) * sr)), ctx = new OfflineAudioContext(1, len, sr), src = ctx.createBufferSource();
  src.buffer = buf; src.connect(ctx.destination); src.start(0, from, to - from);
  return (await ctx.startRendering()).getChannelData(0);
}

/** peaks of the model's answer: above zero, the highest of its 7 neighbours; two side by side are one beat */
export function peaksOf(l: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < l.length; i++) {
    if (l[i] <= 0) continue;
    let top = true;
    for (let k = Math.max(0, i - 3); k <= Math.min(l.length - 1, i + 3); k++) if (l[k] > l[i]) { top = false; break; }
    if (!top) continue;
    const last = out[out.length - 1];
    if (last != null && i - last <= 1) out[out.length - 1] = (last + i) / 2; else out.push(i);
  }
  return out;
}

/** beats and first beats of the bars, in seconds of the buffer */
export async function musicBeats(buf: AudioBuffer, from: number, to: number, on: MediaProgress = () => {}): Promise<{ beats: number[]; downs: number[] }> {
  const pcm = await monoAt(buf, 22050, from, to);
  const r = await ask<{ beat: Float32Array; down: Float32Array }>('beats', { pcm }, [pcm.buffer as ArrayBuffer], on);
  const beats = peaksOf(r.beat).map((i) => from + i / 50);
  const near = (t: number) => beats.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), beats[0] ?? t);
  return { beats, downs: [...new Set(peaksOf(r.down).map((i) => near(from + i / 50)))] };
}

/** the mood whose description is the closest to this music (10 s taken a third of the way in) */
export async function musicMood(buf: AudioBuffer, on: MediaProgress = () => {}): Promise<string> {
  const from = Math.max(0, Math.min(buf.duration / 3, buf.duration - 10.02));
  const pcm = await monoAt(buf, 48000, from, Math.min(buf.duration, from + 10.02));
  const { vector } = await ask<{ vector: Float32Array }>('mood', { pcm }, [pcm.buffer as ArrayBuffer], on);
  return closest(vector, MOOD_VECTORS);
}
/** how close the whole piece is to each mood (10 s at its start, its middle and its end, averaged): the highest is what is heard */
export async function moodScores(buf: AudioBuffer, from = 0, to = buf.duration): Promise<Record<string, number>> {
  const len = Math.min(10.02, to - from), at = to - from > 14 ? [from, (from + to - len) / 2, to - len] : [from], sum: Record<string, number> = {};
  for (const t of at) {
    const pcm = await monoAt(buf, 48000, t, t + len), { vector } = await ask<{ vector: Float32Array }>('mood', { pcm }, [pcm.buffer as ArrayBuffer], () => {});
    for (const [k, v] of Object.entries(likeness(vector, MOOD_VECTORS))) sum[k] = (sum[k] ?? 0) + v / at.length;
  }
  return sum;
}
/** pure: the label of the nearest direction */
export function closest(v: ArrayLike<number>, labels: Record<string, string>): string {
  return Object.entries(likeness(v, labels)).reduce((a, b) => (b[1] > a[1] ? b : a), ['', -Infinity])[0];
}
/** pure: how much this direction points to each label's */
export function likeness(v: ArrayLike<number>, labels: Record<string, string>): Record<string, number> {
  return Object.fromEntries(Object.entries(labels).map(([k, b64]) => {
    const q = Int8Array.from(atob(b64), (c) => c.charCodeAt(0));
    let d = 0, n = 0;
    for (let i = 0; i < q.length; i++) { d += q[i] * v[i]; n += q[i] * q[i]; }
    return [k, d / Math.sqrt(n)];
  }));
}

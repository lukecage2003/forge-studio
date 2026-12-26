import { ORT_CPU } from './aiLibs';
import { analyseNoise, cleanVoice, reductionFor, type DenoiseMode, type NoiseReport } from './denoise';
import { HF_FILE, hfUrl } from './hfModel';
import { onRelease } from './jobs';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';
import { rest } from '../lib/rest';

/**
 * DeepFilterNet3 (Hendrik Schröter and contributors, MIT or Apache-2.0, https://github.com/Rikorose/DeepFilterNet):
 * a network that knows what a voice is, and takes out the rest: a fan, the street, a keyboard, which the classic
 * reduction (./denoise) can only do for a steady noise. The network is a public ONNX export (soniqo, MIT); the signal
 * processing around it is rewritten here from the project's own source (libDF, df/enhance.py).
 * Runs on this computer. On any failure the classic reduction does the work.
 */
const SR = 48000, FFT = 960, HOP = 480, BINS = 481, BANDS = 32, DF = 96, ORDER = 5, AHEAD = 2, ALPHA = 0.99;
const URL_ = hfUrl('soniqo/DeepFilterNet3-ONNX', '63d8ba442ba900143c468b798e94a04009b2f0c9', 'deepfilter.onnx');

/* ------------------------------------------------ signal (pure) */

/** mixed-radix FFT for a length made of 2, 3 and 5; `out` receives re/im interleaved */
function makeFft(n: number) {
  const cos = new Float64Array(n), sin = new Float64Array(n);
  for (let i = 0; i < n; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  const factors: number[] = [];
  for (let m = n; m > 1;) { const p = [4, 2, 3, 5].find((q) => m % q === 0); if (!p) throw new Error('taille FFT'); factors.push(p); m /= p; }
  const tr = new Float64Array(5), ti = new Float64Array(5);
  const go = (ir: Float64Array, ii: Float64Array, at: number, step: number, or: Float64Array, oi: Float64Array, o: number, m: number, d: number) => {
    if (m === 1) { or[o] = ir[at]; oi[o] = ii[at]; return; }
    const p = factors[d], q = m / p, w = n / m;
    for (let k = 0; k < p; k++) go(ir, ii, at + k * step, step * p, or, oi, o + k * q, q, d + 1);
    for (let j = 0; j < q; j++) {
      for (let k = 0; k < p; k++) { const a = j * k * w, r = or[o + k * q + j], i = oi[o + k * q + j]; tr[k] = r * cos[a] - i * sin[a]; ti[k] = r * sin[a] + i * cos[a]; }
      for (let u = 0; u < p; u++) {
        let r = tr[0], i = ti[0];
        for (let k = 1; k < p; k++) { const a = ((u * k) % p) * (n / p); r += tr[k] * cos[a] - ti[k] * sin[a]; i += tr[k] * sin[a] + ti[k] * cos[a]; }
        or[o + u * q + j] = r; oi[o + u * q + j] = i;
      }
    }
  };
  return (ir: Float64Array, ii: Float64Array, or: Float64Array, oi: Float64Array) => go(ir, ii, 0, 1, or, oi, 0, n, 0);
}

/** width of each hearing band, in frequency bins (libDF `erb_fb`) */
export function erbWidths(): number[] {
  const toErb = (f: number) => 9.265 * Math.log1p(f / (24.7 * 9.265)), toHz = (e: number) => 24.7 * 9.265 * (Math.exp(e / 9.265) - 1);
  const step = toErb(SR / 2) / BANDS, out: number[] = [];
  let prev = 0, over = 0;
  for (let i = 1; i <= BANDS; i++) {
    const fb = Math.round(toHz(i * step) / (SR / FFT));
    let n = fb - prev - over;
    if (n < 2) { over = 2 - n; n = 2; } else over = 0;
    out.push(n); prev = fb;
  }
  out[BANDS - 1] += 1;
  out[BANDS - 1] -= out.reduce((a, b) => a + b, 0) - BINS;
  return out;
}

const WIN = Float64Array.from({ length: FFT }, (_, i) => { const s = Math.sin((0.5 * Math.PI * (i + 0.5)) / HOP); return Math.sin(0.5 * Math.PI * s * s); });

/** the network: features of T frames → gain of each band, and the filter of the low bins */
export type Infer = (erb: Float32Array, spec: Float32Array, frames: number) => Promise<{ mask: Float32Array; coefs: Float32Array }>;
const CHUNK = 1500, WARM = 200, TAIL = 10; // 15 s at a time; the network needs a moment to know the room again

/**
 * Cleans one 48 kHz channel. `limitDb`: never takes out more than this (the rest of the room stays, so the voice keeps
 * its place). `rest` hands the page back to the browser between two pieces.
 */
export async function deepFilter(x: Float32Array, infer: Infer, limitDb = 100, rest: () => Promise<void> = async () => {}): Promise<Float32Array> {
  const T = Math.ceil((x.length + FFT) / HOP), fft = makeFft(FFT), w = erbWidths();
  const re = new Float32Array(T * BINS), im = new Float32Array(T * BINS);
  const erb = new Float32Array(T * BANDS), spec = new Float32Array(2 * T * DF);
  const mean = Float64Array.from({ length: BANDS }, (_, i) => -60 - (30 * i) / (BANDS - 1));
  const unit = Float64Array.from({ length: DF }, (_, i) => 0.001 - (0.0009 * i) / (DF - 1));
  const a = new Float64Array(FFT), z = new Float64Array(FFT), or = new Float64Array(FFT), oi = new Float64Array(FFT);
  // 1. spectrum and what the network looks at
  for (let t = 0; t < T; t++) {
    const s = (t - 1) * HOP;
    for (let i = 0; i < FFT; i++) { a[i] = (x[s + i] ?? 0) * WIN[i]; z[i] = 0; }
    fft(a, z, or, oi);
    for (let k = 0; k < BINS; k++) { re[t * BINS + k] = or[k] / FFT; im[t * BINS + k] = oi[k] / FFT; }
    for (let b = 0, k = 0; b < BANDS; b++) {
      let e = 0;
      for (let j = 0; j < w[b]; j++, k++) e += (or[k] * or[k] + oi[k] * oi[k]) / (FFT * FFT);
      const db = 10 * Math.log10(e / w[b] + 1e-10);
      mean[b] = db * (1 - ALPHA) + mean[b] * ALPHA;
      erb[t * BANDS + b] = (db - mean[b]) / 40;
    }
    for (let k = 0; k < DF; k++) {
      const r = or[k] / FFT, i = oi[k] / FFT;
      unit[k] = Math.hypot(r, i) * (1 - ALPHA) + unit[k] * ALPHA;
      const q = 1 / Math.sqrt(unit[k]);
      spec[t * DF + k] = r * q; spec[(T + t) * DF + k] = i * q;
    }
    if (t % 400 === 399) await rest();
  }
  // 2. the network, piece by piece, and its answer applied to the untouched spectrum
  const out = new Float32Array(x.length), keep = 10 ** (-Math.abs(limitDb) / 20);
  const er = new Float64Array(FFT), ei = new Float64Array(FFT), mem = new Float64Array(HOP);
  for (let from = 0; from < T; from += CHUNK) {
    const lo = Math.max(0, from - WARM), hi = Math.min(T, from + CHUNK + TAIL), n = hi - lo;
    const s2 = new Float32Array(2 * n * DF);
    s2.set(spec.subarray(lo * DF, hi * DF)); s2.set(spec.subarray((T + lo) * DF, (T + hi) * DF), n * DF);
    const { mask, coefs } = await infer(erb.slice(lo * BANDS, hi * BANDS), s2, n);
    for (let t = from; t < Math.min(T, from + CHUNK); t++) {
      const u = t - lo, base = t * BINS;
      for (let b = 0, k = 0; b < BANDS; b++) for (let j = 0; j < w[b]; j++, k++) { er[k] = re[base + k] * mask[u * BANDS + b]; ei[k] = im[base + k] * mask[u * BANDS + b]; }
      for (let k = 0; k < DF; k++) {
        let r = 0, i = 0;
        for (let o = 0; o < ORDER; o++) {
          const tt = t + o - (ORDER - 1 - AHEAD);
          if (tt < 0 || tt >= T) continue;
          const c = ((o * n + u) * DF + k) * 2, xr = re[tt * BINS + k], xi = im[tt * BINS + k];
          r += xr * coefs[c] - xi * coefs[c + 1]; i += xr * coefs[c + 1] + xi * coefs[c];
        }
        er[k] = r; ei[k] = i;
      }
      for (let k = 0; k < BINS; k++) { er[k] = re[base + k] * keep + er[k] * (1 - keep); ei[k] = im[base + k] * keep + ei[k] * (1 - keep); }
      // 3. back to sound: the inverse FFT is the forward one of the conjugate
      ei[0] = 0; ei[HOP] = 0;
      for (let k = 1; k < HOP; k++) { er[FFT - k] = er[k]; ei[FFT - k] = ei[k]; ei[k] = -ei[k]; }
      fft(er, ei, or, oi);
      const s = (t - 1) * HOP;
      for (let i = 0; i < HOP; i++) { const at = s + i; if (at >= 0 && at < out.length) out[at] = mem[i] + or[i] * WIN[i]; mem[i] = or[HOP + i] * WIN[HOP + i]; }
      if (t % 400 === 399) await rest();
    }
  }
  return out;
}

/** any rate → another, band-limited (windowed sinc); same duration */
export function resample(x: Float32Array, from: number, to: number, length = Math.round((x.length * to) / from)): Float32Array {
  if (from === to) return x;
  const out = new Float32Array(length), k = Math.min(1, to / from), half = Math.ceil(24 / k);
  const weigh = (d: number) => { const p = Math.PI * d * k; return k * (p ? Math.sin(p) / p : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1))); };
  // between two usual rates the same few places come back again and again (160 from 44.1 to 48 kHz): their weights are worked
  // out once, instead of a sine and a cosine for each of the fifty neighbours of every sample
  let a = from, b = to; while (b) [a, b] = [b, a % b];
  const places = to / a, step = from / a, w = 2 * half + 1;
  if (Number.isInteger(from) && Number.isInteger(to) && places <= 2048) {
    const table = new Float64Array(places * w);
    for (let f = 0; f < places; f++) for (let o = -half; o <= half; o++) { const d = o - f / places; if (d >= -half) table[f * w + o + half] = weigh(d); }
    let base = 0, f = 0; const whole = Math.floor(step / places), part = step % places;
    for (let i = 0; i < length; i++) {
      const lo = Math.max(0, half - base), hi = Math.min(w - 1, x.length - 1 - base + half), t = f * w, at = base - half;
      let s = 0; for (let o = lo; o <= hi; o++) s += x[at + o] * table[t + o];
      out[i] = s; base += whole; f += part; if (f >= places) { f -= places; base++; }
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    const c = (i * from) / to, a = Math.max(0, Math.ceil(c - half)), b = Math.min(x.length - 1, Math.floor(c + half));
    let s = 0;
    for (let j = a; j <= b; j++) s += x[j] * weigh(j - c);
    out[i] = s;
  }
  return out;
}

/* ------------------------------------------------ the network, in a worker */

const code = `
${ORT_CPU}
${HF_FILE}
let sess = null;
self.onmessage = async (ev) => {
  const { id, erb, spec, T } = ev.data;
  try {
    sess ??= await ort.InferenceSession.create(await (await hfFile('${URL_}', (done, total) => self.postMessage({ progress: done / (total || 9e6) }))).arrayBuffer(), { executionProviders: ['wasm'] });
    const o = await sess.run({ feat_erb: new ort.Tensor('float32', erb, [1, 1, T, ${BANDS}]), feat_spec: new ort.Tensor('float32', spec, [1, 2, T, ${DF}]) });
    const mask = o.erb_mask.data.slice(), coefs = o.df_coefs.data.slice();
    self.postMessage({ id, ok: true, mask, coefs }, [mask.buffer, coefs.buffer]);
  } catch (e) { self.postMessage({ id, ok: false, message: String(e && e.message || e) }); }
};`;
let worker: Worker | null = null;
let seq = 0;
const stop = () => { worker?.terminate(); worker = null; };
onRelease('audio', stop);

const run: Infer = (erb, spec, T) => withQuietLimit<{ mask: Float32Array; coefs: Float32Array }>((alive, fail) => new Promise((resolve, reject) => {
  worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
  const w = worker, id = ++seq, watch = watchWorker(w, fail);
  w.onmessage = (ev) => {
    alive();
    if (ev.data.id !== id) return;
    watch.done();
    if (ev.data.ok) resolve(ev.data); else reject(new Error(ev.data.message));
  };
  w.postMessage({ id, erb, spec, T }, [erb.buffer, spec.buffer]);
}), QUIET_MS);

/**
 * The take without its noise, same rate and length. `null`: the model can't run here, the caller keeps the classic
 * reduction. To be called inside `heavy('audio', …)`, like the rest of the voice clean-up.
 */
export async function filterVoice(channels: Float32Array[], sr: number, limitDb: number): Promise<Float32Array[] | null> {
  if (typeof Worker === 'undefined' || !channels.length) return null;
  try {
    const out: Float32Array[] = [];
    for (const [i, c] of channels.entries()) {
      // a stereo file of a single microphone: the same work is not done twice
      const twin = channels.slice(0, i).findIndex((d) => d.length === c.length && d.every((v, k) => v === c[k]));
      if (twin >= 0) { out.push(out[twin].slice()); continue; }
      const y = await deepFilter(resample(c, sr, SR), run, limitDb, rest);
      if (!y.every(Number.isFinite)) throw new Error('résultat invalide');
      out.push(resample(y, SR, sr, c.length));
    }
    return out;
  } catch (e) {
    console.warn('DeepFilterNet indisponible, réduction de bruit classique :', (e as Error).message);
    stop();
    return null;
  }
}

/** how loud what the network takes out is, against the take itself (dB): about −28 on a clean voice, −15 with a keyboard */
export function removedDb(x: Float32Array, y: Float32Array): number {
  let a = 0, b = 0;
  for (let i = 0; i < x.length; i++) { a += x[i] * x[i]; b += (x[i] - y[i]) ** 2; }
  return a > 0 ? 10 * Math.log10(Math.max(b, 1e-20) / a) : -200;
}
/** above this, something that is not the voice is in the take */
const STRAY_DB = -21;

/** the classic reduction is told how much; the network needs a little more room to be worth it */
export const netLimit = (mode: DenoiseMode, classicDb: number) => (mode === 'light' ? 6 : mode === 'strong' ? 24 : Math.max(12, classicDb));

/**
 * The noise reduction of a take: the network when it can run here, the classic filter (./denoise) otherwise.
 * In « auto », a clean take is left alone; three short extracts are listened to first, since a keyboard or a
 * street is not in the noise floor the classic measure looks at.
 */
export async function cleanTake(channels: Float32Array[], sr: number, mode: DenoiseMode, filter = filterVoice): Promise<{ channels: Float32Array[]; report: NoiseReport }> {
  const x = channels[0], a = analyseNoise(x, sr), red = reductionFor(mode, a.snr, a.noiseDb);
  const untouched = { channels, report: { ...a, reductionDb: 0, noiseAfterDb: a.noiseDb, applied: false } };
  if (mode === 'off') return untouched;
  if (red <= 0) {
    const n = Math.min(x.length, Math.round(sr * 5));
    let stray = false;
    for (const at of [0.15, 0.5, 0.85]) {
      const s = Math.max(0, Math.min(x.length - n, Math.round(x.length * at - n / 2))), part = x.slice(s, s + n);
      const y = await filter([part], sr, 100);
      if (!y) return untouched;
      if (removedDb(part, y[0]) > STRAY_DB) { stray = true; break; }
    }
    if (!stray) return untouched;
  }
  const limit = netLimit(mode, red), out = await filter(channels, sr, limit);
  if (!out) return cleanVoice(channels, sr, mode);
  return { channels: out, report: { ...a, reductionDb: limit, noiseAfterDb: analyseNoise(out[0], sr).noiseDb, applied: true, by: 'DeepFilterNet' } };
}

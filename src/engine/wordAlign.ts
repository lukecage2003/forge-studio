import type { Word } from '../types';
import type { VideoLang } from './lang';
import { CPU_THREADS } from './hardware';
import { HF_FILE, hfUrl } from './hfModel';
import { heavy, onRelease } from './jobs';
import { saidNumber } from './numbers';
import { QUIET_MS, watchWorker, withQuietLimit } from './modelWait';

/**
 * WHEN each word is said, to a fiftieth of a second. Whisper gets the words right but places them loosely;
 * this is the method of WhisperX (forced alignment): a second network (wav2vec 2.0) gives, 50 times per second,
 * the letter being said, and the known text is laid on it by dynamic programming. Subtitles, cuts and zooms on a
 * word all follow. A word is moved only when the network is sure of it; otherwise it keeps its Whisper time.
 * Everything runs on this computer; on any failure the transcript stays as it was.
 */
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const FPS = 50, SR = 16000;

/** both Apache-2.0. The usual multilingual aligner (MMS) forbids commercial use: not taken. */
export const ALIGN_MODELS: Record<VideoLang, { url: string; mb: number; letters: Record<string, number> }> = {
  fr: {
    url: hfUrl('XDcobra/wav2vec2-large-xlsr-53-french-ONNX', '3c0b587393628693a0188aef25d29d6212dc8130', 'onnx/model_int8.onnx'), mb: 355,
    letters: { "'": 5, '-': 6, a: 7, b: 8, c: 9, d: 10, e: 11, f: 12, g: 13, h: 14, i: 15, j: 16, k: 17, l: 18, m: 19, n: 20, o: 21, p: 22, q: 23, r: 24, s: 25, t: 26, u: 27, v: 28, w: 29, x: 30, y: 31, z: 32, à: 33, â: 35, ä: 36, ç: 37, è: 38, é: 39, ê: 40, ë: 41, î: 43, ï: 44, ñ: 45, ô: 47, ö: 48, ù: 49, û: 51, ü: 52, œ: 56 },
  },
  en: {
    url: hfUrl('Xenova/wav2vec2-base-960h', 'a19f851b3d42865797e410752b4c570c871e4825', 'onnx/model_int8.onnx'), mb: 95,
    letters: { "'": 27, a: 7, b: 24, c: 19, d: 14, e: 5, f: 20, g: 21, h: 11, i: 10, j: 29, k: 26, l: 15, m: 17, n: 9, o: 8, p: 23, q: 30, r: 13, s: 12, t: 6, u: 16, v: 25, w: 18, x: 28, y: 22, z: 31 },
  },
};
/** end of a word in the network's alphabet */
const BAR = 4;
/** a word that can't be spelled (a number, a symbol): any sound fits */
const ANY = -1;

/** the word in the network's letters; a letter it doesn't know loses its accent, or is left out */
export function spell(word: string, letters: Record<string, number>, lang?: VideoLang): number[] {
  const out: number[] = [];
  // « 1941 »: its letters are those of « mille neuf cent quarante et un »
  const said = lang && /\d/.test(word) ? saidNumber(word, lang) : null;
  if (said) return said.split(' ').flatMap((w, i) => (i ? [BAR, ...spell(w, letters)] : spell(w, letters)));
  const w = word.toLowerCase().replace(/[’`]/g, "'").replace(/œ/g, letters.œ ? 'œ' : 'oe').replace(/æ/g, 'ae');
  // a code, a date: nobody can tell how it is read, not spelled
  if (/\d/.test(w)) return [ANY];
  for (const ch of w) {
    const k = letters[ch] ?? letters[ch.normalize('NFD')[0]];
    if (k != null && (ch !== '-' || out.length)) out.push(k);
  }
  while (out[out.length - 1] === letters['-']) out.pop();
  return out.some((k) => k !== letters["'"]) ? out : [ANY];
}

export interface Span { from: number; to: number; score: number }

/**
 * CTC forced alignment (Viterbi): for each token, its first and last frame and how sure the network is.
 * `logits` holds T frames of V scores; token 0 is the blank. Null when the text can't fit in the frames.
 */
export function ctcAlign(logits: Float32Array, T: number, V: number, tokens: number[]): Span[] | null {
  const N = tokens.length, S = 2 * N + 1;
  if (!N || T < N) return null;
  const lp = new Float32Array(T * V), any = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    let mx = -Infinity;
    for (let v = 0; v < V; v++) mx = Math.max(mx, logits[t * V + v]);
    let z = 0;
    for (let v = 0; v < V; v++) z += Math.exp(logits[t * V + v] - mx);
    const l = mx + Math.log(z);
    let best = -Infinity;
    for (let v = 0; v < V; v++) { const x = logits[t * V + v] - l; lp[t * V + v] = x; if (v > BAR && x > best) best = x; }
    any[t] = best;
  }
  const emit = (t: number, s: number) => (s % 2 === 0 ? lp[t * V] : tokens[(s - 1) / 2] === ANY ? any[t] : lp[t * V + tokens[(s - 1) / 2]]);
  let cur = new Float64Array(S).fill(-Infinity), next = new Float64Array(S);
  const back = new Uint8Array(T * S);
  cur[0] = emit(0, 0); cur[1] = emit(0, 1);
  for (let t = 1; t < T; t++) {
    for (let s = 0; s < S; s++) {
      let b = cur[s], k = 0;
      if (s > 0 && cur[s - 1] > b) { b = cur[s - 1]; k = 1; }
      // from a letter straight to the next one, unless it is the same letter twice (a blank must part them)
      if (s > 2 && s % 2 === 1 && tokens[(s - 1) / 2] !== tokens[(s - 3) / 2] && cur[s - 2] > b) { b = cur[s - 2]; k = 2; }
      next[s] = b === -Infinity ? b : b + emit(t, s);
      back[t * S + s] = k;
    }
    [cur, next] = [next, cur];
  }
  let s = cur[S - 1] >= cur[S - 2] ? S - 1 : S - 2;
  if (cur[s] === -Infinity) return null;
  const spans: Span[] = tokens.map(() => ({ from: -1, to: -1, score: 0 }));
  for (let t = T - 1; t >= 0; t--) {
    if (s % 2 === 1) { const p = spans[(s - 1) / 2]; if (p.to < 0) p.to = t; p.from = t; p.score += Math.exp(emit(t, s)); }
    s -= t ? back[t * S + s] : 0;
  }
  for (const p of spans) { if (p.from < 0) return null; p.score /= p.to - p.from + 1; }
  return spans;
}

/** pieces of at most `max` seconds, cut in the widest pause; a pause over 3 s always parts two pieces */
export function pieces(words: Word[], max = 20): [number, number][] {
  const out: [number, number][] = [];
  const cut = (a: number, b: number) => {
    let at = -1, wide = -1;
    for (let i = a + 1; i < b; i++) { const g = words[i].s - words[i - 1].e; if (g > wide) { wide = g; at = i; } }
    if (at < 0 || (words[b - 1].e - words[a].s <= max && wide <= 3)) { out.push([a, b]); return; }
    if (wide < 0.08) {
      // no pause at all: near the middle, so that both halves are short
      const mid = (words[a].s + words[b - 1].e) / 2;
      at = a + 1; for (let i = a + 1; i < b; i++) if (Math.abs(words[i].s - mid) < Math.abs(words[at].s - mid)) at = i;
    }
    cut(a, at); cut(at, b);
  };
  if (words.length) cut(0, words.length);
  return out;
}

/** below: the network did not hear that word there (another word, a name, noise) */
const SURE = 0.35;
/** further than this from Whisper's time: a repeated word was probably taken for another */
const FAR = 1;

/** the new times, word by word: only sure ones, never out of order, never shorter than what is heard */
export function placeWords(words: Word[], heard: (({ s: number; e: number; score: number }) | null)[]): { words: Word[]; moved: number; kept: number } {
  let moved = 0, kept = 0;
  const start = words.map((w, i) => { const h = heard[i]; const ok = !!h && h.score >= SURE && Math.abs(h.s - w.s) <= FAR; if (ok) moved++; else kept++; return ok ? h : null; });
  const out: Word[] = words.map((w, i) => { const h = start[i]; return h ? { ...w, s: h.s, e: Math.max(h.e, Math.min(w.e, h.e + 0.25)) } : { ...w }; });
  for (let i = 0; i < out.length; i++) {
    const p = out[i - 1], w = out[i];
    if (p && w.s < p.s + 0.02) w.s = p.s + 0.02;
    if (p && p.e > w.s) p.e = w.s;
    if (w.e < w.s + 0.04) w.e = w.s + 0.04;
  }
  for (const w of out) { w.s = Math.round(w.s * 1000) / 1000; w.e = Math.round(w.e * 1000) / 1000; }
  return { words: out, moved, kept };
}

const code = `
import * as ort from '${ORT}ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '${ORT}';
ort.env.wasm.numThreads = ${CPU_THREADS};
${HF_FILE}
let sess = null, loaded = '';
self.onmessage = async (ev) => {
  const { id, url, pcm } = ev.data;
  try {
    if (loaded !== url) {
      if (sess) await sess.release();
      sess = null; loaded = '';
      const blob = await hfFile(url, (done, total) => self.postMessage({ load: total ? done / total : 0 }));
      sess = await ort.InferenceSession.create(await blob.arrayBuffer(), { executionProviders: ['wasm'] });
      loaded = url;
    }
    let m = 0, v = 0;
    for (const x of pcm) m += x; m /= pcm.length;
    for (const x of pcm) v += (x - m) * (x - m); v = Math.sqrt(v / pcm.length + 1e-7);
    const r = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', pcm.map((x) => (x - m) / v), [1, pcm.length]) });
    const t = r[sess.outputNames[0]], out = new Float32Array(t.data);
    self.postMessage({ id, out, T: t.dims[1], V: t.dims[2] }, [out.buffer]);
  } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
};`;

let worker: Worker | null = null, seq = 0;
onRelease('align', () => { worker?.terminate(); worker = null; });

function letters(url: string, pcm: Float32Array, onLoad: (p: number) => void): Promise<{ out: Float32Array; T: number; V: number }> {
  return heavy('align', () => withQuietLimit<{ out: Float32Array; T: number; V: number }>((alive, fail) => new Promise((resolve, reject) => {
    worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    const w = worker, id = ++seq;
    const watch = watchWorker(w, fail);
    w.onmessage = (ev) => {
      alive();
      if (ev.data.load != null) { onLoad(ev.data.load); return; }
      if (ev.data.id !== id) return;
      watch.done();
      if (ev.data.error) reject(new Error(ev.data.error)); else resolve(ev.data);
    };
    const copy = pcm.slice();
    w.postMessage({ id, url, pcm: copy }, [copy.buffer]);
    // a slow processor needs time in proportion (20 s of voice at most), without a word in between
  }), QUIET_MS + 120_000)).catch((e) => { worker?.terminate(); worker = null; throw e; });
}

/** this computer can hold the model (about 1 GB while it runs) */
export const canAlign = () => typeof Worker !== 'undefined' && (((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) >= 4);

/**
 * The same words, placed on the voice (16 kHz mono). `words` comes back untouched when the model can't run here:
 * a transcript is never lost to this step.
 */
export async function alignWords(pcm: Float32Array, words: Word[], lang: VideoLang, onProgress: (label: string, p: number) => void = () => {}, signal?: AbortSignal): Promise<{ words: Word[]; moved: number; kept: number } | null> {
  if (!words.length || !canAlign()) return null;
  const M = ALIGN_MODELS[lang], heard: ({ s: number; e: number; score: number } | null)[] = words.map(() => null);
  const list = pieces(words);
  try {
    for (let k = 0; k < list.length; k++) {
      if (signal?.aborted) throw new DOMException('Annulé', 'AbortError');
      const [a, b] = list[k];
      const before = a ? (words[a - 1].e + words[a].s) / 2 : 0, after = b < words.length ? (words[b - 1].e + words[b].s) / 2 : pcm.length / SR;
      const from = Math.max(0, Math.min(words[a].s, Math.max(before, words[a].s - 0.6))), to = Math.min(pcm.length / SR, Math.max(words[b - 1].e, Math.min(after, words[b - 1].e + 0.6)));
      const part = pcm.subarray(Math.floor(from * SR), Math.ceil(to * SR));
      if (part.length < SR * 0.1) continue;
      onProgress('Calage des mots sur ta voix', k / list.length);
      const r = await letters(M.url, part, (p) => onProgress(`Calage des mots : modèle (${M.mb} Mo, une seule fois)`, p));
      const tokens: number[] = [], own: [number, number][] = [];
      for (let i = a; i < b; i++) { if (tokens.length) tokens.push(BAR); const s = spell(words[i].w, M.letters, lang); own.push([tokens.length, tokens.length + s.length]); tokens.push(...s); }
      const spans = ctcAlign(r.out, r.T, r.V, tokens);
      if (!spans) continue;
      own.forEach(([x, y], j) => {
        if (tokens[x] === ANY) return; // heard but not read: Whisper's time stays
        const q = spans.slice(x, y);
        heard[a + j] = { s: from + q[0].from / FPS, e: from + (q[q.length - 1].to + 1) / FPS, score: q.reduce((n, z) => n + z.score, 0) / q.length };
      });
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    console.warn('Calage fin des mots indisponible, temps de la transcription gardés :', (e as Error).message);
    return null;
  }
  return placeWords(words, heard);
}

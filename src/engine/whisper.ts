import { heavy, onRelease } from './jobs';
import type { Word } from '../types';
import { GPU_PICK, noteDevice, STRONG_CARD_TR } from './hardware';

/**
 * Local transcription with Whisper (transformers.js) in a Web Worker.
 * Runs entirely on this computer; the model (~80 MB for "base") is downloaded
 * once from Hugging Face and cached by the browser.
 */
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';

export const WHISPER_MODELS = {
  tiny: { id: 'onnx-community/whisper-tiny_timestamped', label: 'Rapide (tiny · ~40 Mo)' },
  base: { id: 'onnx-community/whisper-base_timestamped', label: 'Équilibré (base · ~80 Mo)' },
  small: { id: 'onnx-community/whisper-small_timestamped', label: 'Précis (small · ~250 Mo)' },
  // measured on one real French voice-over: 52 wrong words out of 361, against 60 with « small », and short words no longer run together; 4-bit weights, the same files on a card and on a processor
  turbo: { id: 'onnx-community/whisper-large-v3-turbo_timestamped', label: 'Le plus précis (turbo · ~760 Mo)', dtype: 'q4' },
};
export type WhisperModel = keyof typeof WHISPER_MODELS;

const workerCode = `
import { pipeline, env } from '${LIB}';
env.allowLocalModels = false;
${STRONG_CARD_TR}
${GPU_PICK}
let asr = null, loaded = '', dev = 'wasm';
self.onmessage = async (ev) => {
  const { pcm, model, language, dtype } = ev.data;
  try {
    if (!asr || loaded !== model) {
      let device = 'wasm';
      if (await gpuPick()) device = 'webgpu';
      const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ type: 'load', p: (p.progress || 0) / 100, file: p.file }); };
      // a card can refuse the model (driver, memory): then the processor takes over instead of failing
      try { asr = await pipeline('automatic-speech-recognition', model, { device, dtype: dtype || (device === 'webgpu' ? 'fp32' : 'q8'), progress_callback }); }
      catch (e) { if (device !== 'webgpu') throw e; device = 'wasm'; asr = await pipeline('automatic-speech-recognition', model, { device, dtype: dtype || 'q8', progress_callback }); }
      dev = device;
      loaded = model;
    }
    self.postMessage({ type: 'stage', stage: 'transcribe' });
    // the library's own 30 s chunking loses the first chunk when timestamps are per word:
    // windows are cut here (25 s, 4 s overlap) and merged on the main thread (mergeWindows)
    // 25 s, not 30: a window of exactly 30 s (the model's maximum) stops after a few words
    const SR = 16000, WIN = 25 * SR, HOP = 21 * SR;
    const windows = [];
    for (let at = 0; at < pcm.length; at += HOP) {
      // the last window is a full one too: a few seconds alone come back with wrong times and repeated words
      const o = Math.max(0, Math.min(at, pcm.length - WIN));
      const part = pcm.subarray(o, Math.min(pcm.length, o + WIN));
      if (part.length < SR * 0.3) break;
      const out = await asr(part, { language, task: 'transcribe', return_timestamps: 'word' });
      windows.push({ offset: o / SR, length: part.length / SR, chunks: out.chunks || [] });
      self.postMessage({ type: 'step', p: Math.min(1, (o + WIN) / pcm.length) });
      if (o + WIN >= pcm.length) break;
    }
    self.postMessage({ type: 'done', windows, device: dev });
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e && e.message || e) });
  }
};`;

let worker: Worker | null = null;

onRelease('whisper', () => { worker?.terminate(); worker = null; });

export function whisperTranscribe(
  pcm: Float32Array,
  model: WhisperModel,
  language: 'fr' | 'en',
  onProgress: (label: string, p: number) => void,
): Promise<Word[]> {
  return heavy('whisper', () => withLighter(pcm, model, language, onProgress));
}

function withLighter(pcm: Float32Array, model: WhisperModel, language: 'fr' | 'en', onProgress: (label: string, p: number) => void): Promise<Word[]> {
  return whisperNow(pcm, model, language, onProgress).catch((e) => {
    // the precise model can be too big for this computer: the next one down answers instead of nothing
    const lighter = model === 'turbo' ? 'small' : model === 'small' ? 'base' : null;
    if (!lighter || !/memory|alloc|out of bounds|bad_alloc|array buffer|device.*lost/i.test(String((e as Error).message))) throw e;
    worker?.terminate(); worker = null;
    onProgress('Pas assez de mémoire : modèle plus léger…', -1);
    return withLighter(pcm, lighter, language, onProgress);
  });
}

function whisperNow(
  pcm: Float32Array,
  model: WhisperModel,
  language: 'fr' | 'en',
  onProgress: (label: string, p: number) => void,
): Promise<Word[]> {
  worker ??= new Worker(URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' })), { type: 'module' });
  const w = worker;
  return new Promise((res, rej) => {
    w.onmessage = (ev) => {
      const d = ev.data;
      if (d.type === 'load') onProgress('Téléchargement du modèle…', d.p);
      if (d.type === 'stage') onProgress('Transcription en cours…', -1);
      if (d.type === 'step') onProgress('Transcription en cours…', d.p);
      if (d.type === 'error') rej(new Error('Whisper : ' + d.message));
      if (d.type === 'done') { if (d.device) noteDevice('Transcription (Whisper)', d.device); res(mergeWindows(d.windows)); }
    };
    // a worker that could not load never answers again: « Réessayer » must start a new one
    w.onerror = (e) => { w.terminate(); if (worker === w) worker = null; rej(new Error('Whisper : ' + (e.message || 'le module n’a pas pu se charger (connexion ?)'))); };
    const copy = new Float32Array(pcm);
    const m: { id: string; dtype?: string } = WHISPER_MODELS[model];
    w.postMessage({ pcm: copy, model: m.id, dtype: m.dtype, language: language === 'en' ? 'english' : 'french' }, [copy.buffer]);
  });
}

export interface WhisperWindow { offset: number; length: number; chunks: { text: string; timestamp: [number, number | null] }[] }
/**
 * Words of overlapping windows, back on one timeline. Both windows heard the overlap: they are joined on the
 * words they agree on there (the longest run, then the nearest to the middle), because the times of the same word
 * can differ by a second between them, and a cut by time alone writes it twice or loses it. Without a common
 * run, each window keeps the words that start on its side of the middle.
 */
export function mergeWindows(windows: WhisperWindow[]): Word[] {
  const lists = windows.map((win) => win.chunks.flatMap((c): Word[] => {
    const w = c.text.trim(), s = win.offset + c.timestamp[0], e = win.offset + (c.timestamp[1] ?? c.timestamp[0] + 0.3);
    return w ? [{ w, s: +s.toFixed(3), e: +Math.max(s + 0.05, e).toFixed(3) }] : [];
  }));
  const key = (w: Word) => w.w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');
  let out = lists[0] ?? [];
  for (let i = 1; i < lists.length; i++) {
    const from = windows[i].offset, to = windows[i - 1].offset + windows[i - 1].length, mid = (from + to) / 2, next = lists[i];
    let best: { a: number; b: number; n: number; far: number } | null = null;
    // the times of a word at the end of a window can be several seconds off: only the overlap itself bounds the search
    for (let a = Math.max(0, out.findIndex((w) => w.s >= from - 1)); a < out.length; a++) for (let b = 0; b < next.length && next[b].s < to + 1; b++) {
      let n = 0;
      while (a + n < out.length && b + n < next.length && key(out[a + n]) && key(out[a + n]) === key(next[b + n]) && out[a + n].s >= from - 1) n++;
      const far = n ? Math.abs((out[a].s + out[a + n - 1].e) / 2 - mid) : 0;
      if (n >= 2 && (!best || n > best.n || (n === best.n && far < best.far))) best = { a, b, n, far };
    }
    if (best) {
      const half = Math.ceil(best.n / 2);
      out = [...out.slice(0, best.a + half), ...next.slice(best.b + half)];
    } else out = [...out.filter((w) => w.s < mid), ...next.filter((w) => w.s >= mid)];
    // a time that steps back at the join would put two words in the wrong order
    for (let k = 1; k < out.length; k++) if (out[k].s < out[k - 1].s) out[k] = { ...out[k], s: out[k - 1].s, e: Math.max(out[k].e, out[k - 1].s + 0.05) };
  }
  return joinElisions(out);
}

/**
 * Whisper cuts « c'est », « l'ombre », « Spider-Man » into two pieces (« c » + « 'est »): put back together
 * as the speaker said them, so the subtitles never read « c 'est ».
 */
export function joinElisions(words: Word[]): Word[] {
  const out: Word[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    const glue = prev && w.s - prev.e < 0.35 && (/^['’-]/.test(w.w) || /['’-]$/.test(prev.w) || (/^[cdjlmnstq]$|^qu$|^jusqu$|^lorsqu$|^puisqu$/i.test(prev.w) && /^['’]/.test(w.w)));
    if (glue) out[out.length - 1] = { ...prev, w: prev.w + w.w, e: w.e };
    else out.push({ ...w });
  }
  return out;
}

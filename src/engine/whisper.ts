import { heavy, onRelease } from './jobs';
import type { Word } from '../types';
import { GPU_PICK, noteDevice, STRONG_CARD_TR } from './hardware';

/**
 * Local transcription with Whisper (transformers.js) in a Web Worker.
 * Runs entirely on this computer; the model (~80 MB for "base") is downloaded
 * once from Hugging Face and cached by the browser.
 */
import { PATIENT_WORKER } from './hfModel';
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
${PATIENT_WORKER}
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
  return heavy('whisper', async () => {
    const words = await withLighter(pcm, model, language, onProgress), left = unheardSpeech(pcm, words).sort((a, b) => b.e - b.s - (a.e - a.s)).slice(0, 6).sort((a, b) => a.s - b.s);
    let out = words;
    const alone = async (g: { s: number; e: number }, label: string) => {
      // each piece alone, with a little silence around it: next to its first take, a repeat is swallowed again
      const part = pcm.subarray(Math.max(0, Math.floor(g.s * 16000)), Math.ceil(g.e * 16000)), padded = new Float32Array(part.length + 16000);
      padded.set(part, 8000);
      const again = await withLighter(padded, model, language, () => onProgress(label, 0.99)).catch(() => [] as Word[]);
      return again.map((w) => ({ ...w, s: +(w.s - 0.5 + g.s).toFixed(3), e: +(w.e - 0.5 + g.s).toFixed(3) }));
    };
    for (const [i, g] of left.entries()) out = withUnheard(out, await alone(g, `Passage réécouté ${i + 1}/${left.length}`), g, pcm);
    // a false start hidden under a word drawn out over it
    const hidden = hiddenStarts(pcm, out).slice(0, 8);
    for (const [i, g] of hidden.entries()) out = withRestart(out, await alone(g, `Reprise réécoutée ${i + 1}/${hidden.length}`), g);
    return out;
  });
}

/** loudness by steps of 20 ms, and the level over which the voice speaks in this very recording */
function voiced(pcm: Float32Array): { on: Uint8Array; step: number } {
  const step = 320, n = Math.floor(pcm.length / step), db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (let k = i * step; k < (i + 1) * step; k++) m = Math.max(m, Math.abs(pcm[k])); db[i] = 20 * Math.log10(m + 1e-5); }
  const sorted = Float32Array.from(db).sort(), low = sorted[Math.floor(n * 0.1)] ?? -100, high = sorted[Math.floor(n * 0.95)] ?? 0;
  // no real silence in it (music, noise): nothing can be said about what was not heard
  return { on: Uint8Array.from(db, (v) => (high - low >= 18 && v > low + (high - low) * 0.55 ? 1 : 0)), step };
}
/** a word as long as it takes to say it: the transcription stretches some over the silence that follows */
const spoken = (w: Word) => ({ s: w.s, e: Math.min(w.e, w.s + 0.25 + 0.09 * w.w.length) });

/**
 * Speech the transcription wrote no word on. Whisper smooths a voice: a sentence said three times in a row is
 * written once, and the two others would stay in the sound, without subtitle and without anyone to cut them.
 */
export function unheardSpeech(pcm: Float32Array, words: Word[]): { s: number; e: number }[] {
  const { on, step } = voiced(pcm), dt = step / 16000, seg: { s: number; e: number }[] = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue;
    const last = seg[seg.length - 1], t = i * dt;
    if (last && t - last.e < 0.35) last.e = t + dt; else seg.push({ s: t, e: t + dt });
  }
  return seg.filter((g) => {
    if (g.e - g.s < 0.6) return false;
    const over = words.reduce((n, w) => { const x = spoken(w); return n + Math.max(0, Math.min(x.e, g.e) - Math.max(x.s, g.s)); }, 0);
    return over < (g.e - g.s) * 0.15;
  });
}

/** the words of a piece listened to alone take their place; the same words written nearby over silence were these, at a wrong time */
export function withUnheard(words: Word[], again: Word[], g: { s: number; e: number }, pcm: Float32Array): Word[] {
  const key = (w: Word) => w.w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, ''), fresh = again.filter((w) => key(w) && w.s > g.s - 0.4 && w.s < g.e);
  // more letters than a mouth can say in that time: an invention, not a voice
  if (fresh.length < 2 || again.reduce((n, w) => n + key(w).length, 0) > (g.e - g.s) * 26) return words;
  const { on, step } = voiced(pcm), quiet = (w: Word) => { const x = spoken(w), a = Math.floor((x.s * 16000) / step), b = Math.ceil((x.e * 16000) / step); let n = 0; for (let i = a; i < b; i++) n += on[i] ?? 0; return n < (b - a) * 0.2; };
  const run = fresh.map(key).join(' ');
  for (let i = 0; i + fresh.length <= words.length; i++) {
    const old = words.slice(i, i + fresh.length);
    if (Math.abs(old[0].s - g.s) < 12 && old.map(key).join(' ') === run && old.filter(quiet).length > old.length / 2) return [...words.slice(0, i), ...words.slice(i + fresh.length), ...fresh].sort((a, b) => a.s - b.s);
  }
  return [...words, ...fresh.map((w) => ({ ...w, s: Math.max(g.s - 0.05, w.s) }))].sort((a, b) => a.s - b.s);
}

/**
 * « qui veut déjà… qui veut absolument », written « qui veut absolument » with a last word two seconds long: under a word
 * far longer than it takes to say, the voice stops then speaks again. `g` is that second start, with a little of what follows to be understood.
 */
export function hiddenStarts(pcm: Float32Array, words: Word[]): { s: number; e: number; at: number }[] {
  const { on, step } = voiced(pcm), dt = step / 16000, out: { s: number; e: number; at: number }[] = [];
  for (const w of words) {
    if (w.e - w.s < spoken(w).e - w.s + 0.5 || w.e - w.s > 4) continue;
    // the last silence of 0.25 s or more inside the word, with voice before it
    let from = -1, quiet = 0, before = 0;
    for (let i = Math.floor(w.s / dt); i < Math.min(on.length, Math.ceil(w.e / dt)); i++) {
      if (!on[i]) { quiet++; continue; }
      if (quiet * dt >= 0.25 && before * dt >= 0.1) from = i;
      quiet = 0; before++;
    }
    if (from >= 0 && w.e - from * dt >= 0.2) out.push({ s: +Math.max(w.s, from * dt - 0.08).toFixed(3), e: +(w.e + 0.9).toFixed(3), at: w.s });
  }
  return out;
}

/** the second start takes its words back: only when it comes back to the very word that hid it, after words just said */
export function withRestart(words: Word[], again: Word[], g: { s: number; e: number; at: number }): Word[] {
  const key = (w: Word) => w.w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, ''), i = words.findIndex((w) => w.s === g.at);
  if (i < 0) return words;
  const all = again.filter((w) => key(w)), fresh = all.slice(0, all.findIndex((w) => key(w) === key(words[i])) + 1).map((w) => ({ ...w }));
  if (fresh.length < 2 || fresh.length > 7) return words;
  const said = fresh.slice(0, -1), n = said.length;
  if (words.slice(Math.max(0, i - n), i).map(key).join(' ') !== said.map(key).join(' ')) return words;
  // on so short a piece the times are sometimes lost (all at its end): the words share the time there is
  const end = words[i].e, lost = fresh.some((w, k) => w.s < g.s - 0.3 || w.s >= end || (k > 0 && w.s <= fresh[k - 1].s));
  if (lost) fresh.forEach((w, k) => { w.s = +(g.s + 0.08 + ((end - g.s - 0.08) * k) / (n + 1)).toFixed(3); w.e = +(g.s + 0.08 + ((end - g.s - 0.08) * (k + 1)) / (n + 1)).toFixed(3); });
  const last = fresh[n], kept = { ...words[i], s: Math.max(last.s, g.s), e: Math.max(end, last.s + 0.1) };
  return [...words.slice(0, i), ...said.map((w) => ({ ...w, w: w.w.toLowerCase(), s: Math.max(w.s, g.s) })), kept, ...words.slice(i + 1)];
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
 * run, each window keeps the words that start on its side of the middle, and those the other one missed.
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
    } else {
      // one window can miss words the other heard: they are kept up to where it hears again
      const first = next.find((w) => w.s >= mid)?.s ?? to + 1, before = out.filter((w) => w.s < mid || w.e <= first + 0.05), last = before[before.length - 1]?.e ?? from;
      out = [...before, ...next.filter((w) => w.s >= mid || (w.s >= last - 0.05 && w.s >= from))].sort((x, y) => x.s - y.s);
    }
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

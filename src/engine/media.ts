import type { Disguise } from './disguise';
import { idb } from '../lib/db';
import { uid } from '../lib/util';
import { rest } from '../lib/rest';
import { keepVoice, keptVoice, voiceOfKey } from './keptVoice';
import { inPieces, levelTake, LONG_TAKE } from './longTake';
import { pageBudget, toSleep } from './pageMemory';

/** Runtime caches for decoded media. Blobs live in IndexedDB, decoded forms live here. */
export interface ImageAsset {
  /** always drawable: the decoded page, or the file itself while the page sleeps (engine/pageMemory). Read it when drawing, never keep it */
  img: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  /** tiny downscaled copy, upscaled at draw time = cheap, filter-free blur */
  blur: HTMLCanvasElement;
  url: string;
  /** the page in small, for the lists and the timeline: they never decode the full page a second time */
  thumb?: string;
  /** when it was last looked at, and whether only the file is kept */
  used: number;
  asleep?: boolean;
}

const images = new Map<string, ImageAsset>();
const audios = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();

export const onMediaChange = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((f) => f());

let actx: AudioContext | null = null;
export const audioCtx = () => (actx ??= new AudioContext({ latencyHint: 'interactive' }));

let looks = 0;
export const getImage = (id: string) => { const a = images.get(id); if (a) a.used = ++looks; return a; };
export const getAudio = (id: string) => audios.get(id);

/** soft, colourful blurred copy of the page, used behind panels and whenever nothing else fills the frame */
function makeBlur(img: CanvasImageSource, w: number, h: number) {
  const small = document.createElement('canvas');
  const s = 48 / Math.max(w, h);
  small.width = Math.max(4, Math.round(w * s));
  small.height = Math.max(4, Math.round(h * s));
  const sx = small.getContext('2d')!;
  sx.imageSmoothingQuality = 'high';
  sx.drawImage(img, 0, 0, small.width, small.height);
  const c = document.createElement('canvas');
  c.width = small.width * 3;
  c.height = small.height * 3;
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.filter = 'blur(4px) saturate(1.25)';
  x.drawImage(small, -4, -4, c.width + 8, c.height + 8);
  x.filter = 'none';
  return c;
}

/** the small copy, made after the page is shown */
function makeThumb(a: ImageAsset) {
  const s = Math.min(1, 900 / Math.max(a.width, a.height));
  if (s > 0.7) return;
  const c = document.createElement('canvas');
  c.width = Math.round(a.width * s); c.height = Math.round(a.height * s);
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(a.img, 0, 0, c.width, c.height);
  c.toBlob((b) => { if (b) { a.thumb = URL.createObjectURL(b); emit(); } }, 'image/webp', 0.85);
}

/* ---- pages asleep (engine/pageMemory) */
const budget = pageBudget(typeof navigator === 'undefined' ? null : (navigator as Navigator & { deviceMemory?: number }).deviceMemory);
const weigh = (a: ImageAsset) => a.width * a.height * 4;
const awake = () => [...images].filter(([, a]) => !a.asleep && !('src' in a.img)).map(([id, a]) => ({ id, bytes: weigh(a), used: a.used }));
/** pages being decoded right now, counted as pages of a usual size: a whole project opens at once */
let decoding = 0;
const full = () => awake().reduce((n, a) => n + a.bytes, decoding * 24e6) >= budget;
const element = (url: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Image illisible')); i.src = url; });
async function sleepSome(keep?: ReadonlySet<string>) {
  for (const id of toSleep(awake(), budget, keep)) {
    const a = images.get(id), bmp = a?.img;
    if (!a || !bmp || 'src' in bmp) continue;
    a.asleep = true;
    try { a.img = await element(a.url); } catch { a.asleep = false; continue; }
    // whoever is drawing it right now finishes first
    setTimeout(() => bmp.close(), 15000);
  }
}
/** these pages are about to be filmed: decoded and kept, others go to sleep if there are too many */
export async function wakeImages(ids: Iterable<string>): Promise<void> {
  const keep = new Set(ids), up: Promise<void>[] = [];
  for (const id of keep) {
    const a = images.get(id); if (!a) continue;
    a.used = ++looks;
    if (a.asleep && 'src' in a.img) up.push((async () => { try { const bmp = await createImageBitmap(await (await fetch(a.url)).blob()); if (images.get(id) === a && a.asleep) { a.img = bmp; a.asleep = false; } else bmp.close(); } catch { /* it stays drawable as it is */ } })());
  }
  if (!up.length) return;
  await Promise.all(up);
  await sleepSome(keep);
}
/** the small copies of the pages that open asleep: one at a time, in the background, kept for the next opening */
let small: Promise<void> = Promise.resolve();
function thumbLater(id: string, a: ImageAsset, blob: Blob) {
  small = small.then(async () => {
    if (images.get(id) !== a) return;
    const had = await idb.get<Blob>('media', 'mini:' + id).catch(() => undefined);
    let b = had ?? null;
    if (!b) {
      const s = Math.min(1, 900 / Math.max(a.width, a.height)), bmp = await createImageBitmap(blob, { resizeWidth: Math.max(1, Math.round(a.width * s)), resizeHeight: Math.max(1, Math.round(a.height * s)), resizeQuality: 'high' });
      const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
      b = await c.convertToBlob({ type: 'image/webp', quality: 0.85 }); await idb.put('media', 'mini:' + id, b).catch(() => {});
    }
    a.thumb = URL.createObjectURL(b); emit();
  }).catch(() => {});
}
/** a page opened when enough are decoded already: only its size is read, its soft copy is made if someone asks for it */
async function openAsleep(id: string, blob: Blob): Promise<ImageAsset> {
  const url = URL.createObjectURL(blob), img = await element(url), width = img.naturalWidth, height = img.naturalHeight;
  let soft: HTMLCanvasElement | null = null;
  const a: ImageAsset = { img, width, height, url, used: 0, asleep: true, get blur() { return (soft ??= makeBlur(this.img, width, height)); } };
  images.set(id, a); emit(); thumbLater(id, a, blob);
  return a;
}

async function decodeImage(id: string, blob: Blob): Promise<ImageAsset> {
  if (full()) return openAsleep(id, blob);
  const url = URL.createObjectURL(blob);
  let img: ImageBitmap | HTMLImageElement;
  decoding++;
  try {
    img = await createImageBitmap(blob);
  } catch {
    img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
  } finally { decoding--; }
  const width = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const height = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const a: ImageAsset = { img, width, height, blur: makeBlur(img, width, height), url, used: ++looks };
  images.set(id, a);
  emit();
  makeThumb(a);
  // many pages opened at the same time can all have found room
  void sleepSome(new Set([id]));
  return a;
}

async function decodeAudio(id: string, blob: Blob): Promise<AudioBuffer> {
  const buf = await audioCtx().decodeAudioData(await blob.arrayBuffer());
  audios.set(id, buf);
  emit();
  return buf;
}

/* ------------------------------------------------------------ media store
 * Small media (comic pages) are kept in IndexedDB, a fast cache for decoding.
 * Large media (rushes, long audio) are written once, into the project
 * workspace (the user's folder, or the browser's file system when no folder
 * was chosen) and read from there: no second copy of a big rush on the disk.
 * Media of older projects already in IndexedDB keep working (read first).
 */
const LARGE_MEDIA = 8 * 1024 * 1024;
type Sink = { put(id: string, b: Blob): Promise<void>; get(id: string): Promise<Blob | null> };
let sink: Sink | null = null;
/** the studio plugs the workspace in here */
export const setMediaSink = (s: Sink | null) => { sink = s; };
async function storeBlob(id: string, b: Blob) {
  if (b.size >= LARGE_MEDIA && sink) { try { await sink.put(id, b); return; } catch { /* fall back to the cache */ } }
  await idb.put('media', id, b);
}
async function readBlob(id: string): Promise<Blob | undefined> {
  const b = await idb.get<Blob>('media', id).catch(() => undefined);
  if (b) return b;
  return (await sink?.get(id).catch(() => null)) ?? undefined;
}

export async function importImage(file: Blob) {
  const id = uid('m_');
  await storeBlob(id, file);
  const a = await decodeImage(id, file);
  return { id, asset: a };
}

/** `shared`: used by several projects (music library), so kept out of the open project's own storage whatever its size */
export async function importAudio(file: Blob, shared = false) {
  const id = uid('m_');
  if (shared) await putShared(id, file); else await storeBlob(id, file);
  const b = await decodeAudio(id, file);
  return { id, buffer: b };
}

/** Make sure a media id is decoded (after reload). */
export function ensureMedia(id: string, kind: 'image' | 'audio'): Promise<unknown> {
  if (kind === 'image' && images.has(id)) return Promise.resolve(images.get(id));
  if (kind === 'audio' && audios.has(id)) return Promise.resolve(audios.get(id));
  if (pending.has(id)) return pending.get(id)!;
  const p: Promise<unknown> = readBlob(id).then((blob): Promise<unknown> => {
    if (!blob) throw new Error('Média introuvable : ' + id);
    return kind === 'image' ? decodeImage(id, blob) : decodeAudio(id, blob);
  });
  pending.set(id, p);
  p.catch(() => {}).finally(() => pending.delete(id));
  return p;
}

export async function mediaBlob(id: string) {
  return readBlob(id);
}

export const putShared = (id: string, blob: Blob) => idb.put('media', id, blob);
const isShared = async (id: string) => (await import('./library')).listTracks().then((a) => a.some((t) => t.mediaId === id), () => true);

export async function putMediaBlob(id: string, blob: Blob) {
  await storeBlob(id, blob);
}
/** the cache copy of a large media can go once the workspace holds it (frees the duplicate) */
export async function evictCached(id: string): Promise<number> {
  const b = await idb.get<Blob>('media', id).catch(() => undefined);
  if (!b || b.size < LARGE_MEDIA || !sink || !(await sink.get(id).catch(() => null))) return 0;
  if (await isShared(id)) return 0;
  await idb.del('media', id);
  return b.size;
}

/** size of the browser cache of media (IndexedDB) */
export async function cacheUsage(): Promise<{ count: number; bytes: number }> {
  let count = 0, bytes = 0;
  for (const k of await idb.keys('media').catch(() => [] as string[])) { const b = await idb.get<Blob>('media', k).catch(() => undefined); if (b) { count++; bytes += b.size; } }
  return { count, bytes };
}
/**
 * free the browser cache copies that are only duplicates: a copy goes only when
 * the workspace holds the same media AND the open project does not need it now.
 * Nothing is lost: the media is read back from the workspace when needed.
 */
export async function freeCacheCopies(keep: Set<string>): Promise<{ freed: number; bytes: number }> {
  if (!sink) return { freed: 0, bytes: 0 };
  let freed = 0, bytes = 0;
  for (const k of await idb.keys('media').catch(() => [] as string[])) {
    if (keep.has(k)) continue;
    // the small copy of a page that is not open: made again when it is needed
    if (k.startsWith('mini:')) { if (!keep.has(k.slice(5))) await idb.del('media', k); continue; }
    // the finished voice of a long take of another project: made again too
    const take = voiceOfKey(k); if (take) { if (!keep.has(take)) await idb.del('media', k); continue; }
    const b = await idb.get<Blob>('media', k).catch(() => undefined);
    if (!b || !(await sink.get(k).catch(() => null)) || (await isShared(k))) continue;
    await idb.del('media', k);
    freed++; bytes += b.size;
  }
  return { freed, bytes };
}

/* ------------------------------------------------------------ video */

interface VideoAsset { url: string; width: number; height: number; duration: number }
const videos = new Map<string, VideoAsset>();
export const getVideo = (id: string) => videos.get(id);

/* ------------------------------------------------------------ proxies (preview only) */
const proxies = new Map<string, string>();
let proxyStore: { put: (id: string, b: Blob) => Promise<void>; get: (id: string) => Promise<Blob | null> } | null = null;
/** the studio plugs the workspace's proxies/ folder in here */
export const setProxyStore = (s: typeof proxyStore) => { proxyStore = s; };
/** what the preview plays: the light copy when there is one, else the original. The export never uses this. */
export const previewUrl = (id: string) => proxies.get(id) ?? videos.get(id)?.url;
export const hasProxy = (id: string) => proxies.has(id);
export async function setProxy(id: string, b: Blob, keep = true) {
  const old = proxies.get(id);
  proxies.set(id, URL.createObjectURL(b));
  if (old) URL.revokeObjectURL(old);
  if (keep && proxyStore) await proxyStore.put(id, b).catch(() => {});
  emit();
}
/** a proxy made in an earlier session */
export async function loadProxy(id: string): Promise<boolean> {
  if (proxies.has(id)) return true;
  const b = await proxyStore?.get(id).catch(() => null);
  if (!b) return false;
  await setProxy(id, b, false);
  return true;
}
/** forget the light copies in memory (they were removed from the disk): the preview goes back to the originals */
export function dropProxies() { for (const u of proxies.values()) URL.revokeObjectURL(u); proxies.clear(); emit(); }

function probeVideo(url: string): Promise<{ width: number; height: number; duration: number }> {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) { res({ width: v.videoWidth, height: v.videoHeight, duration: v.duration }); return; }
      // browser recordings (MediaRecorder WebM) carry no duration: seeking past the end makes the browser measure it
      v.ondurationchange = () => { if (Number.isFinite(v.duration)) { v.ondurationchange = null; v.currentTime = 0; res({ width: v.videoWidth, height: v.videoHeight, duration: v.duration }); } };
      v.currentTime = 1e7;
    };
    v.onerror = () => rej(new Error('Vidéo illisible par le navigateur (essaie un MP4 H.264).'));
    v.src = url;
  });
}

async function decodeVideo(id: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const meta = await probeVideo(url);
  const asset = { url, ...meta };
  videos.set(id, asset);
  try {
    const buf = await audioCtx().decodeAudioData(await blob.arrayBuffer());
    audios.set(id, buf);
  } catch {
    /* video without a readable audio track */
  }
  emit();
  return asset;
}

export async function importVideo(file: Blob) {
  const id = uid('m_');
  await storeBlob(id, file);
  const asset = await decodeVideo(id, file);
  return { id, asset };
}

export function ensureVideo(id: string): Promise<unknown> {
  if (videos.has(id)) return Promise.resolve(videos.get(id));
  if (pending.has(id)) return pending.get(id)!;
  const p: Promise<unknown> = readBlob(id).then((blob): Promise<unknown> => {
    if (!blob) throw new Error('Rush introuvable : ' + id);
    void loadProxy(id);
    return decodeVideo(id, blob);
  });
  pending.set(id, p);
  p.catch(() => {}).finally(() => pending.delete(id));
  return p;
}

export const notifyMedia = () => emit();

/** decode an image into the cache only, never saved (benchmark, previews) */
export const registerTempImage = (id: string, blob: Blob) => decodeImage(id, blob);

/* ----------------------------------------------- cleaned voice (denoise) */

import type { DenoiseMode, NoiseReport } from './denoise';
import type { MicKind, VoicePreset, VoiceReport } from './voicepro';
import { heavy } from './jobs';
export interface VoiceProcessing { denoise: DenoiseMode; preset: VoicePreset; mic?: MicKind; eq?: { f: number; g: number }[]; /** the radio voice taken further (engine/radio) */ rich?: boolean; /** another voice, to stay anonymous (engine/disguise) */ disguise?: Disguise }
const vkey = (id: string, v: VoiceProcessing) => `${id}:${v.denoise}:${v.preset}:${v.mic ?? 'studio'}:${(v.eq ?? []).map((b) => `${b.f}${b.g}`).join(',')}${v.rich ? ':rich' : ''}${v.disguise ? `:${v.disguise}` : ''}`;
const untouched = (v: VoiceProcessing) => v.denoise === 'off' && v.preset !== 'radio' && !v.disguise;
/** level of the processed voice alone (the mix then lands on the project target, −14 by default) */
const VOICE_LUFS = -16;
const cleaned = new Map<string, { buf: AudioBuffer; report: NoiseReport | null; voice: VoiceReport | null }>();
const cleaning = new Map<string, Promise<NoiseReport | null>>();

/** the voice as it will be heard: processed when ready, else the original */
export function voiceBuffer(id: string, v: VoiceProcessing): AudioBuffer | undefined {
  if (!untouched(v)) { const c = cleaned.get(vkey(id, v)); if (c) return c.buf; }
  return audios.get(id);
}
/** true once the processed voice is ready (the preview then sounds like the export) */
export const voiceReady = (id: string, v: VoiceProcessing) => untouched(v) || cleaned.has(vkey(id, v));
export const noiseReport = (id: string, v: VoiceProcessing) => cleaned.get(vkey(id, v))?.report ?? null;
export const voiceReport = (id: string, v: VoiceProcessing) => cleaned.get(vkey(id, v))?.voice ?? null;

/** how far a long take is (0..1), while it is being worked on */
export const voiceWork = new Map<string, number>();
/** clean (denoise) then polish (broadcast chain) a take, once per take and settings (cached) */
export function ensureClean(id: string, v: VoiceProcessing): Promise<NoiseReport | null> {
  if (untouched(v)) return Promise.resolve(null);
  const key = vkey(id, v);
  if (cleaned.has(key)) return Promise.resolve(cleaned.get(key)!.report);
  if (cleaning.has(key)) return cleaning.get(key)!;
  const job = heavy('audio', async () => {
    const src = audios.get(id) ?? (await ensureMedia(id, 'audio').catch(() => null), audios.get(id));
    if (!src) return null;
    await rest();
    const sr = src.sampleRate, chain = async (take: Float32Array[]) => {
      let ch = take;
      const { polishVoice } = await import('./voicepro');
      const { removeHum, expandPauses } = await import('./voicepro');
      // mains hum first (a steady tone would fool the noise estimate), then noise, then the radio polish
      if (v.denoise !== 'off') ch = ch.map((c) => removeHum(c, sr).x);
      if (v.denoise !== 'off') { const { cleanTake } = await import('./deepfilter'); const r = await cleanTake(ch, sr, v.denoise); ch = r.channels; report ??= r.report; await rest(); }
      // cleaned first (a noise would be shifted with the voice), then disguised, with a finish of its own
      if (v.disguise) {
        const D = await import('./disguise');
        ch = D.disguise(ch, sr, v.disguise); await rest();
        if (v.rich) ch = (await import('./radio')).closeGaps(ch, sr).channels;
        // its own finish: the radio chain would bring this voice back to an average one
        ch = D.finish(ch, sr, v.disguise);
      } else if (v.preset === 'radio') {
        const R = v.rich ? await import('./radio') : null;
        // clicks and breaths out before anything is made louder
        if (R) ch = R.closeGaps(ch, sr).channels;
        // one tone for the whole take, however many pieces it is worked on in
        if (tone === undefined) tone = (v.eq?.length ? v.eq : R?.tuneTone(ch[0], sr, v.mic ?? 'studio')?.eq) ?? null;
        const eq = tone;
        const own = eq?.length ? (await import('./voiceMatch')).voiceEqFilters(eq, sr) : undefined;
        const r = polishVoice(ch, sr, 'radio', v.mic ?? 'studio', own); ch = r.channels; voice = r.report;
        if (R) { ch = R.enrich(ch, sr); const { speechSpread } = await import('./voicepro'); voice = { ...voice, levelSpreadAfter: speechSpread(ch[0], sr) }; }
      }
      // the compression raised the room between words: brought back down, gently
      if (v.preset === 'radio' && v.denoise !== 'off') { const { analyseNoise } = await import('./denoise'); const n = analyseNoise(ch[0], sr); ch = ch.map((c) => expandPauses(c, sr, n.noiseDb)); }
      return ch;
    };
    let report: NoiseReport | null = null, voice: VoiceReport | null = null, tone: { f: number; g: number }[] | null | undefined;
    let ch: Float32Array[] = Array.from({ length: src.numberOfChannels }, (_, i) => src.getChannelData(i) as Float32Array);
    // a take of an hour: a few minutes at a time (engine/longTake), and once only when both sides say the same
    const long = src.duration > LONG_TAKE, had = long ? await keptVoice<{ report: NoiseReport | null; voice: VoiceReport | null }>(id, key) : null;
    if (had && had.sr === sr && had.ch[0].length === src.length) {
      const buf = new AudioBuffer({ length: src.length, numberOfChannels: had.ch.length, sampleRate: sr });
      had.ch.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
      cleaned.set(key, { buf, ...had.about }); emit();
      return had.about.report;
    }
    if (long && ch.length === 2 && ch[0].every((x, i) => x === ch[1][i])) ch = [ch[0]];
    ch = long ? await inPieces(ch, sr, chain, rest, undefined, (k) => voiceWork.set(id, k)) : await chain(ch);
    // the finished voice at its broadcast level (−16 LUFS: −14 once mixed with music), so the preview is as
    // loud and clear as the export; peaks held under −1.5 dBFS
    if (v.preset === 'radio') { if (long) await levelTake(ch, sr, VOICE_LUFS, -1.5, rest); else { const { normalize } = await import('./loudness'); ch = normalize(ch, sr, VOICE_LUFS, -1.5).channels; } }
    const buf = new AudioBuffer({ length: src.length, numberOfChannels: ch.length, sampleRate: sr });
    ch.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    cleaned.set(key, { buf, report, voice });
    if (long) void keepVoice(id, key, { ch, sr, about: { report, voice } });
    emit();
    return report;
  });
  cleaning.set(key, job);
  return job.finally(() => { cleaning.delete(key); voiceWork.delete(id); });
}

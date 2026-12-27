/**
 * Local AI models available offline.
 *
 * `public/sw-models.js` keeps every model and library file it serves (CDN
 * libraries, MediaPipe models, Forge's own models in /models and sounds in
 * /sfx) in the browser cache. Here: register it, run each engine once on a
 * tiny blank picture (tests/e2e/tools: with the network cut, what lib/autoInstall
 * downloaded must be enough) and report what is stored. transformers.js models (Whisper, text similarity) keep themselves
 * in their own cache ('transformers-cache').
 */
const CACHE = 'forge-models-v1';
const HF_CACHE = 'transformers-cache';

const baseUrl = () => (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

/** register the model cache worker (no effect where service workers are unavailable) */
export function registerModelCache(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !/^(https?|app):/.test(location.protocol)) return Promise.resolve(null);
  // a page opened while the worker was starting can miss its first claim, and would use nothing of what is stored
  void navigator.serviceWorker.ready.then((r) => { if (!navigator.serviceWorker.controller) r.active?.postMessage('claim'); });
  return navigator.serviceWorker.register(baseUrl() + 'sw-models.js', { scope: baseUrl() }).catch(() => null);
}

const blank = () => { const c = document.createElement('canvas'); c.width = 96; c.height = 96; const x = c.getContext('2d'); if (x) { x.fillStyle = '#fff'; x.fillRect(0, 0, 96, 96); } return c; };


/** each local model run once, smallest work possible; fails when something it needs is missing */
export const TOOL_CHECKS: { id: string; warm: () => Promise<unknown> }[] = [
  { id: 'panels',
    warm: async () => (await import('../engine/panelAI')).detectWithAI('__warm', blank(), 96, 96) },
  { id: 'vad',
    warm: async () => { if (!(await (await import('../engine/vad')).speechProbs(new Float32Array(16000)))) throw new Error('modèle indisponible'); } },
  { id: 'ocr',
    warm: async () => (await import('../engine/paddleOcr')).readLines('__warm', blank(), 96, 96) },
  { id: 'tesseract',
    warm: async () => (await import('../engine/understand')).pageText(blank(), 96, 96) },
  { id: 'faces',
    warm: async () => { await (await import('../engine/faces')).faceDetector(); await (await import('../engine/drawnFaces')).drawnFaces(blank(), 96, 96); } },
  { id: 'bodies',
    warm: async () => (await import('../engine/bodies')).pageBodies(blank(), 96, 96) },
  { id: 'gaze',
    warm: async () => (await import('../engine/gaze')).gazeWorks(blank(), 96, 96) },
  { id: 'unwarp',
    warm: async () => (await import('../engine/unwarp')).unwarp(blank(), 96, 96) },
  { id: 'lama',
    warm: async () => { const c = blank(); const ok = await (await import('../engine/lama')).fillHole(c, { x: 0, y: 0, w: 96, h: 96 }, 1, c, { x: 0, y: 0, w: 96, h: 96 }); if (!ok) throw new Error('modèle indisponible'); } },
  { id: 'enlarge',
    warm: async () => (await import('../engine/upscale')).enlarge(blank(), 96, 96) },
  { id: 'denoise',
    warm: async () => { const x = new Float32Array(48000); for (let i = 0; i < x.length; i++) x[i] = Math.sin(i * 0.05) * 0.1; if (!(await (await import('../engine/deepfilter')).filterVoice([x], 48000, 12))) throw new Error('modèle indisponible'); } },
  { id: 'cutout',
    warm: async () => (await import('../engine/segment')).loadSegmenter() },
  { id: 'sam',
    warm: async () => (await import('../engine/samCut')).samReady('__warm', blank()) },
  { id: 'align',
    warm: async () => { const t = 16000, x = new Float32Array(t); for (let i = 0; i < t; i++) x[i] = Math.sin(i * 0.05) * 0.1; if (!(await (await import('../engine/wordAlign')).alignWords(x, [{ w: 'essai', s: 0.2, e: 0.8 }], 'fr'))) throw new Error('modèle indisponible'); } },
  { id: 'media',
    warm: async () => {
      const M = await import('../engine/mediaAI'), b = new AudioBuffer({ length: 22050 * 2, sampleRate: 22050, numberOfChannels: 1 });
      await M.shotChances(new Uint8Array(48 * 27 * 3)); await M.musicBeats(b, 0, 2); await M.musicMood(b);
    } },
  { id: 'sfx',
    warm: async () => Promise.all((await import('../engine/sfxPack')).SFX_FILES.map((n) => fetch(baseUrl() + `sfx/${n}.mp3`).then((r) => r.arrayBuffer()))) },
  { id: 'meaning',
    warm: async () => {
      const { embed, meaningFor } = await import('../engine/embed'), { embedImages, embedTexts } = await import('../engine/clip');
      await embed(['essai'], meaningFor((navigator as Navigator & { deviceMemory?: number }).deviceMemory));
      await embed(['essai'], 'picture');
      const b = await new Promise<Blob | null>((ok) => blank().toBlob(ok, 'image/jpeg'));
      if (b) await embedImages([b]);
      await embedTexts(['test']);
    } },
  { id: 'depth',
    warm: async () => (await import('../engine/vision')).depthOf(blank(), { x: 0, y: 0, w: 96, h: 96 }) },
  { id: 'whisper',
    warm: async () => (await import('../engine/whisper')).whisperTranscribe(new Float32Array(16000), await (await import('../engine/hardware')).bestWhisper(), 'en', () => {}) },
];

async function cacheSize(name: string): Promise<{ files: number; bytes: number }> {
  if (typeof caches === 'undefined' || !(await caches.has(name))) return { files: 0, bytes: 0 };
  const c = await caches.open(name);
  const keys = await c.keys();
  let bytes = 0;
  for (const k of keys) {
    const r = await c.match(k);
    const len = Number(r?.headers.get('content-length'));
    bytes += len > 0 ? len : (await r?.blob())?.size ?? 0;
  }
  return { files: keys.length, bytes };
}

/** what is kept on this computer: files and size of each cache, and whether the browser keeps it for good */
export async function offlineStatus() {
  const [models, hf] = await Promise.all([cacheSize(CACHE), cacheSize(HF_CACHE)]);
  let persisted = false;
  try { persisted = !!(await navigator.storage?.persisted?.()); } catch { /* unknown */ }
  return { models, hf, persisted, active: !!navigator.serviceWorker?.controller };
}

/** forget every downloaded model (they come back on next use) */
export async function clearModelCache() {
  if (typeof caches === 'undefined') return;
  await caches.delete(CACHE);
  await caches.delete(HF_CACHE);
  await (await import('./pcApp')).pcBrain('remove');
}

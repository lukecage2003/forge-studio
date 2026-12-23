/**
 * Local AI models available offline.
 *
 * `public/sw-models.js` keeps every model and library file it serves (CDN
 * libraries, MediaPipe models, Forge's own models in /models and sounds in
 * /sfx) in the browser cache. Here: register it, download every pack ahead of
 * time by running each engine once on a tiny blank picture (so exactly the
 * files it needs are fetched), report what is stored, and ask the browser to
 * keep it. transformers.js models (Whisper, text similarity) keep themselves
 * in their own cache ('transformers-cache').
 */
const CACHE = 'forge-models-v1';
const HF_CACHE = 'transformers-cache';

const baseUrl = () => (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

/** register the model cache worker (no effect where service workers are unavailable) */
export function registerModelCache(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !/^(https?|app):/.test(location.protocol)) return Promise.resolve(null);
  return navigator.serviceWorker.register(baseUrl() + 'sw-models.js', { scope: baseUrl() }).catch(() => null);
}

/** the page is served through the model cache (needed for a download to be kept) */
async function controlled(timeoutMs = 8000): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  if (navigator.serviceWorker.controller) return true;
  await registerModelCache();
  return new Promise((res) => {
    const t = setTimeout(() => res(!!navigator.serviceWorker.controller), timeoutMs);
    navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(t); res(true); }, { once: true });
  });
}

const blank = () => { const c = document.createElement('canvas'); c.width = 96; c.height = 96; const x = c.getContext('2d'); if (x) { x.fillStyle = '#fff'; x.fillRect(0, 0, 96, 96); } return c; };

export interface ModelPack { id: string; label: string; what: string; mb: number; warm: () => Promise<unknown> }

export const MODEL_PACKS: ModelPack[] = [
  { id: 'panels', label: 'Cases et bulles', what: 'découpage des planches, bulles et récitatifs', mb: 33,
    warm: async () => (await import('../engine/panelAI')).detectWithAI('__warm', blank(), 96, 96) },
  { id: 'vad', label: 'Détection de ta voix', what: 'blancs, souffles et bruits à couper (Silero)', mb: 14,
    warm: async () => { if (!(await (await import('../engine/vad')).speechProbs(new Float32Array(16000)))) throw new Error('modèle indisponible'); } },
  { id: 'ocr', label: 'Lecture du texte', what: 'lignes des bulles (PaddleOCR)', mb: 24,
    warm: async () => (await import('../engine/paddleOcr')).readLines('__warm', blank(), 96, 96) },
  { id: 'tesseract', label: 'Lecture de secours', what: 'texte des pages (Tesseract)', mb: 15,
    warm: async () => (await import('../engine/understand')).pageText(blank(), 96, 96) },
  { id: 'faces', label: 'Visages dessinés', what: 'où la caméra vise, qui est qui (imgutils, secours MediaPipe)', mb: 22,
    warm: async () => { await (await import('../engine/faces')).faceDetector(); await (await import('../engine/drawnFaces')).drawnFaces(blank(), 96, 96); } },
  { id: 'lama', label: 'Décor derrière les personnages', what: 'relief 2.5D (LaMa), utile avec une carte graphique', mb: 52,
    warm: async () => { const c = blank(); const ok = await (await import('../engine/lama')).fillHole(c, { x: 0, y: 0, w: 96, h: 96 }, 1, c, { x: 0, y: 0, w: 96, h: 96 }); if (!ok) throw new Error('modèle indisponible'); } },
  { id: 'enlarge', label: 'Petites pages agrandies', what: 'scans trop petits, traits nets (waifu2x)', mb: 5,
    warm: async () => (await import('../engine/upscale')).enlarge(blank(), 96, 96) },
  { id: 'denoise', label: 'Bruit autour de la voix', what: 'ventilateur, rue, clavier (DeepFilterNet)', mb: 9,
    warm: async () => { const x = new Float32Array(48000); for (let i = 0; i < x.length; i++) x[i] = Math.sin(i * 0.05) * 0.1; if (!(await (await import('../engine/deepfilter')).filterVoice([x], 48000, 12))) throw new Error('modèle indisponible'); } },
  { id: 'cutout', label: 'Détourage', what: 'personne devant les effets (MediaPipe)', mb: 10,
    warm: async () => (await import('../engine/segment')).loadSegmenter() },
  { id: 'sam', label: 'Détourage à la main', what: 'encadrer un personnage pour la miniature (SAM 2)', mb: 62,
    warm: async () => (await import('../engine/samCut')).samReady('__warm', blank()) },
  { id: 'align', label: 'Calage des mots', what: 'chaque mot sur l’instant où tu le dis (wav2vec 2.0, français)', mb: 355,
    warm: async () => { const t = 16000, x = new Float32Array(t); for (let i = 0; i < t; i++) x[i] = Math.sin(i * 0.05) * 0.1; if (!(await (await import('../engine/wordAlign')).alignWords(x, [{ w: 'essai', s: 0.2, e: 0.8 }], 'fr'))) throw new Error('modèle indisponible'); } },
  { id: 'media', label: 'Analyse de vidéos et de musiques', what: 'coupes (TransNetV2), temps (Beat This!), ambiance (CLAP)', mb: 81,
    warm: async () => {
      const M = await import('../engine/mediaAI'), b = new AudioBuffer({ length: 22050 * 2, sampleRate: 22050, numberOfChannels: 1 });
      await M.shotChances(new Uint8Array(48 * 27 * 3)); await M.musicBeats(b, 0, 2); await M.musicMood(b);
    } },
  { id: 'sfx', label: 'Bruitages', what: 'sons enregistrés du montage', mb: 1,
    warm: () => Promise.all(['impact', 'punch', 'whoosh', 'boom', 'swish'].map((n) => fetch(baseUrl() + `sfx/${n}.mp3`).then((r) => r.arrayBuffer()))) },
  { id: 'meaning', label: 'La bonne image pour chaque phrase', what: 'ce que disent les bulles et ce que montrent les dessins, à la taille de cette machine', mb: 800,
    warm: async () => {
      const { embed, meaningFor } = await import('../engine/embed'), { embedImages } = await import('../engine/clip');
      await embed(['essai'], meaningFor((navigator as Navigator & { deviceMemory?: number }).deviceMemory));
      await embed(['essai'], 'picture');
      const b = await new Promise<Blob | null>((ok) => blank().toBlob(ok, 'image/jpeg'));
      if (b) await embedImages([b]);
    } },
  { id: 'whisper', label: 'Transcription de ta voix', what: 'Whisper, en local, à la taille de cette machine', mb: 250,
    warm: async () => (await import('../engine/whisper')).whisperTranscribe(new Float32Array(16000), await (await import('../engine/hardware')).bestWhisper(), 'en', () => {}) },
];

/** download the packs one by one; a pack that fails is reported, the others go on */
export async function prefetchModels(ids: string[], onStep: (label: string, done: number, total: number) => void): Promise<{ ok: string[]; failed: string[]; cached: boolean }> {
  const cached = await controlled();
  const packs = MODEL_PACKS.filter((p) => ids.includes(p.id));
  const ok: string[] = [], failed: string[] = [];
  for (let i = 0; i < packs.length; i++) {
    onStep(packs[i].label, i, packs.length);
    try { await packs[i].warm(); ok.push(packs[i].id); } catch { failed.push(packs[i].id); }
  }
  onStep('', packs.length, packs.length);
  // ask the browser not to clear the cache when space runs low
  try { await navigator.storage?.persist?.(); } catch { /* not offered */ }
  return { ok, failed, cached };
}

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
}

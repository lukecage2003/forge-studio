/**
 * Offline use. A service worker (public/sw.js) keeps the files of this version and
 * the libraries Forge loads from CDNs; « Préparer le hors-ligne » downloads every
 * local model once by running each engine on a blank picture, so editing works
 * without a connection afterwards. Built pages only: the dev server is never cached.
 */
export interface OfflineState { supported: boolean; active: boolean; persisted: boolean; usedMb: number | null; quotaMb: number | null; prepared: string | null }

const KEY = 'forge.offlinePrepared';
const mb = (b?: number) => (b == null ? null : Math.round(b / 1048576));

export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // after the page is up: never competes with the first paint
  addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js').catch(() => { /* private mode, file:// … */ }); });
}

export async function offlineState(): Promise<OfflineState> {
  const supported = 'serviceWorker' in navigator && 'caches' in globalThis;
  const reg = supported ? await navigator.serviceWorker.getRegistration().catch(() => undefined) : undefined;
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
  let prepared: string | null = null;
  try { prepared = localStorage.getItem(KEY); } catch { /* storage off */ }
  return { supported, active: !!reg?.active, persisted, usedMb: mb(est?.usage), quotaMb: mb(est?.quota), prepared };
}

/** every file of this build, from the build manifest: windows opened later work offline too */
async function precacheBuild(): Promise<{ done: number; failed: number } | null> {
  const reg = await navigator.serviceWorker?.ready;
  if (!reg?.active) return null;
  const man = await fetch('./.vite/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Record<string, { file: string; css?: string[]; assets?: string[] }> | null;
  if (!man) return null;
  const files = new Set<string>(['./']);
  for (const e of Object.values(man)) { files.add(`./${e.file}`); e.css?.forEach((f) => files.add(`./${f}`)); e.assets?.forEach((f) => files.add(`./${f}`)); }
  const urls = [...files].map((f) => new URL(f, document.baseURI).href);
  return new Promise((done) => {
    const on = (ev: MessageEvent) => { if (ev.data?.type === 'precached') { navigator.serviceWorker.removeEventListener('message', on); done(ev.data); } };
    navigator.serviceWorker.addEventListener('message', on);
    reg.active!.postMessage({ type: 'precache', urls });
  });
}

const blank = (w = 96, h = 96) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return c; };
const blob = (c: HTMLCanvasElement) => new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'));

export interface PrepStep { id: string; label: string; run: () => Promise<unknown> }

/** what « Préparer le hors-ligne » downloads, in order (the local AI chat models stay on demand: several GB) */
export function prepSteps(whisper: 'tiny' | 'base' | 'small'): PrepStep[] {
  const c = blank();
  return [
    { id: 'app', label: 'Fichiers de Forge', run: async () => { await navigator.storage?.persist?.().catch(() => false); return precacheBuild(); } },
    { id: 'panels', label: 'Détecteur de cases et de bulles', run: async () => (await import('../engine/panelAI')).detectWithAI('offline-warmup', c, c.width, c.height) },
    { id: 'paddle', label: 'Lecture des bulles (PaddleOCR)', run: async () => (await import('../engine/paddleOcr')).readLines('offline-warmup', c, c.width, c.height) },
    { id: 'ocr', label: 'Lecture de secours (Tesseract)', run: async () => (await import('../engine/understand')).warmOcr() },
    { id: 'faces', label: 'Détection du visage', run: async () => (await import('../engine/faces')).warmFaces() },
    { id: 'segment', label: 'Détourage de la personne', run: async () => (await import('../engine/segment')).loadSegmenter() },
    { id: 'whisper', label: `Transcription (Whisper ${whisper})`, run: async () => (await import('../engine/whisper')).whisperTranscribe(new Float32Array(16000), whisper, 'fr', () => {}) },
    { id: 'embed', label: 'Compréhension du texte (MiniLM)', run: async () => (await import('../engine/embed')).embed(['planche']) },
    { id: 'clip', label: 'Recherche visuelle (CLIP)', run: async () => { const C = await import('../engine/clip'); await C.embedTexts(['comic']); return C.embedImages([await blob(c)]); } },
    { id: 'depth', label: 'Relief 2.5D (profondeur)', run: async () => (await import('../engine/vision')).depthOf(c, { x: 0, y: 0, w: c.width, h: c.height }) },
    { id: 'cutout', label: 'Détourage des personnages', run: async () => (await import('../engine/vision')).cutoutOf(c, { x: 0, y: 0, w: c.width, h: c.height }) },
  ];
}

export function markPrepared(failed: string[]) {
  try { localStorage.setItem(KEY, `${new Date().toLocaleDateString('fr-FR')}${failed.length ? ` (sauf : ${failed.join(', ')})` : ''}`); } catch { /* storage off */ }
}

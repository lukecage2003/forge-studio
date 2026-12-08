/**
 * Page analyses kept by picture, not by project: the same page imported again (another
 * project, the next episode of a series, a re-import) gets its panels, text and faces back
 * at once instead of running the models again. The key is a signature of the pixels.
 */
import { idb } from './db';

/** bump when an engine changes its output: older analyses are then computed again */
export const ANALYSIS_VERSION: Record<string, number> = { detect: 1, text: 1, faces: 1 };

/** 32×32 colour thumbnail + size, hashed (FNV-1a): the same file gives the same signature */
export function pageSignature(img: CanvasImageSource, width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, 32, 32);
  return `${width}x${height}:${fnv(x.getImageData(0, 0, 32, 32).data)}`;
}
export function fnv(d: ArrayLike<number>): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < d.length; i++) { h1 = Math.imul(h1 ^ d[i], 16777619); h2 = Math.imul(h2 ^ d[(i * 7) % d.length], 2246822519); }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

const key = (kind: string, sig: string, extra = '') => `ana:${kind}:v${ANALYSIS_VERSION[kind] ?? 1}:${sig}${extra ? ':' + extra : ''}`;
export async function cachedAnalysis<T>(kind: string, sig: string, extra: string, compute: () => Promise<T>): Promise<T> {
  // stored as a small JSON blob, like every entry of the media cache (its size is counted with the rest)
  try { const hit = await idb.get<Blob>('media', key(kind, sig, extra)); if (hit) return JSON.parse(await hit.text()) as T; } catch { /* no cache: compute */ }
  const r = await compute();
  try { if (r != null) await idb.put('media', key(kind, sig, extra), new Blob([JSON.stringify(r)], { type: 'application/json' })); } catch { /* storage full: computed again next time */ }
  return r;
}

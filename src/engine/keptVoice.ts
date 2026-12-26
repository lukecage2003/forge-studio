/**
 * THE FINISHED VOICE OF A LONG TAKE stays on the disk: cleaning an hour takes minutes, the project opens again with it
 * ready. Sixteen bits are plenty for a voice already at its level. One finished version per take: the last one asked for.
 */
import { idb } from '../lib/db';

/** to be raised when the voice chain changes: the kept voices are then made again */
const VERSION = 1;
const name = (id: string, key: string) => `voix:${id}|${VERSION}|${key}`;
/** the take a kept voice belongs to, or null when this is something else */
export const voiceOfKey = (k: string): string | null => (k.startsWith('voix:') ? k.slice(5).split('|')[0] : null);

export interface KeptVoice<T> { ch: Float32Array[]; sr: number; about: T }
const BLOCK = 1 << 20;

export function packVoice<T>(v: KeptVoice<T>): Blob {
  const head = new TextEncoder().encode(JSON.stringify({ sr: v.sr, n: v.ch[0]?.length ?? 0, about: v.about })), parts: BlobPart[] = [new Uint32Array([v.ch.length, head.length]), head];
  for (const c of v.ch) for (let a = 0; a < c.length; a += BLOCK) { const p = c.subarray(a, a + BLOCK), o = new Int16Array(p.length); for (let i = 0; i < p.length; i++) o[i] = Math.round(Math.max(-1, Math.min(1, p[i])) * 32767); parts.push(o); }
  return new Blob(parts);
}
export async function unpackVoice<T>(b: Blob): Promise<KeptVoice<T> | null> {
  const [count, size] = new Uint32Array(await b.slice(0, 8).arrayBuffer());
  if (!count || count > 2 || !size || size > 1e6) return null;
  const { sr, n, about } = JSON.parse(await b.slice(8, 8 + size).text()) as { sr: number; n: number; about: T };
  if (b.size !== 8 + size + count * n * 2) return null;
  const ch: Float32Array[] = [];
  for (let c = 0; c < count; c++) {
    const o = new Float32Array(n), from = 8 + size + c * n * 2;
    for (let a = 0; a < n; a += BLOCK) { const p = new Int16Array(await b.slice(from + a * 2, from + Math.min(n, a + BLOCK) * 2).arrayBuffer()); for (let i = 0; i < p.length; i++) o[a + i] = p[i] / 32767; }
    ch.push(o);
  }
  return { ch, sr, about };
}

export async function keepVoice<T>(id: string, key: string, v: KeptVoice<T>): Promise<void> {
  try {
    const mine = name(id, key);
    for (const k of await idb.keys('media')) if (voiceOfKey(k) === id && k !== mine) await idb.del('media', k);
    await idb.put('media', mine, packVoice(v));
  } catch { /* no room: it is made again next time */ }
}
export async function keptVoice<T>(id: string, key: string): Promise<KeptVoice<T> | null> {
  try { const b = await idb.get<Blob>('media', name(id, key)); return b ? await unpackVoice<T>(b) : null; } catch { return null; }
}

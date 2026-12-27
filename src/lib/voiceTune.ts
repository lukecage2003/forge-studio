/** the melody of each take, measured once in the background (engine/melody) */
import { getAudio, notifyMedia } from '../engine/media';
import { flatParts, tuneOf, tuneParts, type Flat } from '../engine/melody';
import type { Project } from '../types';

const done = new Map<string, Flat[]>(), going = new Set<string>();
async function measure(id: string, buf: AudioBuffer) {
  const sr = buf.sampleRate, x = buf.getChannelData(0), step = Math.round(15 * sr), f0: number[] = [], db: number[] = [];
  // fifteen seconds at a time, the window answers between two
  for (let i = 0; i < x.length; i += step) { const q = tuneParts(x.slice(i, i + step), sr); f0.push(...q.f0); db.push(...q.db); await new Promise((r) => setTimeout(r, 4)); }
  done.set(id, flatParts(tuneOf(Float32Array.from(f0), Float32Array.from(db)))); notifyMedia();
}
/** the flat passages of a take, or null while they are being measured */
export function flatsOf(id: string): Flat[] | null {
  const had = done.get(id); if (had) return had;
  const buf = getAudio(id); if (buf && !going.has(id)) { going.add(id); void measure(id, buf).catch(() => done.set(id, [])); }
  return null;
}
/** the longest flat passage still in the video, in seconds of the video */
export function flatIn(p: Project): { s: number; e: number; flat: Flat } | null {
  let best: { s: number; e: number; flat: Flat } | null = null;
  for (const id of new Set(p.audio.filter((a) => a.kind === 'voice').map((a) => a.mediaId))) for (const flat of flatsOf(id) ?? []) {
    const l = p.audio.filter((a) => a.kind === 'voice' && a.mediaId === id && a.offset < flat.e && a.offset + a.duration > flat.s).map((a) => ({ s: a.start + Math.max(0, flat.s - a.offset), e: a.start + Math.min(a.duration, flat.e - a.offset) })); if (!l.length) continue;
    const kept = l.reduce((n, q) => n + q.e - q.s, 0), s = Math.min(...l.map((q) => q.s)); if (kept >= 9 && (!best || kept > best.e - best.s)) best = { s, e: s + kept, flat };
  }
  return best;
}

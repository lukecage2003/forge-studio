/**
 * THE SOUND OF A LONG VIDEO. An hour of finished sound weighs 1.4 GB, and bringing it to its level needs several copies:
 * here it is mixed a minute at a time, each minute put on the disk (engine/filmFile), then measured,
 * raised and limited as it passes. Same sound as the short way (engine/audio.masterMix): each minute starts a little
 * earlier than it is kept, so what was already playing goes on across the seam.
 */
import type { Project } from '../types';
import { renderPart, targetOf, type MixInfo } from './audio';
import { soundShelf, type Shelf } from './filmFile';
import { gainTo } from './longTake';
import { Limiter, Meter } from './loudness';

/** from this length on, a video is mixed by the minute */
export const LONG = 600;
const STEP = 60, CEIL = -1.5;
export interface LongMix { info: MixInfo; /** the finished sound, in order, a minute at a time */ play(): AsyncGenerator<AudioBuffer>; /** its files leave the disk (done at the end of `play`) */ drop(): Promise<void> }

export async function longMix(p: Project, duration: number, sampleRate = 48000, tell: (k: number) => void = () => {}, stopped: () => boolean = () => false): Promise<LongMix> {
  const shelf = await soundShelf();
  try { return await mixed(p, duration, sampleRate, tell, stopped, shelf); } catch (e) { await shelf.drop(); throw e; }
}
async function mixed(p: Project, duration: number, sampleRate: number, tell: (k: number) => void, stopped: () => boolean, shelf: Shelf): Promise<LongMix> {
  const kept: Blob[] = [], first = new Meter(sampleRate), n = Math.ceil(duration / STEP), check = () => { if (stopped()) throw new DOMException('Export annulé', 'AbortError'); };
  for (let k = 0; k < n; k++) {
    check();
    const b = await renderPart(p, k * STEP, Math.min(duration, (k + 1) * STEP), duration, sampleRate), ch = [b.getChannelData(0), b.getChannelData(1)];
    first.feed(ch); kept.push(await shelf.keep(ch));
    tell(((k + 1) / n) * 0.6);
  }
  const read = async (b: Blob) => { const a = await b.arrayBuffer(), half = a.byteLength / 2; return [new Float32Array(a, 0, half / 4), new Float32Array(a, half)]; };
  const before = first.result(), target = targetOf(p);
  const buffer = (ch: Float32Array[]) => { const o = new AudioBuffer({ length: ch[0].length, numberOfChannels: 2, sampleRate }); ch.forEach((c, i) => o.copyToChannel(c as Float32Array<ArrayBuffer>, i)); return o; };
  let gain = 0, after = before, plain = true;
  if (target.level != null && Number.isFinite(before.integrated)) {
    plain = false;
    const all = async function* () { for (const b of kept) { check(); yield await read(b); await new Promise((r) => setTimeout(r)); } };
    ({ gain, after } = await gainTo(all, sampleRate, target.level, CEIL, before, (k) => tell(0.6 + 0.4 * k)));
  } else if (target.alone && before.peakDb > CEIL) gain = CEIL - before.peakDb;
  const info: MixInfo = { before: before.integrated, after: after.integrated, peakDb: plain ? before.peakDb + gain : after.peakDb, lra: after.lra, gainDb: plain ? 0 : gain, target: target.level };
  return {
    info, drop: shelf.drop,
    async *play() { try { yield* played(); } finally { await shelf.drop(); } },
  };
  async function* played() {
    if (plain) { const g = Math.pow(10, gain / 20); for (const b of kept) { const ch = await read(b); if (g !== 1) for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= g; yield buffer(ch); } return; }
    const L = new Limiter(sampleRate, gain, CEIL);
    for (const b of kept) yield buffer(L.push(await read(b)));
    const rest = L.end(); if (rest[0]?.length) yield buffer(rest);
  }
}

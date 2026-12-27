/**
 * THE LAST PASS ON THE SOUND, once the music is laid and the voice treated: loops joined where the notes match
 * (engine/tune), hits in the key of the music, and the music lowered under the sentences it covers (engine/mixCheck).
 */
import { musicGainAt, prepareVoices, voiceOf } from '../engine/audio';
import { chroma, bestReturn, keyOf } from '../engine/tune';
import { roomFor, withRoom } from '../engine/voiceRoom';
import { clearVoice, heard, type Heard, type Reader } from '../engine/mixCheck';
import { getAudio, voiceBuffer } from '../engine/media';
import { listTracks } from '../engine/library';
import type { Project } from '../types';

const SR = 16000;
/** the voice and the music of the edit as they will be heard (treated voice, fades, curve, lowering), mono */
export function readerOf(p: Project): Reader {
  const vp = voiceOf(p);
  return (kind, s, e) => {
    const out = new Float32Array(Math.max(1, Math.round((e - s) * SR)));
    for (const c of p.audio) {
      if (c.kind !== kind || c.start >= e || c.start + c.duration <= s) continue;
      const buf = kind === 'voice' ? voiceBuffer(c.mediaId, vp) : getAudio(c.mediaId);
      if (!buf) continue;
      const ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)), k = buf.sampleRate / SR, w = Math.max(1, Math.round(k));
      let g = 0;
      for (let i = 0; i < out.length; i++) {
        const t = s + i / SR;
        if (t < c.start || t >= c.start + c.duration) continue;
        if (i % 160 === 0 || !g) g = musicGainAt(p, c, t);
        const o = Math.round((c.offset + t - c.start) * buf.sampleRate); let v = 0;
        for (const x of ch) for (let j = 0; j < w; j++) v += x[o + j] ?? 0;
        out[i] += (g * v) / (w * ch.length);
      }
    }
    return out;
  };
}
/** the voice cut where it breathes: stretches of one to six seconds, seconds of the timeline */
export function phrasesOf(p: Project): { s: number; e: number }[] {
  const w = p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((x) => x.s >= a.offset - 0.01 && x.e <= a.offset + a.duration + 0.01).map((x) => ({ s: a.start + x.s - a.offset, e: a.start + x.e - a.offset }))).sort((a, b) => a.s - b.s);
  const out: { s: number; e: number }[] = [];
  for (const x of w) { const last = out[out.length - 1]; if (last && x.s - last.e < 0.3 && x.e - last.s < 6) last.e = Math.max(last.e, x.e); else out.push({ ...x }); }
  return out;
}
/** a track that starts over comes back where its notes and its loudness match the ones it leaves */
export function smoothLoops(p: Project, barOf: (mediaId: string) => number): { project: Project; moved: number } {
  const m = p.audio.filter((c) => c.kind === 'music').sort((a, b) => a.start - b.start), to = new Map<string, number>();
  for (let i = 1; i < m.length; i++) {
    const a = m[i - 1], b = m[i], over = a.start + a.duration - b.start, buf = getAudio(b.mediaId);
    // only a loop: the same track crossing over itself (joins made in a silence are already right)
    if (a.mediaId !== b.mediaId || over < 0.8 || over > 4 || !buf) continue;
    const outAt = (to.get(a.id) ?? a.offset) + a.duration, bar = barOf(b.mediaId);
    const bars: number[] = []; for (let t = b.offset; t < buf.duration - over; t += bar) bars.push(t);
    const r = bestReturn(buf.getChannelData(0), buf.sampleRate, bars, outAt, b.duration, over);
    if (r && Math.abs(r.at - b.offset) > 0.05 && r.at + b.duration <= buf.duration) to.set(b.id, +r.at.toFixed(3));
  }
  return { project: to.size ? { ...p, audio: p.audio.map((c) => (to.has(c.id) ? { ...c, offset: to.get(c.id)! } : c)) } : p, moved: to.size };
}
/** the key of the music, given to the hits (nothing when the music is not clear enough) */
export function tuneHits(p: Project): Project {
  const m = p.audio.filter((c) => c.kind === 'music').sort((a, b) => b.duration - a.duration)[0], buf = m && getAudio(m.mediaId);
  if (!p.autoSfx?.on) return p;
  let key: number | undefined;
  if (buf) { const k = keyOf(chroma(buf.getChannelData(0), buf.sampleRate, m.offset, Math.min(buf.duration, m.offset + Math.min(60, m.duration)))); if (k.sure > 0.04) key = k.tonic; }
  return p.autoSfx.key === key ? p : { ...p, autoSfx: { ...p.autoSfx, key } };
}

export async function soundFinish(p: Project): Promise<{ project: Project; notes: string[]; gaps: Heard[] }> {
  const notes: string[] = [];
  if (!p.audio.some((c) => c.kind === 'music')) return { project: tuneHits(p), notes, gaps: [] };
  const bpm = new Map((await listTracks().catch(() => [])).map((t) => [t.mediaId, t.bpm]));
  const loops = smoothLoops(p, (id) => (60 / (bpm.get(id) ?? 120)) * 4); let x = tuneHits(loops.project), gaps: Heard[] = [];
  if (loops.moved) notes.push(`musique reprise ${loops.moved > 1 ? `${loops.moved} fois ` : ''}sur les mêmes notes`);
  if (x.audio.some((c) => c.kind === 'voice')) {
    // the voice as it will be heard: measured raw, it is far lower, and the music would be put down everywhere
    await prepareVoices(x);
    const ph = phrasesOf(x), read = readerOf(x), room = x.ducking ? roomFor(ph, read, SR) : [];
    x = { ...x, mix: { voiceClean: true, target: null, ...x.mix, room: room.length ? room : undefined } };
    if (room.length) notes.push('la musique laisse à ta voix les notes où elle parle');
    gaps = heard(ph, room.length ? (kind, s, e) => (kind === 'music' ? withRoom(read(kind, s, e), SR, room) : read(kind, s, e)) : read, SR);
    const c = clearVoice(x, gaps); x = c.project;
    if (c.helped.length) notes.push(`musique baissée sous ${c.helped.length} phrase${c.helped.length > 1 ? 's' : ''} qu’elle couvrait`);
  }
  return { project: x, notes, gaps };
}

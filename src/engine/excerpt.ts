/** PASSAGES OF A VIDEO PUT END TO END — pictures, voice, sounds, subtitles and layers of these ranges, in their order. Pure. */
import { uid } from '../lib/util';
import type { AudioClip, Overlay, Project, Shot } from '../types';
import { layoutShots } from './timeline';

export interface Excerpt { shots: Shot[]; audio: AudioClip[]; subtitles: Project['subtitles']; overlays: Overlay[]; /** seconds */ length: number }
export function excerptOf(p: Project, ranges: { s: number; e: number }[], name: (kind: string) => string = uid): Excerpt {
  const timed = layoutShots(p), shots: Shot[] = [], audio: AudioClip[] = [], subtitles: Project['subtitles'] = [], overlays: Overlay[] = [];
  let at = 0;
  for (const r of ranges) {
    const map = (t: number) => at + (t - r.s), first = shots.length;
    for (const ts of timed) {
      const s0 = Math.max(ts.start, r.s), e0 = Math.min(ts.end, r.e);
      if (e0 - s0 > 0.25) shots.push({ ...ts.shot, id: name('s_'), start: undefined, duration: e0 - s0, transition: shots.length ? ts.shot.transition : 'cut' });
    }
    // a sliver left out is given to the pictures of the passage: they last exactly as long as its voice
    const kept = shots.slice(first).reduce((n, s) => n + s.duration, 0);
    if (shots.length > first && r.e - r.s - kept > 0.001) shots[shots.length - 1] = { ...shots[shots.length - 1], duration: shots[shots.length - 1].duration + (r.e - r.s - kept) };
    for (const c of p.audio.filter((x) => x.kind === 'voice' || x.kind === 'sfx')) {
      const s0 = Math.max(c.start, r.s), e0 = Math.min(c.start + c.duration, r.e);
      if (e0 - s0 > 0.05) audio.push({ ...c, id: name('a_'), start: map(s0), offset: c.offset + (s0 - c.start), duration: e0 - s0, fadeIn: 0.03, fadeOut: 0.05 });
    }
    // a line across the cut keeps the words that are still said
    for (const sb of p.subtitles) {
      const words = sb.words.filter((w) => w.s >= r.s - 0.08 && w.e <= r.e + 0.08), whole = sb.words.length ? words.length === sb.words.length : sb.s >= r.s - 0.05 && sb.e <= r.e + 0.05;
      if (whole) subtitles.push({ ...sb, s: Math.max(at, map(sb.s)), e: Math.min(at + r.e - r.s, map(sb.e)), words: sb.words.map((w) => ({ ...w, s: map(w.s), e: map(w.e) })) });
      else if (words.length) subtitles.push({ ...sb, text: words.map((w) => w.w).join(' '), s: Math.max(at, map(words[0].s)), e: Math.min(at + r.e - r.s, map(words[words.length - 1].e)), words: words.map((w) => ({ ...w, s: map(w.s), e: map(w.e) })) });
    }
    for (const o of p.overlays ?? []) { const s0 = Math.max(o.start, r.s), e0 = Math.min(o.start + o.duration, r.e); if (e0 - s0 > 0.3) overlays.push({ ...o, id: name('ov_'), start: map(s0), duration: e0 - s0, soundClip: undefined }); }
    at += r.e - r.s;
  }
  return { shots, audio, subtitles, overlays, length: at };
}

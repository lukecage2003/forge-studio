/**
 * THE FINISHED VIDEO, LISTENED TO AGAIN — is every word still there? The voice alone is known to the sample: word by word,
 * the sound of the file is compared with it. A word swallowed by a cut, covered by the music or by a sound effect no
 * longer looks like the voice, and is named with where it is. No network, nothing to download.
 *
 * Measured on a real finished video with its music and its effects (476 words): the weakest intact word gives 0.57, half
 * of them more than 0.97; four words damaged on purpose give 0 to 0.10. A network that recognises the letters was tried
 * first (the one of engine/wordAlign): it saw none of the four under a deepened voice, and reported three intact words.
 */
import type { Project, Word } from '../types';

export interface Lost { t: number; word: string; why: 'couvert' | 'coupé' }
/** under this the voice is no longer what is heard at that word */
export const THERE = 0.4;
const bare = (w: string) => w.replace(/^[«"“]+|[.,;:!?…»"”]+$/g, '').trim();

/**
 * how much of the voice (0 to 1) is in the file from `s` to `e`: its weakest half, since a word can lose only its end.
 * The file may be late or early: `lag` (samples) is where it was found just before, `reach` how far it is looked for.
 */
export function stillThere(voice: Float32Array, file: Float32Array, sr: number, s: number, e: number, lag = 0, reach = 0.05): { k: number; lag: number } {
  const a = Math.max(0, Math.round(s * sr)), b = Math.min(voice.length, Math.round(e * sr)), m = Math.round((a + b) / 2), R = Math.round(reach * sr);
  if (b - a < 0.04 * sr) return { k: 1, lag };
  const half = (from: number, to: number) => {
    let ev = 0; for (let i = from; i < to; i++) ev += voice[i] * voice[i];
    // silence in the voice itself: nothing to find
    if (ev / (to - from) < 1e-7) return { k: 1, lag, ev: 0 };
    let k = 0, at = lag;
    for (let l = lag - R; l <= lag + R; l++) {
      if (from + l < 0 || to + l > file.length) continue;
      let x = 0, ef = 0; for (let i = from; i < to; i++) { const f = file[i + l]; x += voice[i] * f; ef += f * f; }
      const c = ef > 0 ? x / Math.sqrt(ev * ef) : 0; if (c > k) { k = c; at = l; }
    }
    return { k, lag: at, ev };
  };
  const p = half(a, m), q = half(m, b); return { k: Math.min(p.k, q.k), lag: p.k * p.ev >= q.k * q.ev ? p.lag : q.lag };
}
/** the words the file no longer says, against the voice alone */
export function coveredWords(words: Word[], voice: Float32Array, file: Float32Array, sr: number): Lost[] {
  let lag = 0, known = false;
  return words.flatMap((w): Lost[] => {
    // the delay of the file is the same from one word to the next: looked for far only when it is not where it was
    let r = stillThere(voice, file, sr, w.s, w.e, lag, known ? 0.002 : 0.05);
    if (known && r.k < 0.8) r = stillThere(voice, file, sr, w.s, w.e, lag, 0.05);
    if (r.k > 0.8) { lag = r.lag; known = true; }
    return r.k < THERE ? [{ t: w.s, word: bare(w.w), why: 'couvert' }] : [];
  });
}

/**
 * A take that stops while the voice is still sounding: its last word is cut. `level` gives the loudness (dB) of the take
 * around a second of it; `loud` is what the voice is at the least when it sounds, in this take.
 */
export function cutEnds(p: Pick<Project, 'audio'>, level: (mediaId: string, t: number) => number, loud: (mediaId: string) => number): Lost[] {
  const out: Lost[] = [], v = p.audio.filter((a) => a.kind === 'voice').sort((a, b) => a.start - b.start);
  v.forEach((a, k) => {
    const end = a.offset + a.duration, next = v[k + 1];
    // the take goes on in the next piece without a hole: not an end
    if (next && next.mediaId === a.mediaId && Math.abs(next.offset - end) < 0.03 && Math.abs(next.start - a.start - a.duration) < 0.03) return;
    if (end >= (a.sourceDuration ?? Infinity) - 0.05) return;
    // a word mostly outside belongs to what was left out, not to this take
    const last = (a.words ?? []).filter((w) => w.e > a.offset && end - w.s > (w.e - w.s) * 0.35).at(-1); if (!last || last.e < end - 0.02) return;
    // still loud on both sides of the cut: the sound was going on
    const least = loud(a.mediaId); if (level(a.mediaId, end - 0.03) > least && level(a.mediaId, end + 0.03) > least) out.push({ t: +(a.start + last.s - a.offset).toFixed(3), word: bare(last.w), why: 'coupé' });
  });
  return out;
}
/** the words of the timeline, in order */
export function wordsOf(p: Pick<Project, 'audio'>): Word[] {
  return p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((w) => w.s >= a.offset - 0.01 && w.e <= a.offset + a.duration + 0.01).map((w) => ({ w: w.w, s: +(a.start + w.s - a.offset).toFixed(3), e: +(a.start + w.e - a.offset).toFixed(3) }))).sort((a, b) => a.s - b.s);
}

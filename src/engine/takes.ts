import type { AudioClip, Cut, Word } from '../types';

/**
 * VOICE-OVER TAKES — recording with the prompter: the marks the speaker leaves while
 * reading (a sentence starts, « start this sentence again »), the cuts they mean, and
 * the clean voice laid on the voice track as pieces of the ONE recording (never
 * re-encoded, never destroyed: each piece is a window on the original, editable).
 */
export interface Mark { t: number; i: number; kind: 'start' | 'retry' }

/** the script, one sentence per prompter line */
export function sentencesOf(script: string): string[] {
  return (script ?? '').replace(/\s+/g, ' ').split(/(?<=[.!?…])\s+(?=[\p{Lu}«“"(\d])/u).map((s) => s.trim()).filter((s) => s.length > 1);
}

/**
 * « start this sentence again »: everything from the last start of that sentence to the
 * retry is a failed take, cut (the speaker said so: always applied)
 */
export function retryCuts(marks: Mark[]): Cut[] {
  const out: Cut[] = [];
  const last = new Map<number, number>();
  for (const m of [...marks].sort((a, b) => a.t - b.t)) {
    if (m.kind === 'start') { last.set(m.i, m.t); continue; }
    const s = last.get(m.i);
    if (s != null && m.t - s > 0.15) out.push({ s, e: m.t, reason: 'retake', on: true, label: 'phrase reprise (bouton)' });
    last.set(m.i, m.t);
  }
  return out;
}

/** what stays: the recording minus the applied cuts, pieces shorter than `min` dropped */
export function keptSegments(cuts: Cut[], duration: number, min = 0.12): { s: number; e: number }[] {
  const on = cuts.filter((c) => c.on).map((c) => [Math.max(0, c.s), Math.min(duration, c.e)] as [number, number]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const c of on) { const l = merged[merged.length - 1]; if (l && c[0] <= l[1]) l[1] = Math.max(l[1], c[1]); else merged.push([...c]); }
  const out: { s: number; e: number }[] = [];
  let t = 0;
  for (const [a, b] of merged) { if (a - t >= min) out.push({ s: t, e: a }); t = Math.max(t, b); }
  if (duration - t >= min) out.push({ s: t, e: duration });
  return out;
}

/** the clean voice: one clip per kept piece, back to back from `start`, each with its own words */
export function clipsFromTake(mediaId: string, name: string, segs: { s: number; e: number }[], start: number, sourceDuration: number, words: Word[], id: (i: number) => string): AudioClip[] {
  let t = start;
  return segs.map((g, i) => {
    const c: AudioClip = {
      id: id(i), kind: 'voice', name: segs.length > 1 ? `${name} · ${i + 1}/${segs.length}` : name, mediaId, start: +t.toFixed(3), offset: +g.s.toFixed(3),
      duration: +(g.e - g.s).toFixed(3), sourceDuration, volume: 1, fadeIn: 0.01, fadeOut: 0.02,
      words: words.filter((w) => w.s >= g.s - 0.02 && w.e <= g.e + 0.02),
    };
    t += g.e - g.s;
    return c;
  });
}

/** from this many words on (about ten minutes of speech), a piece keeps the words around it; and how far around (seconds) */
const MANY = 1500, NEAR = 30;
/**
 * A piece of a take of an hour does not carry the ten thousand words of the whole take: four hundred cuts made four
 * million of them, and a project file of 179 MB. The words within half a minute stay, so an edge can still be pulled.
 */
export function ownWords<T extends { offset: number; duration: number; words?: Word[] }>(c: T): T {
  if (!c.words || c.words.length <= MANY) return c;
  const from = c.offset - NEAR, to = c.offset + c.duration + NEAR, words = c.words.filter((w) => w.e >= from && w.s <= to);
  return words.length < c.words.length ? { ...c, words } : c;
}

/** a short report of what was cut */
export function cutSummary(cuts: Cut[]): { silence: number; filler: number; retake: number; hesitation: number; seconds: number } {
  const on = cuts.filter((c) => c.on);
  const n = (r: Cut['reason']) => on.filter((c) => c.reason === r).length;
  return { silence: n('silence'), filler: n('filler'), retake: n('retake'), hesitation: n('hesitation'), seconds: on.reduce((a, c) => a + (c.e - c.s), 0) };
}

/** the prompter moves on by itself: the sentence was spoken long enough, then a real pause */
export function shouldAdvance(spoken: number, silence: number, sentence: string, secPerWord = 0.3): boolean {
  // expected length at the speaker's own pace (measured on the sentences already read; ~200 words/min at first)
  const expected = Math.max(0.8, sentence.split(/\s+/).length * secPerWord);
  return spoken >= expected * 0.6 && silence >= 0.7;
}

/**
 * the takes left by the marks: each mark opens a take of its sentence, closed by the next
 * mark. « Reprendre » on sentence j: the last take of j failed, and whatever was opened
 * after it (the prompter had moved on: a « uh », a breath) is thrown away.
 */
export function takesFromMarks(marks: Mark[], end: number): { i: number; s: number; e: number; failed: boolean }[] {
  const ms = [...marks].sort((a, b) => a.t - b.t);
  let out: { i: number; s: number; e: number; failed: boolean }[] = [];
  ms.forEach((m, k) => {
    if (m.kind === 'retry') {
      const last = [...out].reverse().find((x) => x.i === m.i);
      if (last) { last.failed = true; out = out.filter((x) => x === last || x.s <= last.s); }
    }
    const e = ms[k + 1]?.t ?? end;
    if (e - m.t >= 0.2) out.push({ i: m.i, s: m.t, e, failed: false });
  });
  return out;
}

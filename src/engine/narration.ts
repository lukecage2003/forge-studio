import type { Project, Word } from '../types';
import { isFiller } from './speech';
import { timelineWords, sentencesOf } from './auto';
import { alignScript } from './align';

/**
 * Everything the viewer will hear, as timed sentences on the edit timeline:
 * the face-cam transcript, voice-over transcripts, or — with no audio — the
 * pasted script with times estimated at a natural narration pace.
 */
export interface Sentence { text: string; s: number; e: number; words: Word[] }

const WPS = 2.6; // ~155 words / minute, a typical YouTube narration pace

/** what is said depends on the voice and the script only: worked out once for each state of them, not at every change of a shot */
const told = new WeakMap<Project['audio'], { aroll: Project['aroll']; script: Project['script']; words: Word[]; all?: ReturnType<typeof tell> }>();
const heard = (p: Project) => {
  let h = told.get(p.audio);
  if (!h || h.aroll !== p.aroll || h.script !== p.script) told.set(p.audio, (h = { aroll: p.aroll, script: p.script, words: wordsOf(p) }));
  return h;
};
/** (the list is shared: read it, never change it) */
export const narrationWords = (p: Project): Word[] => heard(p).words;
export const narration = (p: Project) => { const h = heard(p); return (h.all ??= tell(p, h.words)); };

function wordsOf(p: Project): Word[] {
  const out: Word[] = [];
  // a rush: its transcript, or the pasted script laid on its voice when there is no transcript
  if (p.aroll && (p.aroll.words.length || p.script?.trim())) out.push(...timelineWords(p));
  const voice: Word[] = [];
  for (const c of p.audio) {
    if (c.kind !== 'voice' || !c.words?.length) continue;
    for (const w of c.words) {
      if (w.filler || isFiller(w.w)) continue;
      if (w.s < c.offset || w.e > c.offset + c.duration) continue;
      voice.push({ w: w.w, s: c.start + (w.s - c.offset), e: c.start + (w.e - c.offset) });
    }
  }
  voice.sort((a, b) => a.s - b.s);
  // a voice-over with a pasted script: the script's words (exact spelling, names, punctuation)
  // on the transcript's timing, as for a rush (engine/align)
  if (!p.aroll && voice.length && p.script?.trim()) {
    const al = alignScript(p.script, voice, { keepExtra: true });
    if (al.coverage >= 0.35) return al.words;
  }
  out.push(...voice);
  return out.sort((a, b) => a.s - b.s);
}

export function scriptSentences(script: string, start = 0): Sentence[] {
  const parts = script.replace(/\s+/g, ' ').match(/[^.!?…]+[.!?…]*/g) ?? [];
  let t = start;
  return parts.map((txt) => txt.trim()).filter(Boolean).map((text) => {
    const n = text.split(' ').length;
    const d = Math.max(1.6, n / WPS);
    const words: Word[] = text.split(' ').map((w, i) => ({ w, s: t + (i * d) / n, e: t + ((i + 1) * d) / n }));
    const sen = { text, s: t, e: t + d, words };
    t += d + 0.25;
    return sen;
  });
}

function tell(p: Project, words: Word[]): { sentences: Sentence[]; source: 'audio' | 'script' | 'none' } {
  if (words.length) {
    // the words are in order: each sentence looks at its own, not at the whole hour
    let from = 0;
    const sents = sentencesOf(words).map((s) => {
      while (from > 0 && words[from - 1].s >= s.s - 1e-3) from--;
      while (from < words.length && words[from].s < s.s - 1e-3) from++;
      const own: Word[] = []; for (let i = from; i < words.length && words[i].s <= s.e + 1e-3; i++) if (words[i].e <= s.e + 1e-3) own.push(words[i]);
      return { ...s, words: own };
    });
    return { sentences: sents, source: 'audio' };
  }
  if (p.script?.trim()) return { sentences: scriptSentences(p.script), source: 'script' };
  return { sentences: [], source: 'none' };
}

/** words that open a new idea inside a sentence */
const OPENS = new Set('et mais puis car donc quand alors sauf pour or parce pendant avant après and but then because when so while before after except'.split(' '));
/** words that begin a group: where to cut when nothing else shows (a transcription without punctuation) */
const BEGINS = new Set('le la les un une il elle ils elles je tu on nous vous ce cest son sa ses the a an he she they it we you his her their'.split(' '));
/** words that call for what follows: a hesitation after one of them is not the end of an idea */
const HOLDS = new Set('le la les un une des de du d l au aux et ou où que qui pour par sur dans en a à ce cet cette ces cest son sa ses notre votre leur autre il ils je tu on ne se me te y si comme dont très trop plus the of to in on and or that for with his her their our this he she they we i'.split(' '));
export const holdsOn = (w: string) => HOLDS.has(plainWord(w));
const plainWord = (w: string) => w.toLowerCase().replace(/[^\p{L}]/gu, '');
/** what one picture tells: about 2.6 s, never under 1.1 s, and no more than 5 s when the sentence offers a place to cut */
const IDEA = { aim: 2.6, min: 1.1, max: 5 };

/**
 * A long sentence tells several things (« Son frère garde la porte du nord, et sous la montagne il y a une
 * ville »): each idea gets its own picture. Cut only where the voice or the text breathes (comma, colon,
 * quote, silence, « et », « mais », « puis »…), at the places that give the most even ideas.
 */
export function ideasOf(sentences: Sentence[]): Sentence[] {
  return sentences.flatMap((se) => {
    const w = se.words, n = w.length;
    if (se.e - se.s <= IDEA.aim * 1.25 || n < 4) return [se];
    // cost of cutting before word k; Infinity = the thought is not over there
    const cut = w.map((x, k) => {
      if (!k) return 0;
      const before = w[k - 1].w;
      if (/[,;:.…!?»”"—–)]$/.test(before) || /^[«“"(]/.test(x.w)) return 0;
      if (holdsOn(before)) return Infinity;
      // some transcriptions stretch a word over the silence after it: far longer than its letters take, it holds a pause
      if (x.s - w[k - 1].e >= 0.25 || x.s - w[k - 1].s >= 0.45 + 0.075 * before.length) return 0.2;
      return OPENS.has(plainWord(x.w)) ? 0.5 : BEGINS.has(plainWord(x.w)) ? 1 : Infinity;
    });
    const start = (k: number) => (k ? w[k].s : se.s), end = (k: number) => (k < n ? w[k].s : se.e);
    const best = new Array<number>(n + 1).fill(Infinity), from = new Array<number>(n + 1).fill(0);
    best[0] = 0;
    for (let b = 1; b <= n; b++) {
      if (b < n && cut[b] === Infinity) continue;
      for (let a = 0; a < b; a++) {
        if (best[a] === Infinity) continue;
        const d = end(b) - start(a);
        const v = best[a] + (b < n ? cut[b] : 0) + (d - IDEA.aim) ** 2 * 0.3 + (d < IDEA.min ? 4 : 0) + Math.max(0, d - IDEA.max) * 2;
        if (v < best[b]) { best[b] = v; from[b] = a; }
      }
    }
    const marks = [n];
    while (marks[0] > 0) marks.unshift(from[marks[0]]);
    return marks.slice(1).map((b, i) => {
      const a = marks[i], part = w.slice(a, b);
      return { ...se, text: part.map((x) => x.w).join(' '), s: start(a), e: b < n ? part[part.length - 1].e : se.e, words: part };
    });
  });
}

/** what gets a picture of its own in the edit: an idea; a storyboard, a twin video or the cues of a script count by sentence */
export function storySentences(p: Project, board = false): Sentence[] {
  const { sentences } = narration(p);
  return board || p.twin?.picks.length || p.scriptCues?.length ? sentences : ideasOf(sentences).filter((s) => /[\p{L}\p{N}]/u.test(s.text));
}

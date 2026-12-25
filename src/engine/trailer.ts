/**
 * THE TRAILER — fifteen seconds of the finished edit that make people want the rest: the first words of the video,
 * then its strongest passages closer and closer, and it stops on a question or on the words just before the biggest
 * moment, which stays hidden. Whole sentences or whole clauses only: the voice is never cut in a word. Pure; the
 * ranges go to the tool that already makes the short version (actions.makeShortVersion).
 */
import type { Project, Word } from '../types';
import { energyAt, energyOf } from './energy';
import { narrationWords } from './narration';

export interface Passage { s: number; e: number; why: string }
interface Clause { s: number; e: number; words: Word[]; /** ends a sentence */ end: boolean; ask: boolean; score: number }

/** the voice cut where it breathes: at a sentence end, or at a comma or a pause once the piece is long enough */
export function clausesOf(words: Word[]): Clause[] {
  const out: Clause[] = []; let cur: Word[] = [];
  words.forEach((w, i) => {
    cur.push(w); const nx = words[i + 1], full = /[.!?…]["”»)]?$/.test(w.w), gap = nx ? nx.s - w.e : 9, long = w.e - cur[0].s;
    if (full || !nx || gap > 0.45 || (long > 1.6 && /[,;:]$/.test(w.w) && gap > 0.12) || (long > 3.4 && gap > 0.18)) { out.push({ s: cur[0].s, e: w.e, words: cur, end: full, ask: /\?["”»)]?$/.test(w.w), score: 0 }); cur = []; }
  });
  return out;
}
const LEAN = /^(et|ou|mais|donc|car|qui|que|dont|où|ce|cela|ça|il|elle|ils|elles|and|or|but|who|which|that|he|she|it|they|because)$/i;

export function trailerRanges(p: Project, target = 15): Passage[] {
  const words = narrationWords(p); if (words.length < 12) return [];
  const all = clausesOf(words), e = energyOf(p), n = all.length; if (n < 4) return [];
  const last = words[words.length - 1].e, len = (c: Clause) => c.e - c.s + 0.2;
  // the biggest moment is what the trailer keeps silent about
  const peak = e.t.reduce((b, t, i) => (t > last * 0.35 && e.v[i] > e.v[b] ? i : b), Math.max(0, e.t.findIndex((t) => t > last * 0.35)));
  for (const [i, c] of all.entries()) {
    const m = (c.s + c.e) / 2;
    // understood alone: it does not lean on what was said before
    c.score = energyAt(e, m) + (c.ask ? 0.35 : 0) - (LEAN.test(c.words[0].w.replace(/[^\p{L}]/gu, '')) ? 0.22 : 0) - (len(c) > 4.5 ? 0.3 : 0) - (len(c) < 0.9 ? 0.3 : 0) - (i > 0 && !all[i - 1].end ? 0.12 : 0) - (m > last * 0.9 ? 0.5 : 0) - (Math.abs(m - e.t[peak]) < 2.5 ? 1 : 0);
  }
  const fits = all.filter((c) => len(c) <= target * 0.4), hook = [all[0]];
  if (!all[0].end && all[1] && len(all[0]) + len(all[1]) < target * 0.36) hook.push(all[1]);
  let left = target - hook.reduce((t, c) => t + len(c), 0);
  if (left < 4) return [];
  // what it stops on: a question, else the words said just before the biggest moment
  const before = [...fits].reverse().find((c) => c.e <= e.t[peak] && e.t[peak] - c.e < 9 && !hook.includes(c)), asks = fits.filter((c) => c.ask && !hook.includes(c)).sort((a, b) => b.score - a.score)[0];
  const stop = asks ?? before; if (stop) left -= len(stop);
  const kept: Clause[] = [];
  for (const c of [...fits].sort((a, b) => b.score - a.score)) {
    if (hook.includes(c) || c === stop || c.score < 0.1) continue;
    // spread over the whole story, never two bits of the same minute one after the other
    if (len(c) > left || kept.some((k) => Math.abs(k.s - c.s) < Math.min(8, last / 12))) continue;
    kept.push(c); left -= len(c);
    if (left < 1.2 || kept.length >= 5) break;
  }
  // a little air on both sides, never a piece of the word next to it
  const say = (c: Clause, why: string): Passage => {
    const i = words.indexOf(c.words[0]), j = i + c.words.length - 1, was = words[i - 1]?.e ?? 0, next = words[j + 1]?.s ?? c.e + 1;
    return { s: +Math.max(0, Math.min(c.s, Math.max(was, c.s - 0.06))).toFixed(3), e: +Math.max(c.e, Math.min(next, c.e + 0.14)).toFixed(3), why };
  };
  return [...hook.map((c) => say(c, 'accroche')), ...kept.sort((a, b) => a.s - b.s).map((c) => say(c, 'temps fort')), ...(stop ? [say(stop, stop.ask ? 'question laissée ouverte' : 'juste avant le grand moment')] : [])];
}

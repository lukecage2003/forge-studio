/**
 * SUBTITLES IN TWO LANGUAGES — under each subtitle, smaller, the same words in the other language. The translation is kept
 * sentence by sentence with the sentence it comes from: a cut, a move or a slower voice changes nothing to it, and a
 * sentence said again otherwise shows no wrong line. It is shown in short pieces that follow the voice. Pure.
 */
import type { Project } from '../types';
import type { VideoLang } from './lang';
import { langOf } from './lang';
import { narration } from './narration';

export interface TwoLangs { lang: VideoLang; lines: { of: string; text: string }[] }
export const otherOf = (p: Pick<Project, 'lang'>): VideoLang => (langOf(p) === 'en' ? 'fr' : 'en');
/** the same sentence, whatever its punctuation and capitals */
export const sameSentence = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** the sentences that have no translation yet */
export function untranslated(p: Project): string[] { const has = new Set((p.twoLangs?.lines ?? []).map((l) => sameSentence(l.of))); return [...new Map(narration(p).sentences.map((s) => [sameSentence(s.text), s.text.replace(/\s+/g, ' ').trim()] as const)).entries()].filter(([k]) => k && !has.has(k)).map(([, t]) => t); }

/** a sentence in pieces of one line, cut where the voice breathes: after a comma, before a small word, never leaving a lone one */
export function pieces(text: string, max = 40): string[] {
  const w = text.replace(/\s+/g, ' ').trim().split(' '), n = text.length; if (n <= max) return w.length ? [w.join(' ')] : [];
  const k = Math.ceil(n / (max * 0.92)), aim = n / k, out: string[] = []; let from = 0;
  const small = /^(and|or|but|that|who|which|because|when|where|while|if|to|of|in|on|with|for|from|by|at|et|ou|mais|que|qui|dont|car|quand|si|pour|dans|sur|avec|de|du|des|par|à|en)$/i;
  while (from < w.length) {
    const rest = w.slice(from).join(' '); if (rest.length <= max) { out.push(rest); break; }
    let len = -1, best = from + 1, cost = Infinity;
    for (let i = from; i < w.length - 1; i++) { len += w[i].length + 1; if (len > max) break; const left = w.slice(i + 1).join(' ').length, c = Math.abs(len - aim) - (/[,;:.!?…]$/.test(w[i]) ? 9 : 0) - (small.test(w[i + 1]) ? 4 : 0) + (small.test(w[i]) ? 7 : 0) + (left < 8 ? 9 : 0); if (c < cost) { cost = c; best = i + 1; } }
    out.push(w.slice(from, best).join(' ')); from = best;
  }
  return out;
}
export interface SecondLine { s: number; e: number; text: string }
const memo = new WeakMap<Project, SecondLine[]>();
/** what is written under the subtitles, with its time */
export function secondLines(p: Project): SecondLine[] {
  if (!p.twoLangs?.lines.length) return [];
  const had = memo.get(p); if (had) return had;
  const by = new Map(p.twoLangs.lines.map((l) => [sameSentence(l.of), l.text])), out: SecondLine[] = [];
  for (const q of narration(p).sentences) { const t = by.get(sameSentence(q.text)); if (!t) continue; const l = pieces(t), all = l.reduce((n, x) => n + x.length, 0); let at = q.s; for (const x of l) { const e = at + ((q.e - q.s) * x.length) / all; out.push({ s: +at.toFixed(3), e: +e.toFixed(3), text: x }); at = e; } }
  memo.set(p, out); return out;
}
/** the piece that goes with a subtitle: the one said around its middle */
export function secondFor(l: SecondLine[], s: number, e: number): string | null { const m = (s + e) / 2; let b: SecondLine | null = null, d = 0.6; for (const x of l) { const q = m < x.s ? x.s - m : m > x.e ? m - x.e : 0; if (q < d) { d = q; b = x; if (!q) break; } } return b?.text ?? null; }
/** the second language as a subtitle file of its own */
export function secondSrt(p: Project): string { const f = (t: number) => { const ms = Math.max(0, Math.round(t * 1000)), z = (v: number, n = 2) => String(v).padStart(n, '0'); return `${z(Math.floor(ms / 3600000))}:${z(Math.floor(ms / 60000) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}`; }; return secondLines(p).map((l, i) => `${i + 1}\n${f(l.s)} --> ${f(l.e)}\n${l.text}\n`).join('\n'); }
/** the names keep their spelling, and each sentence its translation, when an AI gives one line for each */
export function parseLines(answer: string, n: number): string[] | null { const l = answer.replace(/^```\w*|```$/gm, '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => x.replace(/^\d+\s*[.):|-]\s*/, '').trim()); return l.length === n && l.every(Boolean) ? l : null; }

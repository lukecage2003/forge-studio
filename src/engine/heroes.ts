/** WHO IS NAMED, AND WHEN — the characters of the story in the words of the voice (names known from the cast, the script, the research). Pure. */
import type { Project, Shot } from '../types';
import { comicNames } from './lexicon';
import type { Said } from './moments';

export interface Heard { name: string; /** seconds of the video */ s: number; e: number; /** place of the word in the list */ i: number }
const plain = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/^(l|d|j|m|t|s|n|c|qu)[’']/, '').replace(/[^a-z0-9]/g, '');

/** every time a character is named, in order */
export function heroesSaid(p: Project, words: Said[]): Heard[] {
  const forms = comicNames(p).filter((n) => n.strong).flatMap((n) => [...new Set([n.name, ...n.aliases])].map((f) => ({ name: n.name, w: f.split(/[\s-]+/).map(plain).filter(Boolean) }))).filter((f) => f.w.length && f.w.join('').length >= 3).sort((a, b) => b.w.length - a.w.length);
  if (!forms.length) return [];
  const first = new Map<string, typeof forms>(), W = words.map((q) => plain(q.w)), out: Heard[] = [], ends: number[] = [];
  for (const f of forms) first.set(f.w[0], [...(first.get(f.w[0]) ?? []), f]);
  for (let i = 0; i < W.length; i++) {
    const f = first.get(W[i])?.find((q) => q.w.every((v, k) => W[i + k] === v));
    if (!f) continue;
    const last = out[out.length - 1], n = f.w.length;
    // two names said in one breath, nothing between them, are the two halves of one: « le Loup Blanc »
    if (last && ends[ends.length - 1] === i && !/[,;:.!?…]$/.test(words[i - 1].w)) { last.name = `${last.name} ${f.name}`; last.e = words[i + n - 1].e; ends[ends.length - 1] = i + n; }
    else { out.push({ name: f.name, s: words[i].s, e: words[i + n - 1].e, i }); ends.push(i + n); }
    i += n - 1;
  }
  return out;
}
const key = (n: string) => n.split(/[\s-]+/).map(plain).join('');
/** is this character in the picture, as far as Forge was told */
export const shows = (s: Shot, name: string) => (s.chars ?? []).some((c) => key(c) === key(name));
export const sameHero = (a: string, b: string) => key(a) === key(b);

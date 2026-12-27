/**
 * « SOUVIENS-TOI » — the voice speaks again of something already shown: its panel comes back for a second, pale and
 * cold like a memory, then the story goes on. Forge brings a panel back only when the words really meet: the same
 * character, or the same rare words. Pure.
 */
import type { TimedShot } from './timeline';
import type { Shot } from '../types';

export const RECALL_TIME = 1.2;
/** the voice asks to remember */
export const REMINDS = / (souvien\w*|rappel\w*|comme (au debut|tout a l heure|avant|promis)|depuis le debut|tout a l heure|plus tot|on l a (deja )?vu\w*|le meme \w+ qu|la meme \w+ qu|celui (du|qu on a vu au) debut|remember\w*|earlier|as before|from the (start|beginning)|back at the (start|beginning)) /;
const EMPTY = new Set('dans avec pour mais plus tout tous toute toutes cette celui celle ceux etait sont fait faire comme quand alors parce leur leurs elle elles ils nous vous avait avoir etre meme encore deja jamais rien bien tres sans sous entre vers chez donc puis apres avant depuis aussi ainsi autre autres quoi dont chaque peut veut dire that this with from they them then than when what have been were will would there their about into over just only more most some very'.split(' '));
const wordsIn = (t: string) => new Set(t.split(' ').filter((w) => w.length >= 4 && !EMPTY.has(w)).map((w) => (w.length > 5 ? w.replace(/(es|s|e|x)$/, '') : w)));
const samePanel = (a: Shot, b: Shot) => a.pageId === b.pageId && Math.abs(a.rect.x - b.rect.x) < 12 && Math.abs(a.rect.y - b.rect.y) < 12 && Math.abs(a.rect.w - b.rect.w) < 24;
/** a panel seen alone, that can come back as it was */
const whole = (s: Shot) => !!s.pageId && !s.stage?.mix && !s.diagram && !s.cutout && !s.titleBg;

/** the words of every shot, and in how many shots each one is said: read once for the whole video */
export interface Talk { sets: Set<string>[]; count: Map<string, number> }
export function talkOf(texts: string[]): Talk {
  const sets = texts.map(wordsIn), count = new Map<string, number>();
  for (const s of sets) for (const w of s) count.set(w, (count.get(w) ?? 0) + 1);
  return { sets, count };
}

export interface Memory { id: string; score: number; /** what the two moments share */ by: string }
/**
 * the earlier panel that this moment speaks of: shared words weigh by how rare they are in the story, a character
 * named in both weighs more; `least` is how sure Forge has to be
 */
export function memoryOf(timed: TimedShot[], i: number, { sets: all, count }: Talk, names: string[][], least: number): Memory | null {
  const me = timed[i], mine = all[i], who = new Set(names[i]);
  const rare = (w: string) => { const n = count.get(w) ?? 1; return n > Math.max(3, timed.length * 0.12) ? 0 : 1 / Math.sqrt(Math.max(1, n - 1)); };
  let best: Memory | null = null;
  for (let j = 0; j < i - 1; j++) {
    const s = timed[j].shot;
    if (me.start - timed[j].end < 9 || !whole(s) || samePanel(s, me.shot) || (timed[i - 1] && samePanel(s, timed[i - 1].shot)) || (timed[i + 1] && samePanel(s, timed[i + 1].shot))) continue;
    const common = [...mine].filter((w) => all[j].has(w)), same = names[j].filter((n) => who.has(n)), seen = same.filter((n) => (s.chars ?? []).some((c) => c.toLowerCase() === n.toLowerCase()));
    const score = common.reduce((m, w) => m + rare(w), 0) + (same.length ? 0.6 : 0) + (seen.length ? 0.5 : 0);
    // of two panels that say the same, the first one: it is the one people keep
    if (score >= least && score > (best?.score ?? 0) + 0.05) best = { id: s.id, score, by: seen[0] ?? same[0] ?? common.sort((a, b) => rare(b) - rare(a))[0] ?? '' };
  }
  return best;
}
/** how much of the memory is seen, `since` seconds after it came */
export function memoryAt(since: number): number {
  if (since <= 0 || since >= RECALL_TIME) return 0;
  const s = (k: number) => { const q = Math.min(1, Math.max(0, k)); return q * q * (3 - 2 * q); };
  return s(since / 0.16) * (1 - s((since - (RECALL_TIME - 0.3)) / 0.3));
}

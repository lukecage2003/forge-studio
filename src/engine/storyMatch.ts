import type { Assignment } from './understand';

/**
 * Which picture for which sentence, from MEANING (pure module, tested; the models run in engine/story).
 *
 * A sentence alone says too little (« Trois portes. ») and a balloon alone too: what identifies a moment of
 * the story is the sentence with the ones around it, against the whole page. So each sentence is compared
 * in context with the page AND with the panel, by what the balloons say and by what the drawing shows.
 * Measured against an issue matched by hand (59 ideas, 22 pages): 26 right with a sentence compared alone to
 * one panel, 42 with this on the raw transcription, 46 with the clean script. Second comic, never used for the
 * settings (29 sentences, 10 pages, told in order): 22 before, 28 with this. A wider context did not help.
 */
export interface Clue {
  /** sentence × column, any scale; NaN = this column says nothing (page without text) */
  sim: ArrayLike<number>[];
  /** column of each panel (its own, or its page's) */
  of: number[];
  weight: number;
  /** what the drawing shows (not what the balloons say) */
  drawn?: boolean;
}

/** how well every panel answers every sentence, sentence × panel: by all the clues, by the drawings alone (null without a picture model) */
export interface Fit { ids: string[]; all: Float64Array[]; drawn: Float64Array[] | null }

/** sentences read with their neighbours */
export const inContext = (texts: string[], n = 1, after = n) => texts.map((_, i) => texts.slice(Math.max(0, i - n), i + after + 1).join(' '));

/**
 * One clue on a common scale, per panel. A page that answers to everything (a title said again everywhere) loses half of
 * what it gives to every sentence; then each sentence is measured by how far a panel stands out from the others.
 */
export function standOut(c: Clue): Float64Array[] {
  const cols = c.sim[0]?.length ?? 0;
  const mean = Array.from({ length: cols }, (_, j) => { let s = 0; for (const r of c.sim) s += r[j]; return s / c.sim.length; });
  return c.sim.map((r) => {
    const v = c.of.map((j) => r[j] - mean[j] / 2);
    const known = v.filter((x) => !Number.isNaN(x));
    const m = known.reduce((a, b) => a + b, 0) / (known.length || 1);
    const sd = Math.sqrt(known.reduce((a, b) => a + (b - m) ** 2, 0) / (known.length || 1));
    return Float64Array.from(v, (x) => (Number.isNaN(x) || sd < 1e-9 ? 0 : (x - m) / sd));
  });
}

/** the clues added up on one scale, before the order of the story has its say */
const together = (clues: Clue[]) => {
  const norm = Math.sqrt(clues.reduce((s, c) => s + c.weight ** 2, 0));
  const ev = Array.from({ length: clues[0]?.sim.length ?? 0 }, () => new Float64Array(clues[0].of.length));
  for (const c of clues) standOut(c).forEach((r, i) => { for (let j = 0; j < r.length; j++) ev[i][j] += (r[j] * c.weight) / norm; });
  return ev;
};
export function fitOf(clues: Clue[], panels: { id: string }[]): Fit {
  const drawn = clues.filter((c) => c.drawn);
  return { ids: panels.map((p) => p.id), all: together(clues), drawn: drawn.length ? together(drawn) : null };
}

/** going back in the comic, each page jumped over on the way, going forward, and drifting away from the place reached in the story */
const BACK = 2, FAR = 1.9, SKIP = 0.2, AHEAD = 1.1, PLACE = 3;

const wordsIn = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const once = (list: string[]) => [...new Set(list)];
/** what is said word for word is short (12 words at most in the four narrations); the rest would only take time */
const short = (t: string) => { const n = wordsIn(t).length; return n > 1 && n <= 14; };
/** a word that starts something new, where a script often has no comma: « La nuit tombe oui je sais mais… » */
const TURN = /\s+(?=(?:oui|non|mais|parce que|et puis|alors|yes|but|because|and then)\s)/i;
/** a sentence of the voice and each of its phrases, written alike: whole, then cut at its punctuation and at the words that turn it */
export const phrasesOf = (t: string): string[] => once([t, ...t.split(/(?<=[,:;.!?…])\s+/).flatMap((c) => [c, ...c.split(TURN)])].map((c) => c.replace(/^[\s«»"“”']+|[\s«»"“”']+$/g, ''))
  .filter((c) => short(c) || /^\p{L}+-\p{L}+[^\p{L}]*$/u.test(c)).map((c) => { const s = (c[0].toUpperCase() + c.slice(1)).replace(/[\s.,;:]+$/, ''); return /[!?]$/.test(s) ? s : `${s}.`; }));
/** what the balloons of a panel say, line by line; their capitals say nothing to a language model */
export const linesOf = (t: string): string[] => once(t.split(/(?<=[.!?])\s+|--|\.\.+/).map((c) => c.replace(/^[\s<>-]+|[\s<>-]+$/g, '')).filter(short).map((c) => c[0].toUpperCase() + c.slice(1).toLowerCase()));

/**
 * THE VOICE REPEATS A BALLOON — « La nuit tombe. » over THE NIGHT FALLS: that panel, whatever the rest of the sentence says.
 * Same meaning (over 0.85, or over 0.8 and far above every other line) and no other balloon close to it.
 * Measured on four narrations and two comics: 19 sentences, none wrong. The small model tells nothing here (all its values are alike).
 * `sim`: phrase × line; `ofPhrase` its sentence, `ofLine` its panel. Gives sentence → panel; `which` receives sentence → [phrase, line].
 */
export function repeatsBalloon(sim: ArrayLike<number>[], ofPhrase: number[], ofLine: number[], which?: Map<number, [number, number]>): Map<number, number> {
  const out = new Map<number, number>(), top = new Map<number, number>();
  sim.forEach((row, q) => {
    const v = Array.from(row), n = v.length; if (!n) return;
    let k = 0; for (let j = 1; j < n; j++) if (v[j] > v[k]) k = j;
    // the same words in two panels: nothing says which one
    let next = -1; for (let j = 0; j < n; j++) if (j !== k && v[j] > next) next = v[j];
    const m = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / n) || 1;
    if (v[k] - next < 0.12 || !(v[k] >= 0.85 || (v[k] >= 0.8 && (v[k] - m) / sd >= 4.8)) || v[k] <= (top.get(ofPhrase[q]) ?? 0)) return;
    top.set(ofPhrase[q], v[k]); out.set(ofPhrase[q], ofLine[k]); which?.set(ofPhrase[q], [q, k]);
  });
  return out;
}

/** a sentence whose panel is already known (an AI saw it, or its balloon says the same): the others are placed around it */
const PIN = 1000;

/** the best path through the panels: evidence first, the order of the story when there is little of it */
export function matchMeaning(clues: Clue[], panels: { id: string; page: string }[], known?: Map<number, number>): Assignment[] {
  const N = clues[0]?.sim.length ?? 0, M = panels.length;
  if (!N || !M) return [];
  const ev = together(clues);
  const free = known?.size ? ev.map((r) => r.slice()) : ev;
  known?.forEach((j, i) => { if (ev[i] && j >= 0 && j < M) ev[i][j] += PIN; });
  const span = Math.max(1, M - 1), last = Math.max(1, N - 1);
  const order = [...new Set(panels.map((p) => p.page))], at = panels.map((p) => order.indexOf(p.page));
  // the voice rarely leaps over whole pages; staying on a panel costs nothing (two sentences are often told by one picture)
  const move = (a: number, j: number) => { const d = j - a; return (d > 0 ? (-AHEAD * d) / span : d === 0 ? 0 : -BACK + (FAR * d) / span) - SKIP * Math.max(0, at[j] - at[a] - 1); };
  let score = ev[0].slice();
  const from: Int32Array[] = [];
  for (let i = 1; i < N; i++) {
    const nx = new Float64Array(M), bk = new Int32Array(M);
    for (let j = 0; j < M; j++) {
      let best = -Infinity;
      for (let a = 0; a < M; a++) { const v = score[a] + move(a, j); if (v > best) { best = v; bk[j] = a; } }
      nx[j] = best + ev[i][j] - PLACE * Math.abs(j / span - i / last);
    }
    from.push(bk); score = nx;
  }
  let j = 0;
  for (let k = 1; k < M; k++) if (score[k] > score[j]) j = k;
  const path = new Array<number>(N);
  for (let i = N - 1; i >= 0; i--) { path[i] = j; if (i) j = from[i - 1][j]; }
  return path.map((k, i) => {
    const row = free[i];
    // sure when this page stands out from every other one; the order alone chose it otherwise
    let other = -Infinity;
    for (let q = 0; q < M; q++) if (panels[q].page !== panels[k].page && row[q] > other) other = row[q];
    const gap = Number.isFinite(other) ? row[k] - other : 1;
    // (measured: 9 out of 10 are right with a gap over 1, about 6 out of 10 without one)
    const conf = Math.max(0.35, Math.min(0.9, 0.5 + 0.2 * gap));
    const ranked = [...row.keys()].filter((q) => q !== k).sort((a, b) => row[b] - row[a]);
    // what to offer instead: the best panel of this page, then of the pages that answer best
    const alts: number[] = [], seen = new Set<string>();
    for (const q of ranked) { if (alts.length === 3) break; if (!seen.has(panels[q].page)) { seen.add(panels[q].page); alts.push(q); } }
    return { sentence: i, shotId: panels[k].id, conf: +conf.toFixed(2), alts: alts.map((q) => panels[q].id) };
  });
}

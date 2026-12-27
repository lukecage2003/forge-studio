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

/**
 * going back in the comic, each page jumped over on the way, going forward, and drifting away from the place reached in
 * the story: that last one stops growing at three tenths of the comic, so that a real flashback is still possible
 */
const BACK = 2, FAR = 1.9, SKIP = 0.2, AHEAD = 1.1, PLACE = 6, DRIFT = 0.3;

/** the names a narration says, as it writes them: a capital in the middle of a sentence */
export const namesSaid = (texts: string[]): Set<string> => new Set(texts.flatMap((t) => [...t.matchAll(/(?<=[\p{L},'’]\s)\p{Lu}[\p{L}'’]+/gu)].map((m) => m[0].toLowerCase())));
/** « MARTIN… »: a balloon made of names alone says who is called, not what happens; it would answer every sentence that names them */
export const onlyNames = (balloons: string, names: Set<string>): boolean => {
  const w = (balloons.toLowerCase().match(/[\p{L}'’]+/gu) ?? []).filter((x) => x.length > 1);
  return w.length > 0 && w.every((x) => names.has(x));
};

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

/** seconds one panel may stay for nothing, then what each second more costs: the longer it stays, the surer the next sentence must be to keep it */
const HOLD = 5, WEARY = 0.5;
/** how long a panel has been there is counted in half seconds, up to twelve */
const STEP = 0.5, STEPS = 25;

/**
 * the best path through the panels: evidence first, the order of the story when there is little of it.
 * `secs`: how long each sentence lasts; with it, a panel does not go on for ever because nothing else stands out.
 * Three narrations judged by hand, pictures finally shown, before then after: 43 then 45 right of 59 (longest picture
 * 11.5 s then 5.8 s), 135 then 145 of 225 (33 s then 11 s), 28 and 28 of 29.
 */
export function matchMeaning(clues: Clue[], panels: { id: string; page: string }[], known?: Map<number, number>, secs?: number[]): Assignment[] {
  const N = clues[0]?.sim.length ?? 0, M = panels.length;
  if (!N || !M) return [];
  const ev = together(clues);
  const free = known?.size ? ev.map((r) => r.slice()) : ev;
  known?.forEach((j, i) => { if (ev[i] && j >= 0 && j < M) ev[i][j] += PIN; });
  const span = Math.max(1, M - 1), last = Math.max(1, N - 1);
  const order = [...new Set(panels.map((p) => p.page))], at = panels.map((p) => order.indexOf(p.page));
  // the voice rarely leaps over whole pages; staying on a panel costs nothing while it is short (two sentences are often told by one picture)
  const move = (a: number, j: number) => { const d = j - a; return (d > 0 ? (-AHEAD * d) / span : d === 0 ? 0 : -BACK + (FAR * d) / span) - SKIP * Math.max(0, at[j] - at[a] - 1); };
  const tired = (from: number, to: number) => WEARY * (Math.max(0, to - HOLD) - Math.max(0, from - HOLD));
  // score[panel × time already spent on it]
  const K = secs ? STEPS : 1, long = (i: number) => (secs ? Math.max(STEP, secs[i] ?? 0) : 0), step = (t: number) => Math.min(K - 1, Math.round(t / STEP));
  let score = new Float64Array(M * K).fill(-Infinity);
  for (let j = 0; j < M; j++) score[j * K + step(long(0))] = ev[0][j] - tired(0, long(0));
  const from: Int32Array[] = [];
  for (let i = 1; i < N; i++) {
    const nx = new Float64Array(M * K).fill(-Infinity), bk = new Int32Array(M * K), t = long(i), fresh = step(t);
    const top = new Int32Array(M);
    for (let a = 0; a < M; a++) { let b = a * K; for (let k = b + 1; k < (a + 1) * K; k++) if (score[k] > score[b]) b = k; top[a] = b; }
    for (let j = 0; j < M; j++) {
      const here = ev[i][j] - PLACE * Math.min(DRIFT, Math.abs(j / span - i / last)), into = j * K + fresh;
      for (let a = 0; a < M; a++) {
        if (a === j && secs) continue;
        const v = score[top[a]] + move(a, j) + here - tired(0, t);
        if (v > nx[into]) { nx[into] = v; bk[into] = top[a]; }
      }
      if (secs) for (let k = 0; k < K; k++) {
        const v = score[j * K + k] + here - tired(k * STEP, k * STEP + t), to = j * K + step(k * STEP + t);
        if (v > nx[to]) { nx[to] = v; bk[to] = j * K + k; }
      }
    }
    from.push(bk); score = nx;
  }
  let end = 0;
  for (let k = 1; k < score.length; k++) if (score[k] > score[end]) end = k;
  const path = new Array<number>(N);
  for (let i = N - 1; i >= 0; i--) { path[i] = Math.floor(end / K); if (i) end = from[i - 1][end]; }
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

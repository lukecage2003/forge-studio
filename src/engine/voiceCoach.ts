import type { Cut, Word } from '../types';
import { HOP, type Analysis } from './speech';

/**
 * VOICE COACH — what helps the speaker record a clean voice-over in English (or French):
 * mic check, script prepared for reading aloud, opening line, reading pace, words the
 * transcription misheard (where the accent catches), the best of several takes, breaths
 * softened rather than cut. Pure functions, tested; the studio (RecordModal) shows them.
 */

const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9']/g, '');
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const SMALL = new Set(['the', 'and', 'but', 'for', 'are', 'was', 'his', 'her', 'its', 'with', 'from', 'that', 'this', 'les', 'des', 'une', 'est', 'pas', 'qui', 'que', 'dans', 'pour', 'avec']);
const near = (a: string, b: string) => a === b || (a.length >= 4 && lev(a, b) <= (a.length >= 7 ? 2 : 1));
const NUM: Record<string, string> = { '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten' };

/* ---------------------------------------------------------------- 1. pronunciation */
/** script words the transcription did not hear (fuzzy): where the pronunciation caught, or a word skipped */
export function missedWords(sentence: string, heard: Word[]): string[] {
  const h = heard.map((w) => norm(w.w)).filter(Boolean);
  const out: string[] = [];
  for (const raw of sentence.split(/[\s—–-]+/)) {
    const w = norm(raw);
    if (w.length < 3 || SMALL.has(w) || /^\d+$/.test(w)) continue; // numbers are heard in many spellings
    if (!h.some((x) => near(w, x) || (NUM[w] && x === NUM[w]))) out.push(raw.replace(/[.,!?;:«»"“”()]/g, ''));
  }
  return out;
}

/* ---------------------------------------------------------------- 3. best take */
/** how good a take of a sentence is: share of its words heard, minus hesitations */
export function takeScore(sentence: string, heard: Word[], cuts: Cut[]): number {
  const words = sentence.split(/\s+/).filter((w) => norm(w).length >= 3 && !SMALL.has(norm(w)));
  const cover = words.length ? 1 - missedWords(sentence, heard).length / words.length : 1;
  const stumbles = cuts.filter((c) => c.on && (c.reason === 'filler' || c.reason === 'hesitation' || c.reason === 'retake')).length;
  return +(cover - 0.12 * stumbles).toFixed(3);
}
/** the take kept: the last one (the speaker's intention), unless an earlier one is clearly better */
export function bestTake(scores: number[]): number {
  if (!scores.length) return -1;
  let best = scores.length - 1;
  for (let i = 0; i < scores.length - 1; i++) if (scores[i] >= scores[best] + 0.15) best = i;
  return best;
}

/* ---------------------------------------------------------------- 4. pace */
export function paceWpm(words: number, seconds: number) { return seconds > 0.5 ? Math.round((words / seconds) * 60) : 0; }
/** short vertical videos in English: about 150–185 words per minute (French: 160–200) */
export function paceAdvice(wpm: number, lang: 'fr' | 'en'): { state: 'slow' | 'ok' | 'fast' | 'none'; text: string } {
  if (!wpm) return { state: 'none', text: '' };
  const [lo, hi] = lang === 'en' ? [150, 185] : [160, 200];
  if (wpm < lo) return { state: 'slow', text: `${wpm} mots/min : un peu lent pour TikTok, accélère légèrement` };
  if (wpm > hi + 20) return { state: 'fast', text: `${wpm} mots/min : trop rapide, on décroche ; ralentis` };
  return { state: 'ok', text: `${wpm} mots/min : bon rythme` };
}

/* ---------------------------------------------------------------- 5. breaths */
/**
 * breaths between words: short, soft, noisy sounds (high zero-crossing rate, well under
 * the voice, above the room noise) outside every transcribed word. Softened, never cut:
 * a voice without breaths sounds edited.
 */
export function breathRegions(a: Analysis, words: Word[], from = 0, to = a.duration): { s: number; e: number }[] {
  const out: { s: number; e: number }[] = [];
  const inWord = (t: number) => words.some((w) => t >= w.s - 0.03 && t <= w.e + 0.03);
  let s = -1;
  const f0 = Math.floor(from / HOP), f1 = Math.min(a.db.length, Math.ceil(to / HOP));
  for (let f = f0; f <= f1; f++) {
    const t = f * HOP;
    const breath = f < f1 && a.db[f] > a.floor + 6 && a.db[f] < a.speech - 10 && a.zcr[f] > 0.22 && !inWord(t);
    if (breath && s < 0) s = t;
    else if (!breath && s >= 0) { if (t - s >= 0.12 && t - s <= 0.8) out.push({ s, e: t }); s = -1; }
  }
  return out;
}

/* ---------------------------------------------------------------- 6. mic check */
export interface MicMeasure { floor: number; speech: number; peak: number }
/** levels of a few seconds of the speaker reading: noise of the room, voice, peaks (dBFS) */
export function measureMic(pcm: Float32Array, sr: number): MicMeasure {
  const n = Math.max(1, Math.floor(sr * 0.05)), dbs: number[] = [];
  let peak = 0;
  for (let i = 0; i + n <= pcm.length; i += n) {
    let s = 0;
    for (let k = i; k < i + n; k++) { s += pcm[k] * pcm[k]; peak = Math.max(peak, Math.abs(pcm[k])); }
    dbs.push(10 * Math.log10(s / n + 1e-12));
  }
  dbs.sort((x, y) => x - y);
  const q = (p: number) => dbs[Math.min(dbs.length - 1, Math.floor(p * dbs.length))] ?? -90;
  return { floor: +q(0.1).toFixed(1), speech: +q(0.9).toFixed(1), peak: +(20 * Math.log10(peak + 1e-12)).toFixed(1) };
}
export function micAdvice(m: MicMeasure): { ok: boolean; tips: string[] } {
  const tips: string[] = [];
  if (m.peak > -1) tips.push('Ça sature : baisse le gain du micro ou recule de quelques centimètres.');
  if (m.speech < -32) tips.push('Voix trop faible : rapproche-toi (15 à 20 cm du micro) ou monte le gain.');
  if (m.floor > -50) tips.push('Pièce bruyante : ferme la fenêtre, coupe ventilateur ou clim, éloigne le PC du micro.');
  if (m.speech - m.floor < 22 && m.speech >= -32) tips.push('La voix ressort peu du bruit de fond : rapproche-toi du micro.');
  return { ok: !tips.length, tips };
}

/* ---------------------------------------------------------------- 7. script prepared for the voice */
const syllables = (w: string) => (norm(w).match(/[aeiouy]+/g) ?? []).length;
export interface Prep { long: boolean; seconds: number; split?: [string, string]; hard: string[] }
/** a sentence read aloud: too long for one breath? which words may trip the tongue (names, long words)? */
export function prepSentence(s: string, secPerWord = 0.36): Prep {
  const words = s.split(/\s+/).filter(Boolean);
  const seconds = +(words.length * secPerWord).toFixed(1);
  const long = words.length > 18 || seconds > 6;
  let split: [string, string] | undefined;
  if (long) {
    // the comma (or « and / but / which ») nearest to the middle
    const mid = s.length / 2;
    const cands = [...s.matchAll(/,\s|\s(?:and|but|which|because|et|mais|qui|parce)\s/g)].map((m) => m.index! + (m[0].startsWith(',') ? 1 : 0));
    const at = cands.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
    if (at && at > 8 && at < s.length - 8) split = [s.slice(0, at).trim().replace(/,$/, '.'), s.slice(at).trim().replace(/^\w/, (c) => c.toUpperCase())];
  }
  const hard = [...new Set(words.slice(1).filter((w) => /^\p{Lu}/u.test(w) || syllables(w) >= 4 || norm(w).length >= 12).map((w) => w.replace(/[.,!?;:«»"“”()]/g, '')))].filter((w) => w.length > 2);
  return { long, seconds, split, hard };
}

/* ---------------------------------------------------------------- 9. the opening line */
const WEAK = /^(so|hi|hello|hey|today|in this video|welcome|alright|okay|ok|now|bonjour|salut|aujourd'hui|aujourd’hui|dans cette vidéo|alors|bon)\b/i;
const STRONG = /\?|\b(never|nobody|secret|truth|died|dead|killed|most powerful|strongest|why|how|jamais|personne|secret|vérité|mort|tué|plus puissant|pourquoi|comment)\b/i;
/** the first sentence decides if the viewer stays: under 3 s, the strong information first */
export function hookAdvice(sentences: string[], secPerWord = 0.36): { tips: string[]; better?: number } {
  const first = sentences[0];
  if (!first) return { tips: [] };
  const tips: string[] = [];
  const sec = first.split(/\s+/).length * secPerWord;
  if (sec > 3.2) tips.push(`Première phrase ≈ ${sec.toFixed(1)} s : vise moins de 3 s (coupe-la ou raccourcis-la).`);
  if (WEAK.test(first.trim())) tips.push(`Elle commence par « ${first.match(WEAK)![0]} » : ouvre directement sur l’info forte.`);
  const better = sentences.slice(1, 6).findIndex((s) => STRONG.test(s) && s.split(/\s+/).length <= 14);
  if ((tips.length || !STRONG.test(first)) && better >= 0) tips.push(`Accroche plus forte possible : « ${sentences[better + 1]} »`);
  return { tips, better: better >= 0 ? better + 1 : undefined };
}

/* ---------------------------------------------------------------- open loops and their payoff */
const OPENER = /\?\s*$|\b(but (what|why|how|who)|here'?s (why|how|what)|the reason|nobody (knew|expected|saw)|no one (knew|expected|saw)|what happened next|you'?ll (see|find out|understand)|secret|mystery|stay (till|until) the end|wait (until|for)|mais (pourquoi|comment|qui)|personne ne (savait|s'attendait|voyait)|la raison|le secret|myst[èe]re|vous allez (voir|comprendre)|restez jusqu)/i;
const PAYOFF = /\b(because|the answer|turns out|that'?s why|the truth|in fact|finally|revealed|parce que|la r[ée]ponse|en fait|c'est pour [çc]a|la v[ée]rit[ée]|finalement|r[ée]v[ée]l)/i;
const STOP = new Set('about after again against because before being below between could doesn didn during every having other their there these those through under until where which while would should'.split(' '));
const keysOf = (s: string) => [...new Set(s.split(/[^\p{L}']+/u).filter((w, i) => (w.length >= 5 && !STOP.has(w.toLowerCase())) || (i > 0 && /^\p{Lu}/u.test(w) && w.length >= 3)).map((w) => w.toLowerCase()))];
/**
 * the open loops of a script (a question, « here's why », « nobody knew »…) and whether each is
 * paid off later (a later sentence takes its words back with an answer); the first one's place
 */
export function openLoops(sentences: string[]): { opened: { i: number; text: string }[]; unpaid: { i: number; text: string }[]; first: number | null } {
  const opened: { i: number; text: string }[] = [], unpaid: { i: number; text: string }[] = [];
  sentences.forEach((s, i) => {
    if (!OPENER.test(s)) return;
    opened.push({ i, text: s });
    const keys = keysOf(s);
    const paid = sentences.slice(i + 1).some((t) => { const n = keysOf(t).filter((k) => keys.includes(k)).length; return n >= 2 || (n >= 1 && PAYOFF.test(t)); });
    if (!paid) unpaid.push({ i, text: s });
  });
  return { opened, unpaid, first: opened[0]?.i ?? null };
}
/** advice on the loops: one that is never closed, or none at the start to keep people watching */
export function loopAdvice(sentences: string[]): string[] {
  const L = openLoops(sentences), tips: string[] = [];
  const short = (t: string) => (t.length > 70 ? t.slice(0, 68) + '…' : t);
  for (const u of L.unpaid.filter((u) => u.i < sentences.length - 1).slice(0, 2)) tips.push(`Boucle ouverte jamais refermée : « ${short(u.text)} ». Donne la réponse avant la fin, sinon le spectateur se sent floué.`);
  if (sentences.length >= 8 && (L.first == null || L.first > Math.max(2, sentences.length * 0.2))) tips.push('Aucune question ouverte au début : annonce tôt ce qu’on va découvrir (« Here’s why… », « Nobody knew… ») pour retenir jusqu’au bout.');
  return tips;
}

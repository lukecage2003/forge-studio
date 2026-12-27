import type { Project, Rect, Shot, Subtitle } from '../types';
import { layoutShots, type TimedShot } from './timeline';
import { filmedView, sameness } from './filmed';
import { comicNames } from './lexicon';
import { narration, narrationWords } from './narration';

/**
 * POLISH — editorial checks of a finished edit, each with a fix the user
 * applies (qc.ts shows them): the opening shot, panels shown again and again,
 * names misspelled in the subtitles; plus the timing of balloons on the voice
 * and a short version of a long video. Pure functions (tested).
 */

const area = (s: Shot) => s.rect.w * s.rect.h;

/** the strongest opening: a full-page splash, else the biggest story panel of the first half */
export function hookCandidate(p: Project): Shot | null {
  const timed = layoutShots(p).filter((t) => t.shot.pageId && !t.shot.diagram);
  if (timed.length < 3) return null;
  const page = (s: Shot) => p.pages.find((x) => x.id === s.pageId);
  const pool = timed.slice(0, Math.ceil(timed.length / 2)).map((t) => t.shot).filter((s) => !page(s)?.skip && page(s)?.kind !== 'cover');
  const splash = pool.find((s) => page(s)?.kind === 'splash' || s.zone === 'splash');
  const best = splash ?? [...pool].sort((a, b) => area(b) - area(a))[0];
  if (!best || best.id === timed[0].shot.id) return null;
  // worth it only when clearly stronger than the current opening (1.6× the drawing)
  return splash || area(best) > 1.6 * area(timed[0].shot) ? best : null;
}
/** the edit with that panel opening the video (the user's own first shot is never moved: auto shots only) */
export function openWith(p: Project, id: string): Project {
  const i = p.shots.findIndex((s) => s.id === id);
  if (i <= 0) return p;
  const shots = [...p.shots];
  const [s] = shots.splice(i, 1);
  shots.unshift({ ...s, transition: 'cut', why: `${s.why ? s.why + ' · ' : ''}ouverture : la case la plus forte d’abord` });
  return { ...p, shots };
}

/** the same picture shown more than twice, twice in a row, or back within eight seconds: what is on screen counts, not the page behind it */
export function repeatedPanels(p: Project): { key: string; shots: string[]; times: number[] }[] {
  const timed = layoutShots(p).filter((t) => t.shot.pageId && !t.shot.diagram), groups: { page: string; view: Rect; t: TimedShot[]; idx: number[] }[] = [];
  timed.forEach((t, i) => {
    const view = filmedView(p, t.shot), g = groups.find((x) => x.page === t.shot.pageId && sameness(x.view, view) > 0.6);
    if (g) { g.t.push(t); g.idx.push(i); } else groups.push({ page: t.shot.pageId!, view, t: [t], idx: [i] });
  });
  return groups.filter((g) => g.t.length > 2 || g.idx.some((x, k) => k > 0 && (x === g.idx[k - 1] + 1 || g.t[k].start - g.t[k - 1].end < 8)))
    .map((g) => ({ key: `${g.page}:${Math.round(g.view.x)}:${Math.round(g.view.y)}`, shots: g.t.map((t) => t.shot.id), times: g.t.map((t) => t.start) }));
}

/* ---------------------------------------------------------------- names in the subtitles */
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** words of the subtitles that are a known name misspelled (« Galactos » → « Galactus »); names from the script and the panels */
export function nameFixes(p: Project): { from: string; to: string; n: number }[] {
  // known names, plus capitalised words the script repeats (a name opening its sentences is still a name)
  const counts = new Map<string, number>();
  for (const m of (p.script ?? '').matchAll(/\b(\p{Lu}[\p{L}’'-]{4,})/gu)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  const repeated = [...counts.entries()].filter(([, n]) => n >= 2).map(([w]) => w);
  const names = [...new Set([...comicNames(p).filter((n) => n.strong).flatMap((n) => n.name.split(/\s+/)), ...repeated])].filter((w) => w.length >= 4);
  const known = new Set(names.map(fold));
  const out = new Map<string, { to: string; n: number }>();
  for (const s of p.subtitles) for (const w of s.text.split(/[\s,.!?;:«»"()]+/)) {
    if (w.length < 4 || known.has(fold(w))) continue;
    const hit = names.find((n) => { const d = lev(fold(w), fold(n)); return d > 0 && d <= (n.length >= 7 ? 2 : 1) && fold(w)[0] === fold(n)[0]; });
    if (hit) { const o = out.get(w) ?? { to: hit, n: 0 }; o.n++; out.set(w, o); }
  }
  return [...out.entries()].map(([from, v]) => ({ from, to: v.to, n: v.n }));
}
export function applyNameFixes(subs: Subtitle[], fixes: { from: string; to: string }[]): Subtitle[] {
  if (!fixes.length) return subs;
  const re = new RegExp(`(^|[^\\p{L}])(${fixes.map((f) => f.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}])`, 'gu');
  const to = new Map(fixes.map((f) => [f.from, f.to]));
  const fix = (t: string) => t.replace(re, (_, a: string, w: string) => a + (to.get(w) ?? w));
  return subs.map((s) => ({ ...s, text: fix(s.text), words: s.words.map((x) => ({ ...x, w: fix(x.w) })) }));
}

/* ---------------------------------------------------------------- balloons on the voice */
const timesCache = new WeakMap<Project, Map<string, number[] | null>>();
/**
 * when each balloon of a shot appears (seconds into the shot): on the words the
 * voice says during the shot, spread over them, instead of a fixed rhythm; null
 * when nothing is said over the shot (the fixed rhythm then applies)
 */
export function balloonTimes(p: Project, shotId: string, start: number, dur: number, n: number): number[] | null {
  let c = timesCache.get(p);
  if (!c) { c = new Map(); timesCache.set(p, c); }
  const k = `${shotId}:${start.toFixed(2)}:${n}`;
  if (c.has(k)) return c.get(k)!;
  let words: { s: number }[] = [];
  try { words = narrationWords(p).filter((w) => w.s >= start - 0.05 && w.s < start + dur - 0.2); } catch { words = []; }
  const r = words.length >= n && n > 0 ? Array.from({ length: n }, (_, i) => Math.max(0.05, words[Math.floor((i * words.length) / n)].s - start - 0.08)) : null;
  c.set(k, r);
  return r;
}

/* ---------------------------------------------------------------- several shorts */
/** a sentence that leans on the one before it: nobody who arrives there knows who or what it speaks of */
const LEANS = /^(et|mais|sauf|alors|donc|puis|ensuite|parce|pourtant|du coup|voila|evidemment|lui|elle|il|elles|ils|leur|leurs|son|sa|ses|ce|cet|cette|ces|c'est|ca|cela|celui|celle|and|but|so|then|he|she|they|it|his|her|their|this|that|these|because)\b/;
/** it speaks of someone or something said before, further on in the sentence */
const POINTS_BACK = /\b(sur|avec|devant|contre|pour|chez|derriere) (elle|lui|eux|elles)\b|\bd'en\b|\bl'autre\b|\b(with|against|behind|on|for) (him|her|them)\b/;
/** a sentence that only announces the next one */
const ANNOUNCES = /(:|,|^(regarde|attends|ecoute|look|wait|listen)\b.{0,60}|^(et )?c'est (la|ici) qu.*)$/;
const STRONG = /\b(never|nobody|secrets?|truth|kill\w*|die[sd]?|dead|death|destroy\w*|strongest|betray\w*|billions?|millions?|jamais|personne|verites?|tuer?|tues?|tuee?s?|mort\w*|meur\w*|mourir|detrui\w*|dispar\w*|trahi\w*|explose\w*|milliards?|plus puissants?)\b/;

/** the name of a Short: the question or the strongest sentence of its passage, short enough for a title */
export function clipTitle(p: Project, c: { s: number; e: number }): string | null {
  const l = narration(p).sentences.filter((q) => q.s >= c.s - 0.05 && q.e <= c.e + 0.05).map((q) => q.text.replace(/\s+/g, ' ').trim()).filter((t) => t.length >= 14 && t.length <= 80), v = (t: string) => { const f = fold(t).replace(/’/g, "'"); return (/\?$/.test(t) ? 2 : 0) + (STRONG.test(f) ? 1.5 : 0) + (LEANS.test(f) || POINTS_BACK.test(f) ? -2 : 0) - Math.abs(t.length - 42) / 60; };
  const best = [...l].sort((a, b) => v(b) - v(a))[0]; return best ? best.replace(/[.…]+$/, '') : null;
}
/**
 * a long video cut into n Shorts that stand alone: n runs of whole sentences, never overlapping. A Short has to be
 * understood by someone who has seen nothing else: it opens on a sentence that leans on no other (« Elle marche… »,
 * « Sauf que… » do), where the voice took its breath, and ends on a finished thought, with strong sentences between.
 */
export function shortClips(p: Project, n = 3, target = 45): { s: number; e: number; why: string }[] {
  const words = narrationWords(p);
  if (!words.length) return [];
  const sents: { s: number; e: number; text: string }[] = [];
  let cur: { s: number; e: number; text: string } | null = null;
  for (const w of words) { if (!cur) cur = { s: w.s, e: w.e, text: '' }; cur.text += (cur.text ? ' ' : '') + w.w; cur.e = w.e; if (/[.!?…]$/.test(w.w)) { sents.push(cur); cur = null; } }
  if (cur) sents.push(cur);
  const names = comicNames(p).filter((x) => x.strong).map((x) => fold(x.name)), plain = sents.map((s) => fold(s.text).replace(/’/g, "'"));
  const named = plain.map((t) => names.some((x) => t.includes(x))), strong = plain.map((t) => STRONG.test(t));
  const score = sents.map((s, i) => (/[?!]$/.test(s.text) ? 2 : 0) + (named[i] ? 2 : 0) + (strong[i] ? 2 : 0));
  // the voice breathes longer between two thoughts than between two sentences
  const gap = sents.map((s, i) => (i ? s.s - sents[i - 1].e : 9)), usual = [...gap].sort((x, y) => x - y)[Math.floor(gap.length / 2)], breath = (i: number) => (i >= sents.length ? 1 : Math.max(-1, Math.min(1, (gap[i] - usual) / 0.4)));
  // « le roi crie : Halte ! | Reculez ! » : the second one is still the character's line
  const quoted = sents.map((s, i) => i > 0 && s.text.split(' ').length <= 6 && /:\s\S+(\s\S+){0,5}$/.test(sents[i - 1].text));
  const alone = plain.map((t, i) => !i || (!LEANS.test(t) && !quoted[i] && !POINTS_BACK.test(t)));
  const first = plain.map((t, i) => (alone[i] ? 2 : LEANS.test(t) || quoted[i] ? -5 : -1) + (named[i] ? 2 : 0) + (strong[i] ? 1.5 : 0) + (/[?!]$/.test(sents[i].text) ? 1.5 : 0) + breath(i));
  const last = plain.map((t, i) => (ANNOUNCES.test(t) ? -5 : 0) + (strong[i] ? 1.5 : 0) + (/[?!]$/.test(sents[i].text) ? 1 : 0) + (sents[i].text.split(' ').length <= 10 ? 1 : 0) + 1.5 * breath(i + 1) + (i + 1 >= sents.length || (!LEANS.test(plain[i + 1]) && !quoted[i + 1]) ? 1.5 : 0) - (quoted[i + 1] ? 4 : 0));
  const windows: { a: number; b: number; s: number; e: number; v: number }[] = [];
  for (let a = 0; a < sents.length; a++) {
    let v = 0;
    for (let b = a; b < sents.length && sents[b].e - sents[a].s <= target; b++) {
      v += score[b];
      const d = sents[b].e - sents[a].s;
      if (b > a && d >= Math.min(20, target * 0.5)) windows.push({ a, b, s: sents[a].s, e: sents[b].e, v: v / Math.sqrt(b - a + 1) + first[a] + last[b] + (2.5 * d) / target });
    }
  }
  const out: typeof windows = [];
  for (const w of windows.sort((x, y) => y.v - x.v || x.a - y.a)) {
    if (out.some((o) => w.a <= o.b && w.b >= o.a)) continue;
    out.push(w);
    if (out.length >= n) break;
  }
  const say = (i: number) => sents[i].text.split(' ').slice(0, 6).join(' ').replace(/[.,:;]$/, '');
  return out.map((w, k) => ({ s: Math.max(0, w.s - 0.1), e: w.e + 0.2, why: `Short ${k + 1} : commence sur « ${say(w.a)}… »${alone[w.a] ? ', une phrase qui se comprend seule' : ''}` }));
}

/* ---------------------------------------------------------------- short version */
/**
 * the passages of a long video worth a Short (≤ target seconds): the hook (first
 * sentence), sentences naming characters, the revelation and the conclusion of
 * the creative director, in their order; returns time ranges of the timeline
 */
export function shortRanges(p: Project, target = 45): { s: number; e: number; why: string }[] {
  const words = narrationWords(p);
  if (!words.length) return [];
  // sentences from the voice's words
  const sents: { s: number; e: number; text: string }[] = [];
  let cur: { s: number; e: number; text: string } | null = null;
  for (const w of words) {
    if (!cur) cur = { s: w.s, e: w.e, text: '' };
    cur.text += (cur.text ? ' ' : '') + w.w; cur.e = w.e;
    if (/[.!?…]$/.test(w.w)) { sents.push(cur); cur = null; }
  }
  if (cur) sents.push(cur);
  const names = comicNames(p).filter((n) => n.strong).map((n) => fold(n.name));
  const seq = p.direction?.sequences ?? [];
  const inSeq = (t: number, types: string[]) => seq.some((q) => types.includes(q.type) && t >= q.start - 0.5 && t <= q.start + 0.5 + (q.to - q.from) * 3);
  const scored = sents.map((s, i) => ({ ...s, i,
    score: (i === 0 ? 10 : 0) + (inSeq(s.s, ['revelation']) ? 6 : 0) + (inSeq(s.s, ['conclusion']) || i === sents.length - 1 ? 4 : 0) + (names.some((n) => fold(s.text).includes(n)) ? 3 : 0) + (/[!?]$/.test(s.text) ? 1 : 0),
  }));
  const keep: typeof scored = [];
  let total = 0;
  for (const s of [...scored].sort((a, b) => b.score - a.score || a.i - b.i)) {
    const d = s.e - s.s + 0.25;
    if (total + d > target) continue;
    keep.push(s); total += d;
  }
  return keep.sort((a, b) => a.i - b.i).map((s) => ({ s: Math.max(0, s.s - 0.1), e: s.e + 0.15, why: s.i === 0 ? 'accroche' : s.score >= 6 ? 'révélation' : s.score >= 4 ? 'conclusion' : 'personnage nommé' }));
}

/* ---------------------------------------------------------------- spelling against the script */
/**
 * words of the subtitles that are a word of the script misheard (« Wakandaa », « Galactis »): the
 * script is the reference spelling (offline, no dictionary needed); long words only, one letter or
 * two off, same first letter
 */
export function scriptFixes(p: Project): { from: string; to: string; n: number }[] {
  const vocab = new Map<string, string>();
  for (const w of (p.script ?? '').split(/[\s,.!?;:«»"“”()—–-]+/)) if (w.length >= 5) vocab.set(fold(w), w);
  if (!vocab.size) return [];
  const out = new Map<string, { to: string; n: number }>();
  for (const s of p.subtitles) for (const w of s.text.split(/[\s,.!?;:«»"“”()]+/)) {
    if (w.length < 5 || vocab.has(fold(w))) continue;
    let best: string | null = null, bd = 9;
    for (const [k, orig] of vocab) { if (k[0] !== fold(w)[0] || Math.abs(k.length - w.length) > 2) continue; const d = lev(fold(w), k); if (d < bd) { bd = d; best = orig; } }
    if (best && bd <= (w.length >= 8 ? 2 : 1)) { const o = out.get(w) ?? { to: best, n: 0 }; o.n++; out.set(w, o); }
  }
  return [...out.entries()].map(([from, v]) => ({ from, to: v.to, n: v.n }));
}

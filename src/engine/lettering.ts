/**
 * « Lettreur » subtitles: the voice-over is lettered like the narrative
 * caption box of a comic, not like an automatic subtitle.
 *
 * - a whole phrase at a time (never word by word), cut where the voice breathes;
 * - uppercase comic lettering, stressed words in bold italic (the letterer's
 *   convention), never a colour pop;
 * - a flat caption-yellow box, wobbly ink border, hard offset ink shadow
 *   (the "Encre" look of Forge: no blur, no glow, no gradient, no rounded card);
 * - placed like a letterer would: top left first, away from balloons, faces
 *   and the lit balloon, and outside the TikTok / Shorts buttons.
 *
 * Pure functions (phrasing, stress, line breaking, placement) are tested in
 * tests/lettering.test.ts; `drawLetterBox` does the drawing.
 */
import type { Subtitle } from '../types';
import { inkBox, INK, CAPTION, LETTER } from './ink';
import { keyToken } from './scriptIntel';

type Ctx = CanvasRenderingContext2D;
export interface Rect { x: number; y: number; w: number; h: number }

export interface PhraseWord { w: string; s: number; e: number }
export interface Phrase { s: number; e: number; text: string; words: PhraseWord[] }

/* ------------------------------------------------------------- phrasing */

/**
 * Subtitles merged into phrases: one sentence per caption; a sentence longer
 * than 9 words or 3.8 s is cut where the voice breathes (a comma, a pause),
 * as near its middle as possible, never inside a name, never leaving one word.
 * Every word keeps its own timing; no word is ever changed.
 */
export function phrasesOf(subs: Subtitle[]): Phrase[] {
  const words: PhraseWord[] = [];
  for (const s of subs) {
    if (s.words?.length) for (const w of s.words) words.push({ w: w.w, s: w.s, e: w.e });
    else {
      // no word timings: spread the subtitle's words evenly over its time
      const ws = s.text.split(/\s+/).filter(Boolean), d = (s.e - s.s) / Math.max(1, ws.length);
      ws.forEach((w, i) => words.push({ w, s: s.s + i * d, e: s.s + (i + 1) * d }));
    }
  }
  // 1. sentences (or a long pause): a caption never runs across them
  const sentences: PhraseWord[][] = [];
  let cur: PhraseWord[] = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && w.s - prev.e > 0.7) { sentences.push(cur); cur = []; }
    cur.push(w);
    if (/[.!?…]["”’)]?$/.test(w.w)) { sentences.push(cur); cur = []; }
  }
  if (cur.length) sentences.push(cur);
  // 2. a sentence too long for one caption is cut where the voice breathes, as near the middle as possible
  const MAX_W = 9, MAX_S = 3.8;
  const split = (ws: PhraseWord[]): PhraseWord[][] => {
    if (ws.length <= MAX_W && ws[ws.length - 1].e - ws[0].s <= MAX_S) return [ws];
    let best = -1, bc = Infinity;
    for (let k = 2; k <= ws.length - 2; k++) {
      const mid = Math.abs(k - ws.length / 2) / ws.length;
      const comma = /[,;:—–]["”’)]?$/.test(ws[k - 1].w) ? -0.35 : 0;
      const pause = -Math.min(0.3, Math.max(0, ws[k].s - ws[k - 1].e)) ;
      // never split a name (« Captain | Marvel »)
      const name = /^[A-ZÀ-Ý]/.test(ws[k].w) && /^[A-ZÀ-Ý]/.test(ws[k - 1].w) && !/[,;:.]$/.test(ws[k - 1].w) ? 1 : 0;
      const c = mid + comma + pause + name;
      if (c < bc) { bc = c; best = k; }
    }
    if (best < 0) return [ws];
    return [...split(ws.slice(0, best)), ...split(ws.slice(best))];
  };
  const out: Phrase[] = [];
  for (const sen of sentences) for (const ws of split(sen)) out.push({ s: ws[0].s, e: ws[ws.length - 1].e, text: ws.map((x) => x.w).join(' '), words: ws });
  return out;
}

/** the phrase on screen at time t: it comes 0.08 s before its first word and stays 0.25 s after its last (never over the next one) */
export function phraseAt(ph: Phrase[], t: number): { p: Phrase; i: number; t0: number; t1: number } | null {
  for (let i = 0; i < ph.length; i++) {
    const t0 = ph[i].s - 0.08, t1 = Math.min(ph[i].e + 0.25, ph[i + 1] ? ph[i + 1].s - 0.08 : Infinity);
    if (t >= t0 && t < t1) return { p: ph[i], i, t0, t1 };
  }
  return null;
}

/* ------------------------------------------------------------ the stress */

/** words a narrator leans on */
export const STRESS = new Set(('never nobody nothing everything everyone always only first last ever all no none every ' +
  'biggest greatest worst best most least strongest deadliest impossible insane crazy forever changed died dies killed ' +
  'billions millions thousands hundreds entire whole truly real secret true ' +
  'jamais personne rien tout tous toujours seul seule premier dernier impossible fou folle changé mort tué milliards millions vrai secret').split(/\s+/));

const SMALL = new Set(('a an the of to in on at by for and or but is was are were be been it its this that these those he she they we you i his her their our your my ' +
  'le la les un une des de du et ou mais est était sont il elle ils elles on nous vous je son sa ses leur leurs mon ma mes ce cette ces à au aux en dans par pour sur').split(/\s+/));

export interface LetterWord { w: string; em: boolean }

/**
 * Which words are lettered in bold italic. `keys` are the subtitle keywords
 * (names, figures); `forced` comes from the user or the optional AI pass and
 * wins when given. Names stay whole (« Black Panther », never « Black »),
 * at most 2 stressed units per phrase and never more than 40 % of its words.
 */
export function stressWords(text: string, keys: Set<string>, forced?: string[]): LetterWord[] {
  const ws = text.split(/\s+/).filter(Boolean);
  const tok = ws.map((w) => keyToken(w));
  // units: runs of capitalised words (not the first word of a sentence alone) are one name
  const units: number[][] = [];
  for (let i = 0; i < ws.length; i++) {
    const cap = (k: number) => /^[A-ZÀ-Ý][\p{L}'’-]*/u.test(ws[k].replace(/^["“‘(]/, '')) && !SMALL.has(tok[k]);
    if (cap(i) && i + 1 < ws.length && cap(i + 1) && !/[.,!?;:]$/.test(ws[i])) {
      const u = [i]; while (i + 1 < ws.length && cap(i + 1) && !/[.,!?;:]$/.test(ws[i])) u.push(++i);
      units.push(u);
    } else units.push([i]);
  }
  // a list of names (« Black Panther, Captain Marvel, Blue Marvel ») is read flat: no name is stressed over the others
  const isName = (u: number[]) => u.some((k) => keys.has(tok[k])) && u.every((k) => /^[A-ZÀ-Ý]/.test(ws[k].replace(/^["“‘(]/, '')));
  const names = units.filter((u) => isName(u) && !(u.length === 1 && u[0] === 0 && !keys.has(tok[0]))).length;
  const score = (u: number[]) => {
    if (forced?.length) return u.some((k) => forced.some((f) => keyToken(f) === tok[k])) ? 10 : 0;
    let s = 0;
    for (const k of u) {
      const t = tok[k];
      if (!t || SMALL.has(t)) continue;
      if (/\d/.test(t)) s = Math.max(s, 5);
      else if (STRESS.has(t)) s = Math.max(s, 4);
      else if (keys.has(t) && (names < 2 || !isName(u))) s = Math.max(s, u.length > 1 ? 3.5 : 3);
    }
    return s;
  };
  const scored = units.map((u, i) => ({ u, i, s: score(u) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  const cap = Math.max(1, Math.floor(ws.length * 0.4));
  const em = new Set<number>();
  let n = 0;
  for (const x of scored) {
    if (n >= 2 || em.size + x.u.length > cap) continue;
    x.u.forEach((k) => em.add(k)); n++;
  }
  return ws.map((w, i) => ({ w, em: em.has(i) }));
}

/* ------------------------------------------------------- line breaking */

/**
 * Balanced lines: of every way to break the words into at most `maxLines`
 * lines no wider than `maxW`, the one whose lines are the most even
 * (a letterer balances a caption, he never leaves one word on the last line).
 */
export function breakLines(words: LetterWord[], width: (w: LetterWord) => number, space: number, maxW: number, maxLines = 3): LetterWord[][] {
  const n = words.length;
  if (!n) return [];
  const wd = words.map(width);
  const lineW = (a: number, b: number) => { let s = 0; for (let k = a; k < b; k++) s += wd[k] + (k > a ? space : 0); return s; };
  let best: { lines: number[][]; cost: number } | null = null;
  const rec = (start: number, acc: number[][]) => {
    if (start === n) {
      const ws = acc.map(([a, b]) => lineW(a, b)), mx = Math.max(...ws);
      // evenness, a slight preference for fewer lines, and a short last line costs more
      const cost = ws.reduce((c, w) => c + (mx - w) ** 2, 0) + acc.length * maxW * maxW * 0.02 + (acc.length > 1 && acc[acc.length - 1][1] - acc[acc.length - 1][0] === 1 ? maxW * maxW * 0.3 : 0);
      if (!best || cost < best.cost) best = { lines: acc.map((x) => [...x]), cost };
      return;
    }
    if (acc.length >= maxLines) return;
    for (let end = start + 1; end <= n; end++) {
      if (lineW(start, end) > maxW && end > start + 1) break;
      acc.push([start, end]); rec(end, acc); acc.pop();
    }
  };
  rec(0, []);
  if (!best) return [words];
  return (best as { lines: number[][] }).lines.map(([a, b]) => words.slice(a, b));
}

/* ------------------------------------------------------------ placement */

export type Spot = 'tl' | 'tr' | 'bl' | 'br' | 'ml' | 'mr';

/** where a box of w×h can go in a W×H frame, for each spot (inside a margin; vertical videos keep clear of the app's buttons) */
export function spotRect(spot: Spot, w: number, h: number, W: number, H: number): Rect {
  const vertical = H > W, m = W * 0.06;
  const top = vertical ? H * 0.11 : H * 0.07, bottom = vertical ? H * 0.74 : H * 0.9;
  const left = m, right = W - m - w - (vertical ? W * 0.1 : 0); // the right edge of TikTok / Shorts holds the buttons
  const y = spot[0] === 't' ? top : spot[0] === 'b' ? bottom - h : (top + bottom) / 2 - h / 2;
  return { x: spot[1] === 'l' ? left : Math.max(left, right), y, w, h };
}

const area = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * The spot a letterer would choose: the least covered by what must stay
 * readable (balloons, lettering, faces counted 3×), top left winning ties,
 * the previous phrase's spot kept when it is still free (no ping-pong).
 */
export function pickSpot(w: number, h: number, W: number, H: number, obstacles: Rect[], faces: Rect[], prefer?: Spot | null, keep?: Spot | null): Spot {
  const order: Spot[] = ['tl', 'bl', 'tr', 'ml', 'br', 'mr'];
  const cost = (s: Spot) => {
    const r = spotRect(s, w, h, W, H);
    return obstacles.reduce((a, o) => a + area(r, o), 0) + faces.reduce((a, f) => a + area(r, f) * 3, 0);
  };
  const free = (s: Spot) => cost(s) < w * h * 0.04;
  if (prefer && free(prefer)) return prefer;
  if (keep && free(keep)) return keep;
  let best: Spot = 'tl', bc = Infinity;
  order.forEach((s, i) => { const c = cost(s) + i * w * h * 0.01; if (c < bc) { bc = c; best = s; } });
  return best;
}

/* -------------------------------------------------------------- drawing */

export interface LetterLayout { lines: LetterWord[][]; fs: number; w: number; h: number; pad: number; lh: number }

/** measure and break a phrase for a frame W×H (font size from the frame, box at most 78 % wide) */
export function layoutPhrase(ctx: Ctx, words: LetterWord[], W: number, H: number, size = 1): LetterLayout {
  const fs = Math.round(Math.min(W, H) * (H > W ? 0.05 : 0.04) * size);
  const font = (em: boolean) => `${em ? 'italic ' : ''}700 ${fs}px ${LETTER}`;
  const width = (x: LetterWord) => { ctx.font = font(x.em); return ctx.measureText(x.w.toUpperCase()).width + (x.em ? fs * 0.08 : 0); };
  ctx.font = font(false);
  const space = ctx.measureText(' ').width;
  const pad = fs * 0.55, lh = fs * 1.16;
  const maxW = (H > W ? W * 0.78 : W * 0.5) - pad * 2;
  const lines = breakLines(words, width, space, maxW, 3);
  const w = Math.max(...lines.map((l) => l.reduce((a, x, i) => a + width(x) + (i ? space : 0), 0))) + pad * 2;
  const h = lines.length * lh + pad * 2 - fs * 0.16;
  return { lines, fs, w, h, pad, lh };
}

/** the caption box itself, at x,y; `a` 0..1 is the entrance (a quick stamp, no slide, no blur) */
export function drawLetterBox(ctx: Ctx, L: LetterLayout, x: number, y: number, a: number, seed: number, fill = CAPTION) {
  if (a <= 0) return;
  const { fs, w, h, pad, lh } = L;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, a * 2.2);
  ctx.translate(x + w / 2, y + h / 2);
  const s = 1 + (1 - Math.min(1, a)) * 0.05;
  ctx.scale(s, s);
  ctx.rotate(-0.006 + ((seed % 7) - 3) * 0.0012);
  ctx.translate(-w / 2, -h / 2);
  inkBox(ctx, 0, 0, w, h, { fill, lw: Math.max(2.5, fs * 0.085), shadow: INK, shadowOff: fs * 0.16, seed, amp: fs * 0.03 });
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 ${fs}px ${LETTER}`;
  const space = ctx.measureText(' ').width;
  L.lines.forEach((line, li) => {
    let cx = pad;
    const by = pad + lh * li + fs * 0.86;
    line.forEach((x, i) => {
      if (i) cx += space;
      const t = x.w.toUpperCase();
      ctx.font = `${x.em ? 'italic ' : ''}700 ${fs}px ${LETTER}`;
      if (x.em) {
        // bold italic, inked a hair heavier (a letterer's stressed word)
        ctx.lineWidth = fs * 0.035; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
        ctx.strokeText(t, cx, by);
      }
      ctx.fillText(t, cx, by);
      cx += ctx.measureText(t).width + (x.em ? fs * 0.08 : 0);
    });
  });
  ctx.restore();
}

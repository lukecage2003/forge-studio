/**
 * « Simple » subtitles: short chunks of the voice, white bold type with a black outline,
 * the spoken word in the accent colour, always at the same height. No box, no bounce.
 * The words are the transcript's words, never changed; only where a chunk ends is chosen.
 */
import type { Subtitle } from '../types';
import type { PhraseWord } from './lettering';
import { nameColors, type CharColors } from './charColors';

export interface Chunk { s: number; e: number; words: PhraseWord[] }

// short enough to read at a glance; a chunk may stretch to the hard limit rather than end on « de », « the », « ne »…
const MAX_WORDS = 5, MAX_CHARS = 28, HARD_WORDS = 7, HARD_CHARS = 36;

/** a phrase cut into chunks short enough to read at a glance, cut at a comma or a pause, never leaving one word alone */
function cut(ws: PhraseWord[]): PhraseWord[][] {
  const len = (a: PhraseWord[]) => a.reduce((n, w) => n + w.w.length + 1, -1);
  if (ws.length <= MAX_WORDS && len(ws) <= MAX_CHARS) return [ws];
  let best = -1, bc = Infinity;
  for (let k = 2; k <= ws.length - 2; k++) {
    const mid = Math.abs(k - ws.length / 2) / ws.length;
    const comma = /[,;:—–]["”’)]?$/.test(ws[k - 1].w) ? -0.4 : 0;
    const pause = -Math.min(0.3, Math.max(0, ws[k].s - ws[k - 1].e));
    // never split a name (« Captain | Marvel ») nor a short function word from what follows
    const name = /^[A-ZÀ-Ý]/.test(ws[k].w) && /^[A-ZÀ-Ý]/.test(ws[k - 1].w) && !/[,;:.]$/.test(ws[k - 1].w) ? 1 : 0;
    const glue = /^(the|a|an|of|to|in|on|at|for|and|but|or|his|her|its|their|my|your|not|le|la|les|un|une|des|de|du|et|à|au|aux|ne|n’|n'|que|qu’|qu'|qui|se|ce|cette|sa|son|ses|leur|leurs|mon|ma|mes|ont|est|sont|était|avait|pour|par|dans|sur|en|y|quelque|très|plus|so|very|more|most)$/i.test(ws[k - 1].w) || /[’']$/.test(ws[k - 1].w) ? 0.9 : 0;
    const c = mid + comma + pause + name + glue;
    if (c < bc) { bc = c; best = k; }
  }
  if (best < 0 || (bc >= 0.8 && ws.length <= HARD_WORDS && len(ws) <= HARD_CHARS)) return [ws];
  return [...cut(ws.slice(0, best)), ...cut(ws.slice(best))];
}

const memo = new WeakMap<Subtitle[], Chunk[]>();

export function chunksOf(subs: Subtitle[]): Chunk[] {
  const hit = memo.get(subs);
  if (hit) return hit;
  const words: PhraseWord[] = [];
  for (const s of subs) {
    if (s.words?.length) for (const w of s.words) words.push({ w: w.w, s: w.s, e: w.e });
    else { const ws = s.text.split(/\s+/).filter(Boolean), d = (s.e - s.s) / Math.max(1, ws.length); ws.forEach((w, i) => words.push({ w, s: s.s + i * d, e: s.s + (i + 1) * d })); }
  }
  // sentences (or a long pause) first: a chunk never runs across them
  const sentences: PhraseWord[][] = [];
  let cur: PhraseWord[] = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && w.s - prev.e > 0.7) { sentences.push(cur); cur = []; }
    cur.push(w);
    if (/[.!?…]["”’)»]?$/.test(w.w)) { sentences.push(cur); cur = []; }
  }
  if (cur.length) sentences.push(cur);
  const out: Chunk[] = [];
  for (const sen of sentences) for (const ws of cut(sen)) out.push({ s: ws[0].s, e: ws[ws.length - 1].e, words: ws });
  memo.set(subs, out);
  return out;
}

/** the chunk on screen at t: it comes with its first word and stays until the next one (at most 0.4 s after its last word) */
export function chunkAt(ch: Chunk[], t: number): { c: Chunk; t0: number; t1: number } | null {
  for (let i = 0; i < ch.length; i++) {
    const next = ch[i + 1];
    const t0 = ch[i].s - 0.05, t1 = Math.min(ch[i].e + 0.4, next ? next.s - 0.05 : Infinity);
    if (t >= t0 && t < t1) return { c: ch[i], t0, t1 };
  }
  return null;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** two balanced lines at most, centred on y (a fraction of H) */
export function drawSimple(ctx: Ctx, W: number, H: number, c: Chunk, t: number, y: number, size: number, font: string, hi: string | null, cc?: CharColors) {
  // a character's name keeps its own colour (Hulk in green), spoken or not
  const nc = cc ? nameColors(c.words.map((w) => w.w), cc) : [];
  const fs = Math.min(W, H) * 0.064 * size;
  ctx.save();
  ctx.font = `800 ${fs}px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const space = ctx.measureText(' ').width;
  const ws = c.words.map((w, i) => ({ ...w, wd: ctx.measureText(w.w).width, col: nc[i] }));
  const total = ws.reduce((n, w) => n + w.wd, 0) + space * (ws.length - 1);
  // one line when it fits, else the most balanced break
  // vertical: clear of the TikTok / Reels buttons on the right (text centred in the middle 74 %)
  const vertical = H > W, maxW = W * (vertical ? 0.74 : 0.84);
  let lines = [ws];
  if (total > maxW && ws.length > 1) {
    let best = 1, bd = Infinity;
    for (let k = 1; k < ws.length; k++) {
      const a = ws.slice(0, k).reduce((n, w) => n + w.wd, 0), b = total - a - space * ws.length;
      if (Math.abs(a - b) < bd) { bd = Math.abs(a - b); best = k; }
    }
    lines = [ws.slice(0, best), ws.slice(best)];
  }
  const lh = fs * 1.18;
  // vertical: never in the bottom band where TikTok and Instagram print the caption and the account name
  const cy = Math.min(vertical ? H * 0.74 - (lh * (lines.length - 1)) / 2 : H - lh * lines.length, Math.max(lh, y * H));
  // a short fade only, so the chunk never jumps
  ctx.globalAlpha = Math.min(1, Math.max(0, (t - (c.s - 0.05)) / 0.06));
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  lines.forEach((ln, li) => {
    const lw = ln.reduce((n, w) => n + w.wd, 0) + space * (ln.length - 1);
    let x = (W - lw) / 2;
    const ly = cy + (li - (lines.length - 1) / 2) * lh;
    for (const w of ln) {
      ctx.lineWidth = fs * 0.2;
      ctx.strokeStyle = '#000';
      ctx.strokeText(w.w, x, ly);
      const spoken = hi && t >= w.s && (t < w.e + 0.05 || w === c.words[c.words.length - 1]) && t < c.e + 0.4;
      ctx.fillStyle = w.col ?? (spoken ? hi : '#fff');
      ctx.fillText(w.w, x, ly);
      x += w.wd + space;
    }
  });
  ctx.restore();
}

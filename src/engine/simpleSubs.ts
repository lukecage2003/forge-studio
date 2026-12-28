/**
 * « Simple » subtitles: short chunks of the voice, white bold type with a black outline,
 * the spoken word in the accent colour, always at the same height. No box, no bounce.
 * The words are the transcript's words, never changed; only where a chunk ends is chosen.
 */
import type { Subtitle } from '../types';
import type { PhraseWord } from './lettering';
import { doubled, holdsTo } from './french';

export interface Chunk { s: number; e: number; words: PhraseWord[] }

// short enough to read at a glance; a chunk may stretch to the hard limit rather than end on « de », « the », « ne »…
const MAX_WORDS = 5, MAX_CHARS = 28, HARD_WORDS = 7, HARD_CHARS = 36;
// what an eye needs: at least this long on screen, at most this many characters a second
const READ_MIN = 0.8, READ_CPS = 20;

/** the cost of one chunk on screen: too long to read at a glance, too short, or gone before it is read */
function burden(ws: PhraseWord[], a: number, b: number): number {
  let len = -1;
  for (let i = a; i < b; i++) len += ws[i].w.length + 1;
  const n = b - a;
  if (n > 1 && (n > HARD_WORDS || len > HARD_CHARS)) return Infinity;
  const d = Math.max(0.05, (ws[b]?.s ?? ws[b - 1].e + 0.4) - ws[a].s);
  return 0.3 + Math.max(0, len - MAX_CHARS) * 0.14 + Math.max(0, n - MAX_WORDS) * 0.4
    + (n === 1 && ws.length > 1 ? 0.9 : len < 9 ? 0.3 : 0)
    + Math.max(0, READ_MIN - d) * 1.6 + Math.max(0, len / d - READ_CPS) * 0.045;
}
/**
 * a sentence cut into chunks short enough to read at a glance. All the ways to cut it are weighed at once, as TeX
 * does for the lines of a paragraph: never on a word that calls for the next one, at a comma or a breath when there is one.
 */
function cut(ws: PhraseWord[]): PhraseWord[][] {
  const n = ws.length, best = [0], from = [0];
  for (let b = 1; b <= n; b++) {
    best[b] = Infinity; from[b] = b - 1;
    for (let a = b - 1; a >= 0; a--) {
      const own = burden(ws, a, b);
      if (own === Infinity) break;
      const join = a ? holdsTo(ws[a - 1].w, ws[a].w) * 1.3 - (/[,;:—–]["”’)»\s]*$/.test(ws[a - 1].w) ? 0.45 : 0) - Math.min(0.4, Math.max(0, ws[a].s - ws[a - 1].e)) : 0;
      const c = best[a] + own + join;
      if (c < best[b] - 1e-9) { best[b] = c; from[b] = a; }
    }
  }
  const out: PhraseWord[][] = [];
  for (let b = n; b > 0; b = from[b]) out.unshift(ws.slice(from[b], b));
  return out;
}

/** signs alone go with their word (« faire. » + « » »), a tool word heard twice is read once */
function tidy(words: PhraseWord[]): PhraseWord[] {
  const out: PhraseWord[] = [];
  let open = '';
  for (const w of words) {
    const last = out[out.length - 1];
    if (!/[\p{L}\p{N}]/u.test(w.w)) { if (/^[«“(]/.test(w.w)) open += w.w + ' '; else if (last) out[out.length - 1] = { ...last, w: `${last.w} ${w.w}` }; continue; }
    if (last && !open && doubled(last.w, w.w)) { out[out.length - 1] = { ...last, w: w.w, e: w.e }; continue; }
    out.push(open ? { ...w, w: open + w.w } : w); open = '';
  }
  return out;
}

const memo = new WeakMap<Subtitle[], Chunk[]>();

export function chunksOf(subs: Subtitle[]): Chunk[] {
  const hit = memo.get(subs);
  if (hit) return hit;
  const words: PhraseWord[] = [], cuts = subs.filter((s) => s.cut).map((s) => s.words[0]?.s ?? s.s);
  for (const s of subs) {
    if (s.words?.length) for (const w of s.words) words.push({ w: w.w, s: w.s, e: w.e });
    else { const ws = s.text.split(/\s+/).filter(Boolean), d = (s.e - s.s) / Math.max(1, ws.length); ws.forEach((w, i) => words.push({ w, s: s.s + i * d, e: s.s + (i + 1) * d })); }
  }
  // sentences (a colon, a long pause, a new panel) first: a chunk never runs across them
  const sentences: PhraseWord[][] = [];
  let cur: PhraseWord[] = [], at = 0;
  for (const w of tidy(words)) {
    const prev = cur[cur.length - 1];
    const shown = at < cuts.length && w.s >= cuts[at] - 1e-6;
    while (at < cuts.length && w.s >= cuts[at] - 1e-6) at++;
    if (prev && (shown || w.s - prev.e > 0.7)) { sentences.push(cur); cur = []; }
    cur.push(w);
    if (/[.!?…:;]["”’)»\s]*$/.test(w.w)) { sentences.push(cur); cur = []; }
  }
  if (cur.length) sentences.push(cur);
  const out: Chunk[] = [];
  for (const sen of sentences) for (const ws of cut(sen)) out.push({ s: ws[0].s, e: ws[ws.length - 1].e, words: ws });
  memo.set(subs, out);
  return out;
}

/**
 * when a chunk leaves: with the next one if it comes soon (words that blink between two close phrases tire the eye),
 * else a little after its last word, and never before it could be read
 */
export function leaves(c: Chunk, next: Chunk | undefined, after = 0.4): number {
  if (next && next.s - c.e < 0.75) return next.s - 0.05;
  const len = c.words.reduce((n, w) => n + w.w.length + 1, -1);
  return Math.min(Math.max(c.e + after, c.s + Math.min(2.5, Math.max(READ_MIN, len / READ_CPS))), next ? next.s - 0.05 : Infinity);
}
/** the chunk on screen at t: it comes with its first word */
export function chunkAt(ch: Chunk[], t: number): { c: Chunk; t0: number; t1: number } | null {
  for (let i = 0; i < ch.length; i++) {
    const t0 = ch[i].s - 0.05, t1 = leaves(ch[i], ch[i + 1]);
    if (t >= t0 && t < t1) return { c: ch[i], t0, t1 };
  }
  return null;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** two balanced lines at most, centred on y (a fraction of H) */
export function drawSimple(ctx: Ctx, W: number, H: number, c: Chunk, t: number, y: number, size: number, font: string, hi: ((w: { s: number; e: number }) => string) | null) {
  const fs = Math.min(W, H) * 0.064 * size;
  ctx.save();
  ctx.font = `800 ${fs}px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const space = ctx.measureText(' ').width;
  const ws = c.words.map((w) => ({ ...w, wd: ctx.measureText(w.w).width }));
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
      ctx.fillStyle = spoken ? hi(w) : '#fff';
      ctx.fillText(w.w, x, ly);
      x += w.wd + space;
    }
  });
  ctx.restore();
}

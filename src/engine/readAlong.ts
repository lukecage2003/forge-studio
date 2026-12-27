import type { Project, Rect, Shot, Word } from '../types';
import type { TextLine } from './paddleOcr';
import { layoutShots } from './timeline';
import { narration } from './narration';

/**
 * THE BALLOON IS READ WITH THE VOICE — when the voice repeats a balloon, its words light up on the page, one after
 * the other, as they are said. Only a light laid over the drawing: nothing is written nor erased.
 *
 * 1. `findWords`: where the words of a line stand on the page (the text reader gives lines, with its own misreadings);
 * 2. `readTimes`: when each is said, also when the voice says it in another language (French over an English page);
 * 3. `readingFor`: the list of each shot that shows it, in page pixels and in seconds of the shot.
 */
export interface Heard { pageId: string; /** the words of the voice that repeat the balloon */ said: string; words: ({ t: string } & Rect)[]; /** the lightest colour there (paper, or white letters on black): what the light must stand out on */ light?: string; /** switched off by hand */ off?: true; /** the voice of this balloon, when nobody is known to say it (engine/castVoice) */ voice?: import('./castVoice').CastVoice | null }
export interface ReadWord extends Rect { s: number; e: number }

const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]/g, '');
const r1 = (v: number) => Math.round(v * 10) / 10, r3 = (v: number) => +v.toFixed(3);

/** where `what` stands in `text`, a few wrong letters allowed (Sellers): [from, to, share of wrong letters], or null */
export function findIn(text: string, what: string, slack = 0.25): [number, number, number] | null {
  const n = text.length, m = what.length;
  if (!m || !n) return null;
  let row = Array.from({ length: m + 1 }, (_, i) => i), from = new Array<number>(m + 1).fill(0), best: [number, number, number] | null = null;
  for (let j = 1; j <= n; j++) {
    const r = [0], f = [j];
    for (let i = 1; i <= m; i++) {
      const same = row[i - 1] + (text[j - 1] === what[i - 1] ? 0 : 1), skip = row[i] + 1, miss = r[i - 1] + 1, v = Math.min(same, skip, miss);
      r.push(v); f.push(v === same ? (i === 1 ? j - 1 : from[i - 1]) : v === skip ? from[i] : f[i - 1]);
    }
    row = r; from = f;
    if (row[m] / m <= slack && (!best || row[m] < best[2])) best = [from[m], j, row[m]];
  }
  return best && [best[0], best[1], best[2] / m];
}

/** how wide a capital of comic lettering is, next to the others */
const wide = (c: string) => (/[IJ1.,'’!:;|]/i.test(c) ? 0.5 : /[MW]/i.test(c) ? 1.3 : /\s/.test(c) ? 0.6 : 1);
/** the words of a line of text, each in its own box: the reader only gives the box of the line */
export function wordsOf(l: TextLine): ({ t: string } & Rect)[] {
  const total = [...l.text].reduce((a, c) => a + wide(c), 0) || 1, out: ({ t: string } & Rect)[] = [];
  let x = 0;
  for (const part of l.text.split(/(\s+)/)) {
    const w = [...part].reduce((a, c) => a + wide(c), 0);
    if (plain(part)) out.push({ t: part, x: l.x + (l.w * x) / total, y: l.y, w: (l.w * w) / total, h: l.h });
    x += w;
  }
  return out;
}
/** the lines of each balloon, top to bottom: lines close under each other and of about the same size */
export function balloonsOf(lines: TextLine[]): TextLine[][] {
  const left = lines.filter((l) => plain(l.text)).sort((a, b) => a.y - b.y || a.x - b.x), out: TextLine[][] = [];
  for (const l of left) {
    const g = out.find((q) => q.some((o) => {
      const h = Math.min(o.h, l.h), over = Math.min(o.x + o.w, l.x + l.w) - Math.max(o.x, l.x), gap = l.y - (o.y + o.h);
      if (Math.max(o.h, l.h) > h * 1.9) return false;
      // the next line of the balloon, or the rest of the same line
      return (over > Math.min(o.w, l.w) * 0.3 && gap < h * 0.8) || (Math.abs(o.y - l.y) < h * 0.5 && -over < h * 1.2);
    }));
    if (g) g.push(l); else out.push([l]);
  }
  return out.map((g) => g.sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.5 ? a.x - b.x : a.y - b.y)));
}

/** the words of the page that say `text`, inside this panel; null when they are not found for sure */
export function findWords(lines: TextLine[], panel: Rect, text: string): ({ t: string } & Rect)[] | null {
  const own = lines.filter((l) => l.x + l.w / 2 > panel.x && l.x + l.w / 2 < panel.x + panel.w && l.y + l.h / 2 > panel.y && l.y + l.h / 2 < panel.y + panel.h), what = plain(text);
  if (what.length < 5) return null;
  let best: { n: number; words: ({ t: string } & Rect)[] } | null = null;
  // one balloon, or a line that runs over two of them (the reader joins the balloons of a panel)
  const groups = balloonsOf(own), sets = [...groups, ...(groups.length > 1 ? [groups.flat()] : [])];
  for (const g of sets) {
    const words = g.flatMap(wordsOf), ends: number[] = [];
    let all = '';
    for (const w of words) { all += plain(w.t); ends.push(all.length); }
    const at = findIn(all, what);
    if (!at || (best && at[2] >= best.n)) continue;
    const got = words.filter((_w, i) => { const a = i ? ends[i - 1] : 0, b = ends[i]; return Math.min(b, at[1]) - Math.max(a, at[0]) > (b - a) / 2; });
    if (got.length) best = { n: at[2], words: got.map((w) => ({ t: w.t, x: r1(w.x), y: r1(w.y), w: r1(w.w), h: r1(w.h) })) };
  }
  return best && best.words;
}

/** the words of the voice that say `said` */
export function spoken(words: Word[], said: string): Word[] {
  const ends: number[] = []; let all = '';
  for (const w of words) { all += plain(w.w); ends.push(all.length); }
  const at = findIn(all, plain(said), 0.3);
  return at ? words.filter((_w, i) => { const a = i ? ends[i - 1] : 0, b = ends[i]; return b > a && Math.min(b, at[1]) - Math.max(a, at[0]) > (b - a) / 2; }) : [];
}

/** when these words of the voice repeat the balloon: null when most of it is said elsewhere */
export function heardAt(h: Heard, words: Word[]): { s: number; e: number } | null {
  const l = spoken(words, h.said), all = plain(h.said).length;
  if (l.length) return { s: l[0].s, e: l[l.length - 1].e };
  // a sentence cut in several shots: this one may only hold the end or the beginning of it
  const mine = words.filter((w) => plain(w.w)), text = plain(mine.map((w) => w.w).join(' ')), at = text.length >= all * 0.45 ? findIn(plain(h.said), text, 0.3) : null;
  return at && mine.length ? { s: mine[0].s, e: mine[mine.length - 1].e } : null;
}

/** the same word on both sides: the same letters, or the same root (« incursion » ↔ INCURSIONS), also from one language to the other */
const alike = (a: string, b: string) => a === b ? a.length >= 2 : a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5);

/**
 * When each word of the balloon is said. The words found on both sides (names, numbers, the same language) hold; between
 * them the balloon advances as the voice does, by the length of the words, and waits in its silences.
 */
export function readTimes(balloon: string[], words: Word[]): { s: number; e: number }[] {
  const v = words.filter((w) => plain(w.w));
  if (!v.length || !balloon.length) return [];
  const share = (l: string[]) => { const n = l.map((t) => Math.max(1, plain(t).length)), all = n.reduce((a, b) => a + b, 0); let x = 0; return n.map((k) => { const a = x / all; x += k; return [a, x / all] as [number, number]; }); };
  const B = share(balloon), V = share(v.map((w) => w.w)), b = balloon.map(plain), q = v.map((w) => plain(w.w));
  // the longest run of common words in the same order, none far from where it is expected
  const pairs: [number, number][] = [], best = b.map(() => q.map(() => 0));
  const ok = (i: number, j: number) => alike(b[i], q[j]) && Math.abs(B[i][0] - V[j][0]) < 0.35;
  for (let i = b.length - 1; i >= 0; i--) for (let j = q.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1]?.[j] ?? 0, best[i][j + 1] ?? 0, ok(i, j) ? 1 + (best[i + 1]?.[j + 1] ?? 0) : 0);
  for (let i = 0, j = 0; i < b.length && j < q.length;) { if (ok(i, j) && best[i][j] === 1 + (best[i + 1]?.[j + 1] ?? 0)) pairs.push([i++, j++]); else if ((best[i + 1]?.[j] ?? 0) >= (best[i][j + 1] ?? 0)) i++; else j++; }
  const knots: [number, number][] = [[0, 0], ...pairs.flatMap(([i, j]) => [[B[i][0], V[j][0]], [B[i][1], V[j][1]]] as [number, number][]), [1, 1]];
  const across = (f: number) => { let k = 1; while (k < knots.length - 1 && knots[k][0] < f) k++; const [x0, y0] = knots[k - 1], [x1, y1] = knots[k]; return x1 - x0 < 1e-6 ? y1 : y0 + ((f - x0) / (x1 - x0)) * (y1 - y0); };
  const E = 1e-4, time = (f: number, start: boolean) => {
    const j = start ? V.findIndex(([, z]) => f < z - E) : V.findLastIndex(([a]) => f > a + E), k = j < 0 ? (start ? v.length - 1 : 0) : j, [a, z] = V[k];
    return v[k].s + Math.min(1, Math.max(0, (f - a) / (z - a))) * (v[k].e - v[k].s);
  };
  let last = v[0].s;
  return B.map(([a, z]) => { const s = Math.max(last, time(across(a), true)), e = Math.max(s + 0.06, time(across(z), false)); last = s; return { s: r3(s), e: r3(e) }; });
}

/** the cited balloons of the edit, by shot: each word in page pixels and in seconds of the shot. Worked out from the voice and the cuts as they are, never stored */
export function readingFor(p: Project): Map<string, ReadWord[]> {
  const out = new Map<string, ReadWord[]>();
  if (!p.shots.some((s) => s.match?.heard)) return out;
  const { sentences } = narration(p);
  for (const t of layoutShots(p)) {
    const s = t.shot, h = s.match?.heard;
    if (!h || h.off || h.pageId !== s.pageId || s.layout !== 'full' || s.diagram || s.cutout) continue;
    const near = sentences.filter((q) => q.s < t.end && q.e > t.start - 0.5), se = near.find((q) => q.text === s.match!.sentence), words = spoken(se?.words ?? near.flatMap((q) => q.words), h.said);
    const at = readTimes(h.words.map((w) => w.t), words), r = s.rect;
    const read = h.words.flatMap((w, i) => (at[i] && at[i].s < t.end - 0.1 && w.x + w.w / 2 > r.x && w.x + w.w / 2 < r.x + r.w && w.y + w.h / 2 > r.y && w.y + w.h / 2 < r.y + r.h ? [{ x: w.x, y: w.y, w: w.w, h: w.h, s: r3(at[i].s - t.start), e: r3(at[i].e - t.start) }] : []));
    // nothing left to say once this shot starts: the balloon is not lit again
    if (read.length && read[read.length - 1].e > 0.25) out.set(s.id, read);
  }
  return out;
}

/** a line of the balloon as the light covers it now: from its first word to where the voice is, and the word being said */
export interface Lit extends Rect { a: number; now?: { x: number; w: number } }
/** the light at this moment of the shot; it leaves a moment after the last word */
export function litAt(read: ReadWord[], t: number): Lit[] {
  if (!read.length || t < read[0].s) return [];
  const end = Math.max(...read.map((w) => w.e)), a = Math.min(1, Math.max(0, (end + 0.75 - t) / 0.35));
  if (!a) return [];
  const lines: ReadWord[][] = [];
  for (const w of read) { const l = lines[lines.length - 1], o = l?.[l.length - 1]; if (o && Math.abs(o.y - w.y) < Math.min(o.h, w.h) * 0.5 && w.x > o.x) l.push(w); else lines.push([w]); }
  const out: Lit[] = [];
  for (const l of lines) {
    if (t < l[0].s) break;
    const k = l.findLastIndex((w) => t >= w.s), w = l[k], part = Math.min(1, (t - w.s) / Math.max(0.06, Math.min(w.e - w.s, 0.4))), x1 = w.x + w.w * part, y = Math.min(...l.map((q) => q.y)), h = Math.max(...l.map((q) => q.y + q.h)) - y;
    out.push({ x: l[0].x, y, w: x1 - l[0].x, h, a, ...(t < w.e + 0.12 ? { now: { x: w.x, w: x1 - w.x } } : {}) });
  }
  return out;
}

/** the box around the cited words: what the camera keeps in the picture */
export const heardBox = (s: Shot): Rect | null => {
  const w = s.match?.heard?.pageId === s.pageId && !s.match?.heard?.off ? s.match!.heard!.words : [];
  if (!w.length) return null;
  const x = Math.min(...w.map((q) => q.x)), y = Math.min(...w.map((q) => q.y));
  return { x, y, w: Math.max(...w.map((q) => q.x + q.w)) - x, h: Math.max(...w.map((q) => q.y + q.h)) - y };
};

/** the colour of the light: the video's own, unless it would not be seen on this paper (yellow on a yellow caption) */
export function lightOn(accent: string, light = '#ffffff'): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), L = rgb(light), hex = (k: number[]) => `#${k.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  // black letters are still read through it: a dark colour is made lighter
  const pale = (c: string) => { const k = rgb(c), l = (0.3 * k[0] + 0.59 * k[1] + 0.11 * k[2]) / 255; return l >= 0.72 ? c : hex(k.map((v) => v + (255 - v) * ((0.72 - l) / (1 - l)))); };
  const seen = (c: string) => { const k = rgb(c); return L.reduce((n, v, i) => n + Math.abs(v - (v * k[i]) / 255), 0); };
  return [accent, '#ffe500', '#7fd6ff', '#ff9ec7'].filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map(pale).find((c) => seen(c) >= 130) ?? '#7fd6ff';
}

/** the lightest colour behind and in these words: white paper, white letters on black, a yellow caption */
export function lightestIn(img: CanvasImageSource, words: Rect[]): string {
  const x = Math.min(...words.map((q) => q.x)), y = Math.min(...words.map((q) => q.y)), w = Math.max(...words.map((q) => q.x + q.w)) - x, h = Math.max(...words.map((q) => q.y + q.h)) - y;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, x, y, w, h, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data, l = Array.from({ length: 4096 }, (_, i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]).sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]).slice(40, 440);
  return `#${[0, 1, 2].map((k) => Math.round(l.reduce((n, q) => n + q[k], 0) / l.length).toString(16).padStart(2, '0')).join('')}`;
}

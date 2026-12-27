/**
 * THE ONE WHO HEARS IT — after a line that strikes, a second on a face. Cinema does it all the time: the news, then who
 * takes it. The face is another panel of the same page, large in its panel, already read or the very next one: never
 * something the story has not reached. Rare on purpose, and only at the end of the sentence, on a word: what is said is
 * shown first. Pure functions.
 */
import type { Page, Rect, Word } from '../types';

/** seconds between two of them, how many at most, and how long one lasts */
export const REACT = { apart: 22, max: 4, from: 5, least: 0.7, most: 1.4, before: 1.2 };
/** a face this tall in its panel is what the panel is about */
const LARGE = 0.3;
const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const inside = (a: Rect, r: Rect) => { const m = mid(a); return m.x > r.x && m.x < r.x + r.w && m.y > r.y && m.y < r.y + r.h; };
const share = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));

/** the panel with the face to show after the panel `now`; `next`: the panel that comes after, never shown twice in a row */
export function faceAfter(pg: Pick<Page, 'faces' | 'letters'>, order: Rect[], now: Rect, next?: Rect | null): Rect | null {
  const here = order.findIndex((r) => share(r, now) > 0.7); if (here < 0) return null;
  let best: { r: Rect; v: number } | null = null;
  order.forEach((r, i) => {
    if (i === here || i > here + 1 || share(r, now) > 0.2 || (next && share(r, next) > 0.7)) return;
    const f = (pg.faces ?? []).filter((q) => inside(q, r)).sort((a, b) => b.h - a.h); if (!f.length || f.length > 2) return;
    // two faces as large as each other: nobody in particular reacts
    if (f[1] && f[1].h > f[0].h * 0.7) return;
    const k = f[0].h / r.h, w = f[0].w / r.w; if (k < LARGE || w < 0.14) return;
    // a panel full of words is read, it does not react
    const said = (pg.letters ?? []).filter((q) => inside(q, r)).reduce((n, q) => n + q.w * q.h, 0) / (r.w * r.h); if (said > 0.28) return;
    const v = Math.min(k, 0.7) + 0.3 * Math.min(w, 0.6) - said * 0.8 - 0.12 * (Math.abs(i - here) - 1); if (!best || v > best.v + 1e-9) best = { r, v };
  });
  return (best as { r: Rect } | null)?.r ?? null;
}
/** when to turn to it: on a word near the end of the sentence, with the line itself already said; null when there is no room */
export function turnAt(words: Word[], at: number, end: number, strong: RegExp): number | null {
  if (end - at < REACT.before + REACT.least) return null;
  const said = words.findIndex((w) => strong.test(` ${w.w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `)), hit = said < 0 ? at : words[said].e;
  const cuts = [...words.map((w) => w.s - 0.05), words.length ? words[words.length - 1].e + 0.06 : end].filter((t) => t > at + REACT.before && t >= hit + 0.05 && end - t >= REACT.least && end - t <= REACT.most);
  // the longest look that still leaves the line its picture
  return cuts.length ? +Math.min(...cuts).toFixed(3) : null;
}

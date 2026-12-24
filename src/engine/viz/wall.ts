import type { Diagram } from '../../types';
import { hashSeed, rng } from '../rng';
import { clamp, lerp } from '../../lib/util';

/**
 * THE WALL — where the panels are pinned, when each one arrives and where the camera is. Numbers only (no canvas), so
 * the drawing (./board), the sound of the stamps (engine/sfx) and the tests read the same plan. The way of telling, a
 * camera that follows a thread from one pinned picture to the next then draws back on the whole, comes from
 * cinematic-skill (Moh4696, MIT, https://github.com/Moh4696/cinematic-skill); the code is Forge's own.
 */
export const WALL = 'enquete';
/** a card, by its centre, in design px (small side of the frame = 1080) */
export interface Pinned { x: number; y: number; w: number; h: number; rot: number }
export interface Plan { cards: Pinned[]; /** one per link of `linksOf`, from its a to its b */ threads: Thread[]; x: number; y: number; w: number; h: number }

export const BORDER = 24;
export const footOf = (d: Diagram) => (d.items.some((it) => it.sub?.trim()) ? 210 : 150);
const ratioOf = (it: Diagram['items'][number]) => (it.rect && it.pageId ? clamp(it.rect.w / Math.max(1, it.rect.h), 0.45, 2.2) : 0.9);

/** the links to draw; none described: everything is tied to the first */
export const linksOf = (d: Diagram): Diagram['links'] => (d.links.length ? d.links.filter((l) => l.a !== l.b && d.items[l.a] && d.items[l.b]) : d.items.slice(1).map((_, i) => ({ a: 0, b: i + 1 })));

/** cards laid in two or three lanes, in the order they are told: neighbours in the story are neighbours on the wall */
export function planWall(d: Diagram, view: { w: number; h: number }, tall: boolean): Plan {
  const n = d.items.length, foot = footOf(d), r = rng(hashSeed(`${d.title}:${n}`)), words = d.links.some((l) => l.label?.trim());
  // room for the words written on the threads: they lie flat, so they need more of it sideways
  const side = words ? 380 : 120, down = words ? 210 : 110, gap = tall ? down : side, apart = tall ? side * 0.75 : down;
  const maxW = view.w * 0.92 - 2 * BORDER, maxH = Math.max(160, view.h * 0.9 - foot - BORDER);
  const size = d.items.map((it) => { const q = ratioOf(it), w = Math.min(maxW, maxH * q); return { w: w + 2 * BORDER, h: w / q + BORDER + foot }; });
  const lanes = n < 2 ? 1 : n > 7 ? 3 : 2;
  const laneOf = (i: number) => { const k = i % lanes; return Math.floor(i / lanes) % 2 && lanes > 2 ? lanes - 1 - k : k; };
  // « along » is the way the story goes (down on a tall frame, right on a wide one), « across » the lanes
  const along = (i: number) => (tall ? size[i].h : size[i].w), across = (i: number) => (tall ? size[i].w : size[i].h);
  const thick = Array.from({ length: lanes }, (_, k) => Math.max(0, ...size.map((_, i) => (laneOf(i) === k ? across(i) : 0)))), mid: number[] = [];
  thick.reduce((a, t, k) => { mid[k] = a + t / 2; return a + t + apart; }, 0);
  const end = Array.from({ length: lanes }, (_, k) => (k % 2 ? 0.28 * along(0) : 0) - gap);
  const cards = d.items.map((_, i): Pinned => {
    const k = laneOf(i), a = end[k] + gap + along(i) / 2, slack = (thick[k] - across(i)) / 2, c = mid[k] + (r() * 2 - 1) * slack * 0.6;
    end[k] = a + along(i) / 2;
    const rot = (i % 2 ? 1 : -1) * (0.012 + r() * 0.02);
    return { x: tall ? c : a, y: tall ? a : c, ...size[i], rot };
  });
  const ls = linksOf(d), threads = ls.map((l) => threadOf(cards, l.a, l.b));
  // a thread that goes round a card counts in the picture of the whole, with the words it carries
  const mids = threads.map((f, i) => ({ p: f(0.5), w: ls[i].label?.trim() ? 190 : 20, h: ls[i].label?.trim() ? 75 : 20 }));
  const x0 = Math.min(...cards.map((c) => c.x - c.w / 2), ...mids.map((m) => m.p[0] - m.w)), x1 = Math.max(...cards.map((c) => c.x + c.w / 2), ...mids.map((m) => m.p[0] + m.w));
  const y0 = Math.min(...cards.map((c) => c.y - c.h / 2), ...mids.map((m) => m.p[1] - m.h)), y1 = Math.max(...cards.map((c) => c.y + c.h / 2), ...mids.map((m) => m.p[1] + m.h));
  return { cards, threads, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/** the point of a hanging thread at k (0..1), and how far it must bow so that it hides behind no other card: hidden there, it would seem to stop at it */
export type Thread = (k: number) => [number, number];
export function threadOf(cards: Pinned[], a: number, b: number): Thread {
  const pin = (c: Pinned): [number, number] => [c.x + Math.sin(c.rot) * (c.h / 2 - 4), c.y - Math.cos(c.rot) * (c.h / 2 - 4)];
  const [x0, y0] = pin(cards[a]), [x1, y1] = pin(cards[b]), len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const make = (off: number): Thread => {
    const mx = (x0 + x1) / 2 - ((y1 - y0) / len) * off * 2, my = (y0 + y1) / 2 + ((x1 - x0) / len) * off * 2 + len * 0.035;
    return (k) => [(1 - k) ** 2 * x0 + 2 * k * (1 - k) * mx + k * k * x1, (1 - k) ** 2 * y0 + 2 * k * (1 - k) * my + k * k * y1];
  };
  const hidden = (f: Thread) => { let n = 0; for (let q = 1; q < 40; q++) { const [x, y] = f(q / 40); if (cards.some((c, i) => i !== a && i !== b && Math.abs(x - c.x) < c.w / 2 + 12 && Math.abs(y - c.y) < c.h / 2 + 12)) n++; } return n; };
  let best = make(0), least = hidden(best);
  for (let off = 60; off <= 960; off += 60) for (const s of [1, -1]) { if (!least) return best; const f = make(off * s), n = hidden(f); if (n < least) { best = f; least = n; } }
  return best;
}

export interface Timing {
  /** elements in the order they are told */ order: number[];
  /** when the camera is on element i, and how long it takes to get there */ at: number[]; travel: number[];
  /** when the whole wall is shown, and how long the camera takes to draw back */ over: number; back: number;
  /** when the stamp of element i lands (null: no stamp) */ stamp: (number | null)[];
}
export function timeWall(d: Diagram, dur: number): Timing {
  const n = d.items.length, all = d.reveal === 'ensemble' || n < 2, voice = d.reveal === 'voix' && d.items.every((x) => x.at != null);
  const last = clamp(dur * 0.24, Math.min(1, dur * 0.4), 3), at = d.items.map((it, i) => (all ? 0 : voice ? it.at! : ((dur - last) * i) / n));
  const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b] || a - b), travel = at.map(() => 0);
  // the first one is on screen from the first frame: it is also the cover of the video
  if (n) at[order[0]] = 0;
  for (let k = 1; k < n; k++) travel[order[k]] = all ? 0 : clamp((at[order[k]] - at[order[k - 1]]) * 0.62, 0.05, 1);
  const end = n ? at[order[n - 1]] : 0, over = all ? 0 : Math.max(dur - last, Math.min(dur - 0.7, end + 1.1));
  const stamp = d.items.map((it, i) => {
    if (!it.stamp?.trim()) return null;
    if (voice && it.stampAt != null) return Math.max(at[i], it.stampAt);
    if (all) return 0.6 + 0.4 * i;
    const next = order[order.indexOf(i) + 1], until = next == null ? over : at[next] - travel[next] * 0.7;
    return at[i] + Math.min(1.1, Math.max(0.15, (until - at[i]) * 0.5));
  });
  return { order, at, travel, over, back: Math.min(1.4, (dur - over) * 0.6), stamp };
}

/** no jerk at either end */
export const glide = (t: number) => { const x = clamp(t, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
export interface View { x: number; y: number; z: number; roll: number }
/** the camera at a moment: it rests on a card, slides to the next one, then draws back on everything */
export function viewAt(p: Plan, T: Timing, view: { w: number; h: number }, t: number, dur: number): View {
  const wide: View = { x: p.x, y: p.y, z: Math.min(1, (0.95 * view.w) / p.w, (0.95 * view.h) / p.h), roll: 0 };
  const n = T.order.length;
  if (T.over <= 0) return { ...wide, z: wide.z * (1 + 0.03 * clamp(t / Math.max(0.1, dur), 0, 1)) };
  const on = (k: number): View => {
    const i = T.order[k], c = p.cards[i], until = k + 1 < n ? T.at[T.order[k + 1]] : T.over;
    return { x: c.x, y: c.y, z: Math.min(view.w / c.w, view.h / c.h) * lerp(0.93, 0.98, clamp((t - T.at[i]) / Math.max(0.1, until - T.at[i]), 0, 1)), roll: -c.rot * 0.45 };
  };
  const go = (a: View, b: View, u: number, dip: number): View => {
    const q = glide(u), far = clamp(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(view.w, view.h), 0, 1);
    return { x: lerp(a.x, b.x, q), y: lerp(a.y, b.y, q), z: Math.exp(lerp(Math.log(a.z), Math.log(b.z), q)) * (1 - dip * far * Math.sin(Math.PI * clamp(u, 0, 1))), roll: lerp(a.roll, b.roll, q) };
  };
  if (t >= T.over) return go(on(n - 1), { ...wide, z: wide.z * (1 + 0.03 * clamp((t - T.over) / Math.max(0.1, dur - T.over), 0, 1)) }, (t - T.over) / Math.max(0.05, T.back), 0);
  let k = 0;
  while (k + 1 < n && t >= T.at[T.order[k + 1]] - 0.7 * T.travel[T.order[k + 1]]) k++;
  if (!k) return on(0);
  const i = T.order[k];
  return go(on(k - 1), on(k), (t - (T.at[i] - 0.7 * T.travel[i])) / T.travel[i], 0.28);
}

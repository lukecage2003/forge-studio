/**
 * WHERE THE WORDS GO — the intelligence that keeps captions off the art. For every caption of the edit it
 * knows what the camera shows while the words are read (balloons, captions and sound effects of the page,
 * drawn faces, how busy the drawing is) and looks for the best free place, for the real size of the block.
 * The whole edit is solved at once: a caption moves only when staying would hide something that matters more
 * than the jump, so the words never dance around. Pure and deterministic: preview = export.
 */
import type { Rect } from '../types';
import { clamp } from '../lib/util';

/** something the words must not hide, in screen pixels at one instant */
export interface Hazard extends Rect { kind: 'text' | 'face' | 'body'; /** seen for a moment only: counts for less (0..1) */ brief?: number }
export interface CapItem {
  /** shot on screen: inside one shot the place holds */
  run: string;
  /** block size in pixels */
  w: number; h: number;
  /** what the camera shows, at a few instants of the caption */
  seen: Hazard[][];
  /** height asked for by the style or the user (fraction of the frame) */
  y0: number;
  /** nothing to avoid here (diagram, title): the usual place */
  still?: boolean;
  /** panels laid as cards end here (fraction of the frame): the words hold under it, a little smaller when they are tall */
  under?: number;
  /** 0..1, how much detail the drawing has under a box (optional) */
  busy?: (b: Rect) => number;
  /** 0..1, how much a box hides of what the panel is about, when no face was found (engine/attention) */
  holds?: (b: Rect) => number;
}
export type Side = 'left' | 'center' | 'right';
export interface Spot {
  /** centre of the block, fractions of the frame */
  x: number; y: number; side: Side;
  /** the block is drawn a little smaller to fit a tight gap */
  scale: number;
  /** share of the block that still hides lettering / a face / the subject (0 = nothing) */
  text: number; face: number; subject: number;
  /** share of the block that lies on a character (his face apart) */
  body?: number;
}

/** room a block may use: on vertical videos, clear of the app's own buttons and description */
export function safeRoom(W: number, H: number): { x0: number; x1: number; y0: number; y1: number } {
  return H > W ? { x0: 0.06, x1: 0.87, y0: 0.115, y1: 0.785 } : { x0: 0.05, x1: 0.95, y0: 0.07, y1: 0.94 };
}

const meet = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** share of what matters that a block hides: of the block itself, or of the thing it covers when that is small */
export function hides(b: Rect, seen: Hazard[][]): { text: number; face: number; body: number } {
  let text = 0, face = 0, body = 0;
  const area = Math.max(1, b.w * b.h);
  for (const hs of seen) {
    let t = 0, f = 0, c = 0;
    for (const r of hs) {
      const o = meet(b, r);
      if (!o) continue;
      const share = Math.max(o / area, 0.8 * (o / Math.max(1, r.w * r.h))) * (r.brief ?? 1);
      if (r.kind === 'face') f = Math.max(f, share); else if (r.kind === 'body') c = Math.max(c, o / area); else t += share;
    }
    text = Math.max(text, Math.min(1, t)); face = Math.max(face, Math.min(1, f)); body = Math.max(body, c);
  }
  return { text, face, body };
}

/**
 * a round badge on the seam between two panels (« VS », the countdown): in the middle when nothing is hidden there, else
 * a little further along the seam, away from the faces first, from the balloons next. How far it goes, in pixels.
 */
export function badgeSpot(a: Rect, b: Rect, R: number, seen: Hazard[]): { x: number; y: number } {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2, x = (ax + bx) / 2, y = (ay + by) / 2, stacked = Math.abs(by - ay) >= Math.abs(bx - ax);
  const room = Math.max(0, (stacked ? Math.min(a.w, b.w) : Math.min(a.h, b.h)) / 2 - R * 1.25);
  let best = { x: 0, y: 0 }, least = Infinity;
  for (const k of [0, -0.45, 0.45, -0.7, 0.7, -1, 1]) {
    const at = stacked ? { x: k * room, y: 0 } : { x: 0, y: k * room }, hid = hides({ x: x + at.x - R, y: y + at.y - R, w: 2 * R, h: 2 * R }, [seen.filter((q) => q.kind !== 'body')]);
    const cost = hid.face * 13 + hid.text * 3 + Math.abs(k) * 0.3;
    if (cost < least - 1e-9) { least = cost; best = at; }
  }
  return best;
}

const COST = { text: 9, face: 13, subject: 3, body: 1.6, busy: 1.1, far: 1.5, side: 0.22, small: 0.35, jump: 1.6, cut: 0.22 };

interface Cand extends Spot { cost: number }

function candidates(it: CapItem, W: number, H: number, sides: boolean): Cand[] {
  const room = safeRoom(W, H), out: Cand[] = [];
  if (it.under != null) {
    const scale = clamp(((room.y1 - it.under) * H) / Math.max(1, it.h), 0.62, 1), h = (it.h * scale) / H;
    return [{ x: 0.5, y: Math.min(it.under + h / 2, Math.max(room.y1 - h / 2, it.under)), side: 'center', scale, text: 0, face: 0, subject: 0, cost: 0 }];
  }
  for (const scale of [1, 0.8]) {
    const w = it.w * scale, h = it.h * scale, lo = room.y0 + h / 2 / H, hi = room.y1 - h / 2 / H;
    const home = lo > hi ? (lo + hi) / 2 : clamp(it.y0, lo, hi);
    const ys = [home];
    if (!it.still) for (let y = lo; y <= hi + 1e-6; y += 0.022) ys.push(y);
    const xs: [Side, number][] = [['center', 0.5]];
    // a narrow block may also stand on one side, next to a tall balloon or a figure
    if (!it.still && sides && w < W * 0.62) xs.push(['left', room.x0 + w / 2 / W], ['right', room.x1 - w / 2 / W]);
    for (const [side, x] of xs) for (const y of ys) {
      const box = { x: x * W - w / 2, y: y * H - h / 2, w, h };
      const hid = it.still ? { text: 0, face: 0, body: 0 } : hides(box, it.seen), subject = it.still || !it.holds ? 0 : it.holds(box);
      const cost = hid.text * COST.text + hid.face * COST.face + subject * COST.subject + hid.body * COST.body + (hid.text > 0.02 ? 0.5 : 0) + (hid.face > 0.02 ? 0.7 : 0)
        + (it.still || !it.busy ? 0 : it.busy(box) * COST.busy)
        + Math.abs(y - home) * COST.far + (side === 'center' ? 0 : COST.side) + (scale < 1 ? COST.small : 0);
      out.push({ x, y, side, scale, ...hid, subject, cost });
    }
    if (it.still) break;
  }
  // the 60 best are enough: the rest never wins, even with a jump saved
  return out.sort((a, b) => a.cost - b.cost).slice(0, 60);
}

/**
 * A long edit solved by passages: where each begins (index of its first caption). Up to 600 captions, one passage: the
 * whole edit at once. Beyond, about sixty captions each, cut where a new shot begins, where a move costs least anyway.
 */
export function passagesOf(captions: number[], shots: number[], size = 60): number[] {
  if (captions.length <= 600) return captions.length ? [0] : [];
  const out = [0]; let k = 0;
  for (let i = 1; i < captions.length; i++) {
    while (k < shots.length && shots[k] <= captions[i - 1] + 1e-6) k++;
    const fresh = k < shots.length && shots[k] <= captions[i] + 1e-6, long = i - out[out.length - 1];
    if ((fresh && long >= size) || long >= size * 3) out.push(i);
  }
  return out;
}

/** a place for every caption: the cheapest path through the edit (what is hidden + how much the words move) */
export function placeCaptions(items: CapItem[], W: number, H: number, opt: { sides?: boolean } = {}): Spot[] {
  if (!items.length) return [];
  const cs = items.map((it) => candidates(it, W, H, !!opt.sides));
  const best: number[][] = [cs[0].map((c) => c.cost)], from: number[][] = [cs[0].map(() => -1)];
  for (let i = 1; i < items.length; i++) {
    const same = items[i].run === items[i - 1].run, k = same ? COST.jump : COST.cut;
    best.push([]); from.push([]);
    for (const c of cs[i]) {
      let b = Infinity, f = 0;
      cs[i - 1].forEach((q, j) => {
        const d = Math.abs(q.y - c.y) + Math.abs(q.x - c.x) * 0.6;
        // a hair of difference is no jump: blocks of different heights sit on the same line
        const v = best[i - 1][j] + (d < 0.012 ? 0 : k * Math.min(1, 0.35 + d * 2)) + (same && q.side !== c.side ? 0.4 : 0);
        if (v < b) { b = v; f = j; }
      });
      best[i].push(b + c.cost); from[i].push(f);
    }
  }
  const out: Spot[] = Array(items.length);
  let j = best[items.length - 1].reduce((m, v, k, a) => (v < a[m] ? k : m), 0);
  for (let i = items.length - 1; i >= 0; i--) { const { cost: _cost, ...s } = cs[i][j]; out[i] = s; j = from[i][j]; }
  return out;
}

/* ------------------------------------------------- how busy the drawing is */

export interface Detail { w: number; h: number; k: number; sum: Float64Array }
/** local contrast of a page, on a small grid, as a summed table: any box is read in four lookups */
export function detailOf(px: Uint8ClampedArray, w: number, h: number, pageW: number): Detail {
  const L = new Float32Array(w * h);
  for (let i = 0; i < L.length; i++) L[i] = (0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]) / 255;
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
    const i = y * w + x, dx = x + 1 < w ? Math.abs(L[i + 1] - L[i]) : 0, dy = y + 1 < h ? Math.abs(L[i + w] - L[i]) : 0;
    row += Math.min(1, (dx + dy) * 2.4);
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
  }
  return { w, h, k: w / pageW, sum };
}
/** mean detail (0..1) inside a box of the page */
export function busyIn(d: Detail, r: Rect): number {
  const x0 = clamp(Math.floor(r.x * d.k), 0, d.w), x1 = clamp(Math.ceil((r.x + r.w) * d.k), 0, d.w), y0 = clamp(Math.floor(r.y * d.k), 0, d.h), y1 = clamp(Math.ceil((r.y + r.h) * d.k), 0, d.h);
  const n = (x1 - x0) * (y1 - y0), s = d.w + 1;
  return n > 0 ? (d.sum[y1 * s + x1] - d.sum[y0 * s + x1] - d.sum[y1 * s + x0] + d.sum[y0 * s + x0]) / n : 0;
}

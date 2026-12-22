/**
 * Manual panel corrections on a page: merge two panels, split one in two,
 * replace the panel a shot shows. Pure functions on rects and shots; the
 * actions (src/actions.ts) wrap them in update() so every change is undoable.
 * The artwork is never touched: only the frames change.
 */
import type { Rect, Shot } from '../types';

/** drag-and-drop type of a page panel (page editor → timeline shot) */
export const PANEL_MIME = 'application/x-forge-panel';

const inside = (r: Rect, o: Rect) => {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return cx >= o.x && cx <= o.x + o.w && cy >= o.y && cy <= o.y + o.h;
};

/** smallest rect holding both */
export function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/**
 * Where to cut a panel in two: the line inside the middle 25–75 % that looks
 * most like a gutter (brightest and most even), read from a greyscale copy
 * of the page. `axis` 'h' cuts with a horizontal line (top / bottom).
 * Falls back to the middle when no pixels are given.
 */
export function gutterAt(r: Rect, axis: 'h' | 'v', grey?: { data: Uint8ClampedArray | number[]; w: number; h: number; scale: number }): number {
  const mid = axis === 'h' ? r.y + r.h / 2 : r.x + r.w / 2;
  if (!grey) return Math.round(mid);
  const { data, w, h, scale } = grey;
  const a = axis === 'h' ? r.y : r.x, len = axis === 'h' ? r.h : r.w;
  const lo = Math.ceil((a + len * 0.25) * scale), hi = Math.floor((a + len * 0.75) * scale);
  const o0 = Math.max(0, Math.floor((axis === 'h' ? r.x : r.y) * scale)), o1 = Math.min(axis === 'h' ? w : h, Math.ceil((axis === 'h' ? r.x + r.w : r.y + r.h) * scale));
  let best = -Infinity, at = mid * scale;
  for (let i = lo; i <= hi; i++) {
    if (i < 0 || i >= (axis === 'h' ? h : w)) continue;
    let s = 0, s2 = 0, n = 0;
    for (let j = o0; j < o1; j++) {
      const v = axis === 'h' ? data[i * w + j] : data[j * w + i];
      s += v; s2 += v * v; n++;
    }
    if (!n) continue;
    const m = s / n, sd = Math.sqrt(Math.max(0, s2 / n - m * m));
    // even lines win (a gutter, white or black); a slight pull toward the middle breaks ties
    const score = -sd + Math.abs(m - 128) * 0.15 - Math.abs(i - mid * scale) / (len * scale) * 6;
    if (score > best) { best = score; at = i; }
  }
  return Math.round(at / scale);
}

/** the two halves of a panel cut at `at` (page px) */
export function splitRect(r: Rect, axis: 'h' | 'v', at: number): [Rect, Rect] {
  if (axis === 'h') {
    const y = Math.min(Math.max(at, r.y + 20), r.y + r.h - 20);
    return [{ x: r.x, y: r.y, w: r.w, h: y - r.y }, { x: r.x, y, w: r.w, h: r.y + r.h - y }];
  }
  const x = Math.min(Math.max(at, r.x + 20), r.x + r.w - 20);
  return [{ x: r.x, y: r.y, w: x - r.x, h: r.h }, { x, y: r.y, w: r.x + r.w - x, h: r.h }];
}

/** a wide panel is cut with a vertical line, a tall one with a horizontal line */
export const splitAxis = (r: Rect): 'h' | 'v' => (r.w > r.h * 1.15 ? 'v' : 'h');

/**
 * The shot now shows `rect`: its frame-dependent data (outline, camera path,
 * aim point, balloons outside the frame, shared composition) is cleared or
 * kept to what still lies inside; motion, duration, caption and sound stay.
 */
export function reframe(s: Shot, rect: Rect, balloons?: Rect[]): Shot {
  const pool = balloons ?? s.balloons ?? [];
  const kept = pool.filter((b) => inside(b, rect));
  const { shape: _shape, path: _path, focus: _focus, shared: _shared, inPage: _inPage, stage: _stage, ...rest } = s;
  void _shape; void _path; void _focus; void _shared; void _inPage; void _stage;
  // rows dropped by the staging belong to it; a stack from the Encyclopédie stays
  if (_stage) delete rest.cutout;
  return { ...rest, rect, balloons: kept.length ? kept : undefined, auto: undefined };
}

/** merge shot `b` into shot `a`: a keeps its motion and words, the durations add up so everything after stays on the voice */
export function mergeShots(a: Shot, b: Shot): Shot {
  const rect = unionRect(a.rect, b.rect);
  const pool = [...(a.balloons ?? []), ...(b.balloons ?? [])];
  const out = reframe(a, rect, pool);
  const text = [a.caption.text, b.caption.text].filter((x) => x.trim()).join(' ');
  return { ...out, duration: +(a.duration + b.duration).toFixed(2), caption: { ...a.caption, text } };
}

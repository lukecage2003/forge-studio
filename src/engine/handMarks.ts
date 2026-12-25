import { getStroke } from 'perfect-freehand';
import { along, roughEllipse } from '../vendor/rough/ellipse';
import type { Marked, Rect } from '../types';
import { hashSeed, rng } from './rng';

/**
 * A FELT PEN ON THE DRAWING — a circle, an arrow or a line that draws itself on the detail being talked about. The way
 * of the hand comes from rough (never quite round), the thickness of the stroke from perfect-freehand (it presses, it
 * leaves). Laid over the picture, which is untouched. In page pixels: the mark stays on its detail whatever the camera does.
 */
type Pt = [number, number];
/** the strokes of a mark, in the order the hand makes them; `width`: the pen, in page pixels */
export function strokesOf(m: Pick<Marked, 'form' | 'rect' | 'a'>, width: number): Pt[][] {
  const { rect: r } = m, rand = rng(hashSeed([m.form, r.x, r.y, r.w, r.h].join())), cx = r.x + r.w / 2, cy = r.y + r.h / 2, jit = (v: number) => (rand() - 0.5) * 2 * v;
  if (m.form === 'cercle') {
    // clear of what it shows, and never a dot
    const box = ringOf(r, width);
    return [roughEllipse(cx, cy, box.w, box.h, Math.min(box.w, box.h) * 0.022, rand)];
  }
  if (m.form === 'trait') {
    const y = r.y + r.h + width * 1.1, over = Math.min(r.w * 0.05, width * 3), bow = jit(width * 0.9);
    const line = (a: number, b: number, dy: number): Pt[] => along([[a, y + dy], [a, y + dy], [a + (b - a) * 0.35, y + dy + bow + jit(width * 0.3)], [a + (b - a) * 0.7, y + dy + bow * 0.5 + jit(width * 0.3)], [b, y + dy + jit(width * 0.5)], [b, y + dy]], 10);
    // a second stroke, shorter, back under the first: the hand insists
    return r.w > width * 14 ? [line(r.x - over, r.x + r.w + over, 0), line(r.x + r.w * 0.82, r.x + r.w * 0.22, width * 1.7)] : [line(r.x - over, r.x + r.w + over, 0)];
  }
  // the arrow: from the free side given by `a`, stops short of the detail, then the two strokes of its head
  const a = m.a ?? -Math.PI / 4, [tx, ty] = edgeAt(r, a, width * 1.6), len = arrowLength(width), bow = (rand() < 0.5 ? -1 : 1) * len * 0.12;
  const sx = tx + Math.cos(a) * len, sy = ty + Math.sin(a) * len, nx = -Math.sin(a) * bow, ny = Math.cos(a) * bow;
  const shaft = along([[sx, sy], [sx, sy], [sx + (tx - sx) * 0.35 + nx, sy + (ty - sy) * 0.35 + ny], [sx + (tx - sx) * 0.72 + nx * 0.7, sy + (ty - sy) * 0.72 + ny * 0.7], [tx, ty], [tx, ty]], 9);
  // the head turns with the end of the shaft
  const q = shaft[shaft.length - 7] ?? shaft[0], back = Math.atan2(q[1] - ty, q[0] - tx), head = width * 4.4;
  const side = (s: number): Pt[] => { const g = back + s * (0.56 + jit(0.05)), l = head * (1 + jit(0.08)), ex = tx + Math.cos(g) * l, ey = ty + Math.sin(g) * l; return along([[ex, ey], [ex, ey], [(ex + tx) / 2 + jit(width * 0.2), (ey + ty) / 2 + jit(width * 0.2)], [tx, ty], [tx, ty]], 6); };
  return [shaft, side(1), side(-1).reverse()];
}
/** the box of the ring around a detail */
export function ringOf(r: Rect, width: number): Rect {
  const w = Math.max(r.w * 1.22 + width * 2.6, width * 9), h = Math.max(r.h * 1.22 + width * 2.6, width * 9), W = Math.max(w, h * 0.55), H = Math.max(h, w * 0.4);
  return { x: r.x + r.w / 2 - W / 2, y: r.y + r.h / 2 - H / 2, w: W, h: H };
}
export const arrowLength = (width: number) => width * 15;
/** where a ray leaving the middle of `r` at this angle comes out of it, a little further */
export function edgeAt(r: Rect, a: number, more = 0): Pt {
  const c = Math.cos(a), s = Math.sin(a), k = Math.min(Math.abs(c) > 1e-6 ? r.w / 2 / Math.abs(c) : Infinity, Math.abs(s) > 1e-6 ? r.h / 2 / Math.abs(s) : Infinity) + more;
  return [r.x + r.w / 2 + c * k, r.y + r.h / 2 + s * k];
}
/** all the room a mark takes, pen included: what the camera keeps in the picture and the words keep off */
export function roomOf(m: Pick<Marked, 'form' | 'rect' | 'a'>, width: number): Rect {
  const all = strokesOf(m, width).flat(), xs = [...all.map((q) => q[0]), m.rect.x, m.rect.x + m.rect.w], ys = [...all.map((q) => q[1]), m.rect.y, m.rect.y + m.rect.h], x = Math.min(...xs) - width / 2, y = Math.min(...ys) - width / 2;
  return { x, y, w: Math.max(...xs) + width / 2 - x, h: Math.max(...ys) + width / 2 - y };
}

/** how long the hand takes, in seconds */
export const DRAW_TIME: Record<Marked['form'], number> = { cercle: 0.62, fleche: 0.5, trait: 0.5 };
/** the thickness of the pen for a view this wide (page px), whatever the format */
export const penFor = (vw: number, aspect: number) => (Math.min(1, 1 / aspect) * vw) * 0.0115;

const kept = new Map<string, Pt[][]>();
const shape = (pts: number[][]): Path2D => {
  const d = new Path2D();
  if (pts.length < 3) return d;
  d.moveTo(pts[0][0], pts[0][1]);
  // through the middle of each pair, as perfect-freehand's own drawing
  for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; d.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2); }
  d.closePath();
  return d;
};
/** the mark as the hand has made it `t` seconds after its start; the context is in page pixels */
export function drawMark(ctx: CanvasRenderingContext2D, m: Marked, t: number, width: number, color: string) {
  if (t <= 0) return;
  const key = [m.form, m.a ?? '', m.rect.x, m.rect.y, m.rect.w, m.rect.h, width.toFixed(2)].join();
  let all = kept.get(key);
  if (!all) { all = strokesOf(m, width); if (kept.size > 60) kept.clear(); kept.set(key, all); }
  const k = Math.min(1, t / DRAW_TIME[m.form]), size = all.map((l) => l.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0)), total = size.reduce((a, b) => a + b, 0);
  // the hand starts fast and slows down where it lands
  let left = total * (1 - (1 - k) ** 1.7);
  const done: Path2D[] = [];
  for (const [i, l] of all.entries()) {
    if (left <= 0) break;
    const whole = left >= size[i] - 1e-6; let n = l.length, run = 0;
    if (!whole) { n = 1; while (n < l.length) { const d = Math.hypot(l[n][0] - l[n - 1][0], l[n][1] - l[n - 1][1]); if (run + d > left) break; run += d; n++; } }
    left -= size[i];
    if (n < 2) continue;
    done.push(shape(getStroke(l.slice(0, n), { size: width, thinning: 0.42, smoothing: 0.6, streamline: 0.3, simulatePressure: true, start: { taper: width * 0.8, cap: true }, end: { taper: whole ? width * 1.6 : 0, cap: true }, last: whole })));
  }
  ctx.save(); ctx.lineJoin = 'round';
  // a dark edge first: seen on a white page as on a yellow sky
  ctx.strokeStyle = ctx.fillStyle = 'rgba(8,8,12,0.62)'; ctx.lineWidth = width * 0.5;
  for (const d of done) { ctx.fill(d); ctx.stroke(d); }
  ctx.fillStyle = color;
  for (const d of done) ctx.fill(d);
  ctx.restore();
}

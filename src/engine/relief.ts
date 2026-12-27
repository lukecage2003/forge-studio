/**
 * RELIEF — depth on the shots filmed inside the page. The figure of a panel is lifted onto its own layer
 * (engine/layers) and, while the camera travels, it moves a little more than its scenery, as what is close does
 * in front of a real lens; the scenery can also go soft behind it. The drawing is never repainted: pixels are
 * moved or blurred. Pure functions of the shot and the time, so preview = export.
 */
import type { Page, Project, Rect, Shot } from '../types';
import { FORMATS } from '../types';
import { evalPath, type View } from './camerapath';
import { clamp } from '../lib/util';

export interface Relief {
  /** the panel whose figure stands out, page pixels */
  rect: Rect;
  /** how far the figure leaves the page, 1 = as measured to look real */
  k: number;
  /** softness of the scenery behind the figure, 0..1 */
  blur?: number;
  /** the figure shown by hand: a frame and points, fractions of the panel (engine/samCut); absent: found by its face */
  by?: import('./samCut').Gestures;
}
const area = (r: Rect) => r.w * r.h;
const shared = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const boxOf = (v: View, aspect: number): Rect => ({ x: v.cx - v.vw / 2, y: v.cy - v.vw / aspect / 2, w: v.vw, h: v.vw / aspect });
const aspectOf = (p: Project) => { const f = FORMATS[p.format]; return f.w / f.h; };

/* a shot that goes on from the one before (same page, same frame) must start with the figure in its place */
const pins = new WeakMap<Shot[], Map<string, number>>();
/** 1: the shot starts where the one before stopped; 2: the next one starts where it stops; 3: both */
export function pinsOf(shots: Shot[]): Map<string, number> {
  const had = pins.get(shots); if (had) return had;
  const m = new Map<string, number>();
  for (let i = 1; i < shots.length; i++) {
    const a = shots[i - 1], b = shots[i], pa = a.path, pb = b.path;
    if (!pa?.length || !pb?.length || a.pageId !== b.pageId) continue;
    const A = pa[pa.length - 1], B = pb[0], tol = Math.max(A.vw, B.vw) * 0.03;
    if (Math.abs(A.cx - B.cx) > tol || Math.abs(A.cy - B.cy) > tol || Math.abs(A.vw - B.vw) > tol) continue;
    m.set(a.id, (m.get(a.id) ?? 0) | 2); m.set(b.id, (m.get(b.id) ?? 0) | 1);
  }
  pins.set(shots, m);
  return m;
}

/** where the figure is in its move, -1..1; 0 = exactly on the drawing */
export function phase(p: number, pin: number): number {
  const q = clamp(p, 0, 1), e = q * q * (3 - 2 * q);
  return pin === 3 ? Math.sin(Math.PI * q) * 0.6 : pin === 1 ? e : pin === 2 ? e - 1 : e * 2 - 1;
}

/** move, growth and softness at a moment of the shot (page pixels) */
export function reliefAt(shot: Shot, r: Relief, p: number, pin: number): { dx: number; dy: number; s: number; blur: number } {
  const keys = shot.path!, A = evalPath(keys, 0), B = evalPath(keys, 1), vw = Math.min(A.vw, B.vw);
  // what is close moves against the camera, never more than it: 2.6 % of the frame at the most
  const top = vw * 0.026 * r.k, give = (d: number) => Math.sign(d) * Math.min(top, Math.abs(d) * 0.12 * r.k);
  const f = phase(p, pin), zoom = clamp((A.vw - B.vw) / Math.max(A.vw, B.vw), -0.4, 0.4);
  const dx = -give(B.cx - A.cx) * f, dy = -give(B.cy - A.cy) * f;
  // pushing in, the figure comes forward faster than its scenery; pulling back, it returns to its place
  const g = pin === 3 ? 0 : zoom > 0 ? (pin === 2 ? 0 : clamp(p, 0, 1)) : pin === 1 ? 0 : 1 - clamp(p, 0, 1);
  const s = 1 + Math.abs(zoom) * 0.12 * r.k * g * g * (3 - 2 * g) + (2 * Math.hypot(dx, dy)) / Math.max(1, Math.min(r.rect.w, r.rect.h));
  const inn = clamp((p * shot.duration - 0.12) / 0.6, 0, 1), out = pin & 2 ? clamp(((1 - p) * shot.duration) / 0.45, 0, 1) : 1;
  const soft = Math.min(inn, out);
  return { dx, dy, s, blur: (r.blur ?? 0) * soft * soft * (3 - 2 * soft) };
}

/** the panel a travelling shot is about: the one that fills most of what the camera ends on */
export function panelOf(shot: Shot, pg: Page, aspect: number): Rect | null {
  if (!shot.path?.length) return null;
  const end = boxOf(evalPath(shot.path, 1), aspect), start = boxOf(evalPath(shot.path, 0), aspect);
  const list = pg.panels?.length ? pg.panels : shot.stage ? [shot.stage.aim] : [];
  const best = list.map((r) => ({ r, on: shared(r, end) / area(end), from: shared(r, start) / area(start) })).sort((a, b) => b.on - a.on)[0];
  // most of the frame, all along: a figure standing out of a panel the camera only crosses would look torn
  return best && best.on >= 0.5 && best.from >= 0.25 ? best.r : null;
}

/** the whole edit put in relief: where one panel holds the frame long enough to feel it. What was set by hand stays. */
export function withRelief(p: Project, k = 1): Project {
  if (p.look?.parallax === false) return p;
  const aspect = aspectOf(p), pages = new Map(p.pages.map((x) => [x.id, x]));
  let n = 0;
  const shots = p.shots.map((s) => {
    if (s.relief !== undefined || !s.path?.length || s.diagram || s.cutout || s.layout !== 'full' || s.duration < 1.1 || s.stage?.moment?.kind === 'grand') return s;
    const pg = s.pageId ? pages.get(s.pageId) : undefined, r = pg && panelOf(s, pg, aspect);
    if (!r) return s;
    n++;
    // the lens closes on the figure where the camera itself closes in on it
    const A = evalPath(s.path, 0), B = evalPath(s.path, 1), close = B.vw < A.vw * 0.88 && s.duration >= 1.6;
    return { ...s, relief: { rect: r, k, ...(close ? { blur: 0.6 } : {}) } };
  });
  return n ? { ...p, shots } : p;
}

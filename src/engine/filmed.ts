/**
 * WHAT A SHOT REALLY SHOWS. A staged shot holds the whole page and a camera that travels in it: judging it by its
 * `rect` would say « the whole page » every time. The controls look at the panel the camera is on, and at its view.
 */
import type { Page, Project, Rect, Shot } from '../types';
import { FORMATS } from '../types';

/** the panel the shot is about */
export const filmedPanel = (s: Shot): Rect => s.stage?.aim ?? s.rect;
/** where the camera ends up, in page pixels; the panel itself when the shot has no path of its own */
export function filmedView(p: Project, s: Shot): Rect {
  const k = s.path?.[s.path.length - 1], f = FORMATS[p.format];
  if (!k || s.cutout) return filmedPanel(s);
  const h = k.vw * f.h / f.w;
  return { x: k.cx - k.vw / 2, y: k.cy - h / 2, w: k.vw, h };
}
/** the camera moves enough for the eye to keep finding something new */
export function travels(s: Shot): boolean {
  const a = s.path?.[0], z = s.path?.[s.path.length - 1];
  return !!a && !!z && (Math.hypot(a.cx - z.cx, a.cy - z.cy) > 0.25 * Math.min(a.vw, z.vw) || Math.max(a.vw, z.vw) > 1.25 * Math.min(a.vw, z.vw));
}
/** share of the page on screen when the camera arrives */
export const shareOf = (p: Project, s: Shot, pg: Page): number => { const v = filmedView(p, s); return (Math.min(v.w, pg.width) * Math.min(v.h, pg.height)) / (pg.width * pg.height); };
/** how much two pictures are the same one: 1 the same, 0 nothing in common */
export function sameness(a: Rect, b: Rect): number {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)), i = w * h;
  return i / Math.max(1, a.w * a.h + b.w * b.h - i);
}

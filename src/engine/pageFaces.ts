/**
 * Drawn faces on comic pages: ./drawnFaces, or MediaPipe when it can't run (both local, free).
 * MediaPipe scans the page at several scales; a face is kept when it is found at
 * two scales or with high confidence (drawn emblems and masks rarely are).
 * The result only moves the camera's aim (`shot.focus`): the art is untouched.
 */
import type { Rect } from '../types';

export interface PageFace extends Rect { s: number; n: number; /** where this one looks, page px (engine/gaze) */ look?: { x: number; y: number } }
type Box = Rect & { s: number };

const iou = (a: Rect, b: Rect) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / (a.w * a.h + b.w * b.h - i);
};
const contains = (a: Rect, b: Rect) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2; return cx > a.x && cx < a.x + a.w && cy > a.y && cy < a.y + a.h; };

/** clusters raw detections from every scale; keeps confirmed faces only */
export function mergeFaces(boxes: Box[], minScore = 0.6, sure = 0.85): PageFace[] {
  const sorted = [...boxes].sort((a, b) => b.s - a.s), out: PageFace[] = [];
  for (const b of sorted) {
    const c = out.find((f) => iou(f, b) > 0.3 || (contains(f, b) && b.w < f.w * 1.6 && f.w < b.w * 1.6));
    if (c) { c.n++; continue; }
    out.push({ x: b.x, y: b.y, w: b.w, h: b.h, s: b.s, n: 1 });
  }
  return out.filter((f) => f.s >= minScore && (f.n >= 2 || f.s >= sure));
}

/** where the camera aims inside `rect` (0..1): the biggest confident face, slightly above its centre (eyes) */
export function faceFocus(rect: Rect, faces: PageFace[] | undefined): { x: number; y: number; face: PageFace } | null {
  const inside = (faces ?? []).filter((f) => contains(rect, f) && f.w < rect.w * 0.9);
  if (!inside.length) return null;
  const f = inside.sort((a, b) => b.w * b.h * (0.5 + b.s) - a.w * a.h * (0.5 + a.s))[0];
  const x = (f.x + f.w / 2 - rect.x) / rect.w, y = (f.y + f.h * 0.42 - rect.y) / rect.h;
  const cl = (v: number) => Math.min(0.92, Math.max(0.08, v));
  return { x: +cl(x).toFixed(3), y: +cl(y).toFixed(3), face: f };
}

/**
 * who the camera aims at in `rect` (0..1): the biggest face, or the character who fills the panel without a visible
 * one (a mask, a figure from behind) when he is clearly larger than anyone whose face shows; at the height of his eyes
 */
export function heroFocus(rect: Rect, pg?: { faces?: PageFace[]; bodies?: Rect[] }): { x: number; y: number; face?: PageFace } | null {
  const f = faceFocus(rect, pg?.faces), area = (r: Rect) => r.w * r.h;
  const here = (pg?.bodies ?? []).filter((b) => contains(rect, b)), hidden = here.filter((b) => !pg?.faces?.some((q) => contains(b, q))).sort((a, b) => area(b) - area(a))[0];
  if (!hidden) return f;
  // without his own outline, someone whose face shows takes about two faces across and five down
  const seen = f ? Math.min(...here.filter((b) => contains(b, f.face)).map(area), area(f.face) * 10) : area(rect) * 0.02;
  if (area(hidden) < seen * 2.5) return f;
  const cl = (v: number) => +Math.min(0.92, Math.max(0.08, v)).toFixed(3), head = Math.min(hidden.h * 0.4, Math.max(hidden.h * 0.1, hidden.w * 0.3));
  return { x: cl((hidden.x + hidden.w / 2 - rect.x) / rect.w), y: cl((hidden.y + head - rect.y) / rect.h) };
}

/** what the one the camera aims at looks at in this panel (shares of it), far enough to go there; null when nobody does, or when it is a balloon */
export function lookedAt(r: Rect, pg: { faces?: PageFace[]; letters?: Rect[] } | undefined, view: number): { x: number; y: number } | null {
  const f = faceFocus(r, pg?.faces)?.face, l = f?.look;
  if (!f || !l || l.x < r.x || l.x > r.x + r.w || l.y < r.y || l.y > r.y + r.h) return null;
  const away = Math.abs(l.x - f.x - f.w / 2);
  if (away < view * 0.3 || away < f.w * 0.9) return null;
  if (pg?.letters?.some((q) => l.x > q.x && l.x < q.x + q.w && l.y > q.y && l.y < q.y + q.h)) return null;
  return { x: +((l.x - r.x) / r.w).toFixed(3), y: +((l.y - r.y) / r.h).toFixed(3) };
}

/**
 * the room a frame leaves before a look (share of the panel, signed): someone who looks to the right stands a little to
 * the left, and the other way round. Two people who answer each other so keep each their side, without a drawing turned over.
 */
export function roomBefore(r: Rect, pg: { faces?: PageFace[] } | undefined, view: number): number {
  const f = faceFocus(r, pg?.faces)?.face, dx = f?.look ? f.look.x - f.x - f.w / 2 : 0;
  return f && Math.abs(dx) > f.w * 0.6 ? (Math.sign(dx) * Math.min(view * 0.14, Math.abs(dx) * 0.5)) / r.w : 0;
}

const whole = (f: PageFace): PageFace => ({ n: f.n, x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h), s: +f.s.toFixed(2) });
let noDrawn = false;
/** overlapping parts of a page whose panels are not known */
const parts = (W: number, H: number): Rect[] => [0, 1, 2].flatMap((j) => [0, 1].map((i) => ({ x: Math.round(i * W * 0.45), y: Math.round(j * H * 0.31), w: Math.round(W * 0.55), h: Math.round(H * 0.38) })));
/** the faces of a page: the detector that knows drawings, panel by panel after the whole page, else MediaPipe */
export async function detectPageFaces(img: CanvasImageSource & { width: number; height: number }, panels?: Rect[]): Promise<PageFace[]> {
  if (!noDrawn) {
    try {
      const D = await import('./drawnFaces'), { yieldToUI } = await import('./resources'), first = await D.drawnFaces(img, img.width, img.height);
      return [...first, ...(await D.closerFaces(img, panels?.length ? panels : parts(img.width, img.height), first, yieldToUI))].map(whole);
    }
    catch (e) { noDrawn = true; console.warn('Détecteur de visages dessinés indisponible, MediaPipe prend le relais :', (e as Error).message); }
  }
  return photoFaces(img);
}

/** the fallback: tiles the page at 1×1 to 4×4 (with overlap) so small drawn faces reach the model's size */
async function photoFaces(img: CanvasImageSource & { width: number; height: number }): Promise<PageFace[]> {
  const { faceDetector } = await import('./faces');
  const d = await faceDetector();
  const { yieldToUI } = await import('./resources');
  const W = img.width, H = img.height, boxes: Box[] = [];
  for (const g of [1, 2, 3, 4]) {
    const tw = g === 1 ? W : (W / g) * 1.25, th = g === 1 ? H : (H / g) * 1.25;
    const stx = g === 1 ? 0 : (W - tw) / (g - 1), sty = g === 1 ? 0 : (H - th) / (g - 1);
    for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
      await yieldToUI();
      const x0 = i * stx, y0 = j * sty, k = 640 / Math.max(tw, th);
      const c = document.createElement('canvas');
      c.width = Math.round(tw * k); c.height = Math.round(th * k);
      c.getContext('2d')!.drawImage(img, x0, y0, tw, th, 0, 0, c.width, c.height);
      for (const x of d.detect(c).detections) {
        const bb = x.boundingBox;
        if (bb) boxes.push({ x: x0 + bb.originX / k, y: y0 + bb.originY / k, w: bb.width / k, h: bb.height / k, s: x.categories?.[0]?.score ?? 0 });
      }
    }
  }
  return mergeFaces(boxes).map(whole);
}

/**
 * THE FIGURE OF A PANEL — its real outline. The drawn faces of the page say who is there (engine/drawnFaces) and
 * SAM 2.1 (engine/samCut) follows the line of the drawing around the biggest ones. A depth map alone cuts through
 * a head or an arm. A figure shown by hand (a frame and a point or two, kept in the project) always wins: masked
 * heroes have no face to find. Nothing sure: no figure, the shot stays flat.
 * Everything runs on this computer; the drawing is never changed, a mask only.
 */
import type { Rect } from '../types';
import type { PageFace } from './pageFaces';
import type { Gestures } from './samCut';

/** pure: the faces that carry the panel, as gestures for SAM (fractions of the panel), the biggest first */
export function promptsFor(faces: PageFace[], r: Rect): Gestures[] {
  const inPanel = faces.filter((f) => { const x = f.x + f.w / 2, y = f.y + f.h / 2; return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; })
    .sort((a, b) => b.w * b.h - a.w * a.h);
  if (!inPanel.length || inPanel[0].h < Math.min(r.w, r.h) * 0.07) return [];
  // the front row only: those behind belong to the scenery
  const front = inPanel.filter((f) => f.h >= inPanel[0].h * 0.72).slice(0, 3);
  return front.map((f) => {
    const cx = (f.x + f.w / 2 - r.x) / r.w, cy = (f.y + f.h / 2 - r.y) / r.h, h = f.h / r.h;
    // the face, then the chest under it when the panel shows it, inside the room a whole body takes (seven heads high)
    const w = f.w / r.w, x0 = Math.max(0, cx - w * 2.4), x1 = Math.min(1, cx + w * 2.4), y0 = Math.max(0, cy - h * 1.1), y1 = Math.min(1, cy + h * 6.6);
    return { box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, points: [{ x: cx, y: cy, keep: true }, ...[1.7, 2.6].map((k) => cy + h * k).filter((y) => y < 0.96).map((y) => ({ x: cx, y, keep: true }))] };
  });
}

/** pure: no face to find (a mask, a helmet, someone seen from behind): the largest whole body of the panel shows who is there (engine/bodies) */
export function bodyPrompt(bodies: Rect[], r: Rect): Gestures[] {
  const cut = (b: Rect) => { const x = Math.max(b.x, r.x), y = Math.max(b.y, r.y); return { x, y, w: Math.min(b.x + b.w, r.x + r.w) - x, h: Math.min(b.y + b.h, r.y + r.h) - y }; };
  const b = bodies.map((q) => ({ q, c: cut(q) })).filter(({ q, c }) => c.w > 0 && c.h > 0 && c.w * c.h > q.w * q.h * 0.7 && c.h > r.h * 0.34).map(({ c }) => c).sort((a, z) => z.w * z.h - a.w * a.h)[0];
  if (!b) return [];
  const f = { x: (b.x - r.x) / r.w, y: (b.y - r.y) / r.h, w: b.w / r.w, h: b.h / r.h };
  return [{ box: f, points: [0.22, 0.45].map((k) => ({ x: f.x + f.w / 2, y: f.y + f.h * k, keep: true })) }];
}

/** pure: masks of the front figures laid together; null when there is nothing clear, or no scenery left around */
export function together(masks: Float32Array[], min = 0.04, max = 0.72): Float32Array | null {
  const good = masks.filter((m) => { let n = 0; for (const v of m) if (v > 0.5) n++; const s = n / m.length; return s >= min && s <= max; });
  if (!good.length) return null;
  const out = Float32Array.from(good[0]);
  for (const m of good.slice(1)) for (let i = 0; i < out.length; i++) if (m[i] > out[i]) out[i] = m[i];
  let n = 0; for (const v of out) if (v > 0.5) n++;
  return n / out.length <= max ? out : null;
}

/** the figure(s) of a panel as a grey mask the size of the panel (1024 px at most), white = the figure; null: none */
export async function figureOf(key: string, img: CanvasImageSource, r: Rect, faces: PageFace[], shown?: Gestures, bodies?: Rect[]): Promise<HTMLCanvasElement | null> {
  const seen = shown ? [shown] : promptsFor(faces, r), prompts = seen.length ? seen : bodyPrompt(bodies ?? [], r);
  if (!prompts.length) return null;
  const { samMask, maskedPicture } = await import('./samCut');
  const k = Math.min(1, 1024 / Math.max(r.w, r.h)), src = document.createElement('canvas');
  src.width = Math.max(8, Math.round(r.w * k)); src.height = Math.max(8, Math.round(r.h * k));
  const sx = src.getContext('2d')!; sx.imageSmoothingQuality = 'high'; sx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, src.width, src.height);
  const masks: Float32Array[] = [];
  for (const q of prompts) { const m = await samMask('fig:' + key, src, q); if (m) masks.push(m); }
  const all = shown ? together(masks, 0.01, 0.9) : together(masks);
  if (!all) return null;
  // the outline of the masked picture, on black: read like a depth map cut in two
  const cut = maskedPicture(src, all), out = document.createElement('canvas'); out.width = src.width; out.height = src.height;
  const x = out.getContext('2d')!; x.drawImage(cut, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, out.width, out.height);
  x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#000'; x.fillRect(0, 0, out.width, out.height);
  return out;
}

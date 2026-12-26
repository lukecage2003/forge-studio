/**
 * DEEP RELIEF — a panel looked at from a little to the left, then to the right: every point of the drawing moves by its
 * own distance (depth map), not only the figure in front. The camera makes one slow turn and comes back, so the first
 * and the last frames are exactly the drawing. Lettering and balloons stay still, as printed.
 * Needs a depth map (engine/vision) and WebGL; without them the panel is simply shown.
 */
import type { Page, Project, Rect, Shot } from '../types';
import { drawGlTransition } from './gl';
import { getImage, notifyMedia, type ImageAsset } from './media';
import { depthMap } from './layers';

interface Deep { art: HTMLCanvasElement; depth: HTMLCanvasElement }
const cache = new Map<string, Deep | 'pending' | 'none'>();
const key = (p: Project, s: Shot) => { const g = p.pages.find((x) => x.id === s.pageId), r = s.rect; return g ? `${g.fine ?? g.mediaId}:${[r.x, r.y, r.w, r.h].map(Math.round).join(':')}` : ''; };

export function deepFor(p: Project, s: Shot): Deep | null { const v = cache.get(key(p, s)); return v && typeof v === 'object' ? v : null; }

export async function ensureDeep(p: Project, s: Shot, onLoad?: (pr: number) => void): Promise<void> {
  const g = p.pages.find((x) => x.id === s.pageId), k = key(p, s), page = g && getImage(g.mediaId);
  if (!g || !page) return;
  const had = cache.get(k);
  // looked at again: it goes last among those that may leave
  if (had) { if (typeof had === 'object') { cache.delete(k); cache.set(k, had); } return jobs.get(k); }
  const job = make3d(p, s, g, page, k, onLoad).finally(() => jobs.delete(k)); jobs.set(k, job);
  return job;
}
const jobs = new Map<string, Promise<void>>();
async function make3d(p: Project, s: Shot, g: Page, page: ImageAsset, k: string, onLoad?: (pr: number) => void): Promise<void> {
  cache.set(k, 'pending');
  const map = await depthMap(p, s, onLoad).catch(() => null);
  if (!map) { cache.set(k, 'none'); return; }
  const r = s.rect, fine = g.fine ? getImage(g.fine) : null, img = fine ?? page, q = fine ? fine.width / page.width : 1, z = Math.min(1, 1600 / Math.max(r.w * q, r.h * q));
  const make = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(8, Math.round(w)); c.height = Math.max(8, Math.round(h)); return { c, x: c.getContext('2d')! }; };
  const art = make(r.w * q * z, r.h * q * z), d = make(map.width, map.height);
  art.x.drawImage(img.img, r.x * q, r.y * q, r.w * q, r.h * q, 0, 0, art.c.width, art.c.height);
  d.x.drawImage(map, 0, 0);
  // the outline of a figure belongs to it: what is near spreads a little over what is far
  d.x.globalCompositeOperation = 'lighten';
  for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) d.x.drawImage(map, i * 1.6, j * 1.6);
  d.x.globalCompositeOperation = 'source-over';
  // half-way deep is the plane that never moves: lettering is laid there, with a soft slope around it
  const u = map.width / r.w; d.x.fillStyle = '#808080'; d.x.filter = `blur(${Math.max(1, map.width / 130)}px)`;
  for (const b of [...(g.letters ?? []), ...(s.balloons ?? [])] as Rect[]) { const m = Math.min(b.w, b.h) * 0.12; d.x.fillRect((b.x - m - r.x) * u, (b.y - m - r.y) * u, (b.w + m * 2) * u, (b.h + m * 2) * u); }
  cache.set(k, { art: art.c, depth: d.c });
  // a long video does not keep them all
  const ready = [...cache].filter(([, v]) => typeof v === 'object'); if (ready.length > 40) cache.delete(ready[0][0]);
  notifyMedia();
}

/** where the camera is, −1..1 on both axes, at `k` (0..1) of the shot: one turn that begins and ends on the drawing */
export function orbit(k: number, side: 1 | -1 = 1): [number, number] {
  const a = Math.PI * 2 * Math.min(1, Math.max(0, k));
  return [side * Math.sin(a) * (1 - 0.18 * Math.cos(a) ** 2), (1 - Math.cos(a)) * 0.22];
}
/** the widest shift between the nearest and the farthest point, share of the panel's short side */
export const DEEP = 0.04;

let buf: HTMLCanvasElement | null = null;
export function drawDeep(ctx: CanvasRenderingContext2D, D: Deep, r: Rect, [ox, oy]: [number, number]): void {
  const { width: w, height: h } = D.art, a = DEEP * Math.min(w, h);
  if (Math.abs(ox) < 0.002 && Math.abs(oy) < 0.002) return;
  buf ??= document.createElement('canvas');
  if (buf.width !== w || buf.height !== h) { buf.width = w; buf.height = h; }
  // up in the picture is up in the shader too
  if (drawGlTransition(buf.getContext('2d')!, 'DeepRelief', D.art, D.depth, 0, { sx: (ox * a) / w, sy: (oy * a) / h, px: 1 / w })) ctx.drawImage(buf, r.x, r.y, r.w, r.h);
}

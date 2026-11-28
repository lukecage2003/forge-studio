// Panel picking helpers for the auto edit: seeded choice, where a panel's subject is, how busy it is, thumbnails.
import type { Project, Rect } from '../types';
import { clamp } from '../lib/util';
import { getImage } from './media';

/* -------------------------------------------------------------- utils */

export function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Point of interest in a panel: centroid of the strongest detail, ignoring
 * flat balloons and the frame edges (where the eye goes: faces, hands, action).
 */
export function panelFocus(img: CanvasImageSource, r: Rect): { x: number; y: number } {
  const S = 64;
  const k = S / Math.max(r.w, r.h);
  const w = Math.max(8, Math.round(r.w * k)), h = Math.max(8, Math.round(r.h * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const L = (i: number) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const sat = (i: number) => { const a = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), b = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); return a ? (a - b) / a : 0; };
  const vals: { x: number; y: number; v: number }[] = [];
  for (let y = 2; y < h - 2; y++) for (let xx = 2; xx < w - 2; xx++) {
    const i = y * w + xx;
    if (L(i) > 235) continue; // balloons
    const g = Math.abs(L(i + 1) - L(i - 1)) + Math.abs(L(i + w) - L(i - w));
    vals.push({ x: xx / w, y: y / h, v: g * (0.6 + sat(i)) });
  }
  if (vals.length < 20) return { x: 0.5, y: 0.45 };
  vals.sort((a, b) => b.v - a.v);
  const top = vals.slice(0, Math.max(10, Math.floor(vals.length * 0.15)));
  const sw = top.reduce((a, p) => a + p.v, 0) || 1;
  const fx = top.reduce((a, p) => a + p.x * p.v, 0) / sw, fy = top.reduce((a, p) => a + p.y * p.v, 0) / sw;
  // stay reasonable: never push the camera into a corner
  return { x: clamp(0.5 + (fx - 0.5) * 0.85, 0.25, 0.75), y: clamp(0.5 + (fy - 0.5) * 0.85, 0.22, 0.75) };
}

/** How much there is to look at / read in a panel: edges + balloon-white area. */
export function panelLoad(img: CanvasImageSource, r: Rect): number {
  const S = 96;
  const c = document.createElement('canvas');
  const k = S / Math.max(r.w, r.h);
  c.width = Math.max(8, Math.round(r.w * k));
  c.height = Math.max(8, Math.round(r.h * k));
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const w = c.width, h = c.height;
  let edges = 0, white = 0;
  const L = (i: number) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let y = 1; y < h - 1; y++) {
    for (let xx = 1; xx < w - 1; xx++) {
      const i = y * w + xx;
      if (Math.abs(L(i + 1) - L(i - 1)) + Math.abs(L(i + w) - L(i - w)) > 60) edges++;
      if (L(i) > 235) white++;
    }
  }
  const n = (w - 2) * (h - 2);
  return clamp((edges / n) * 2.2 + (white / n) * 0.9, 0, 1.5);
}

export function panelThumb(project: Project, pageId: string, r: Rect, size = 384): string {
  const page = project.pages.find((p) => p.id === pageId)!;
  const a = getImage(page.mediaId)!;
  const k = size / Math.max(r.w, r.h);
  const c = document.createElement('canvas');
  c.width = Math.round(r.w * k);
  c.height = Math.round(r.h * k);
  c.getContext('2d')!.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8).split(',')[1];
}

/**
 * PANEL ALONE (project.alone): the frame shows only the panel the voice talks about (engine/pageMoves picks the
 * few moments where the camera travels over the page instead). The camera stays
 * inside it; a panel too small to fill the frame sharply, or a wide strip, lies on plain paper, never on the
 * rest of its page. Views and masks only: the drawing is untouched, and turning it off gives the page back.
 */
import type { Page, Project, Rect, Shot } from '../types';
import type { View } from './camerapath';
import { lowResPages } from './channelPro';

/** a composition the user made by hand inside the page stays as they made it */
export const isAlone = (p: Project, s: Shot) => !!p.alone && !!s.pageId && !s.cutout && !s.stage && s.layout === 'full' && !(s.shared && !s.auto) && !(s.inPage && p.alone !== 'always');

/** the panel the shot is in: a close-up made by the quick cuts stays inside its own panel */
export function aloneRect(p: Project, s: Shot): Rect {
  if (!s.auto || !/_cu\d*$/.test(s.id)) return s.rect;
  const r = s.rect, tol = 3;
  const inside = (p.pages.find((x) => x.id === s.pageId)?.panels ?? []).filter((q) => q.x <= r.x + tol && q.y <= r.y + tol && q.x + q.w >= r.x + r.w - tol && q.y + q.h >= r.y + r.h - tol);
  return inside.sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? r;
}

/**
 * A panel lifted out of its page and laid on the channel's ground: cut just inside its own line, or a thread of white
 * paper stays along its edges (a detected panel is a few pixels too large, a scan never quite straight). `k`: how much
 * it is a card, 1 framed, 0 once it fills the screen (its camera keeps off the edges by itself, engine/alternate).
 */
export function trimmed(p: Project, s: Shot, k = 1): Rect {
  const r = s.rect, pg = p.pages.find((x) => x.id === s.pageId), w = pg?.width;
  if (!w || k <= 0 || p.background !== 'chaine' || !s.stage?.plain || s.stage.mix?.to || s.shape?.length) return r;
  const e = Math.min(w * 0.0075, Math.min(r.w, r.h) * 0.03) * Math.min(1, k);
  // less on a side where a balloon comes close to the line: its last letters are worth more than a clean edge
  const near = (pg?.letters ?? []).filter((q) => q.x + q.w / 2 > r.x && q.x + q.w / 2 < r.x + r.w && q.y + q.h / 2 > r.y && q.y + q.h / 2 < r.y + r.h);
  const off = (gap: (q: Rect) => number) => near.reduce((v, q) => Math.min(v, Math.max(e * 0.4, gap(q))), e);
  const x0 = off((q) => q.x - r.x), y0 = off((q) => q.y - r.y), x1 = off((q) => r.x + r.w - q.x - q.w), y1 = off((q) => r.y + r.h - q.y - q.h);
  return { x: r.x + x0, y: r.y + y0, w: r.w - x0 - x1, h: r.h - y0 - y1 };
}

/**
 * the shot's own view `v`, brought inside the panel `r`. `widest` is the widest view of the shot (its zoom keeps
 * its proportions), `minVw` the narrowest view still sharp. At least half of a long panel is always in the frame.
 */
export function aloneView(v: View, r: Rect, aspect: number, minVw: number, widest = v.vw, focus?: { x: number; y: number }): View {
  const cover = Math.min(r.w, r.h * aspect), whole = Math.max(r.w, r.h * aspect);
  const half = r.w / r.h > aspect ? r.w * 0.5 : Math.min(r.w, r.h * 0.5 * aspect);
  const base = Math.min(Math.max(cover, half, minVw), Math.max(whole * 1.04, cover));
  // paper already shows around the panel: a little room to move; edge to edge: never wider than the panel
  const top = base > cover + 1 ? base * 1.08 : base;
  const vw = Math.min(top, Math.max(Math.min(minVw, base), top * (v.vw / Math.max(widest, v.vw))));
  const place = (c: number, start: number, size: number, was: number, now: number, f?: number) => {
    if (size <= now) return start + size / 2;
    const span = size - was;
    // travelling: the same progress along the panel; the whole side was in view: aim at the point of interest
    const u = span > 1 ? Math.min(1, Math.max(0, (c - start - was / 2) / span)) : null;
    const to = u !== null ? start + now / 2 + u * (size - now) : f !== undefined ? start + f * size : c;
    return Math.min(start + size - now / 2, Math.max(start + now / 2, to));
  };
  return { cx: place(v.cx, r.x, r.w, v.vw, vw, focus?.x), cy: place(v.cy, r.y, r.h, v.vw / aspect, vw / aspect, focus?.y), vw };
}

/** what the renderer can't undo by itself: whole-page openings, panels lit inside their whole page, automatic grids */
export function withPanelsAlone(p: Project): Project {
  const shots: Shot[] = [];
  let extra = 0, enter: Pick<Shot, 'transition' | 'transitionDur'> | null = null;
  for (const [i, s] of p.shots.entries()) {
    const next = p.shots[i + 1];
    if (s.auto && s.id.endsWith('_page') && next?.id === s.id.slice(0, -5)) { extra = s.duration; enter = { transition: s.transition, transitionDur: s.transitionDur }; continue; }
    let x = s;
    if (enter) { const duration = +(s.duration + extra).toFixed(3); x = { ...x, ...enter, duration, auto: x.auto && { ...x.auto, duration } }; enter = null; extra = 0; }
    if (x.auto && (x.layout === 'grid' || x.layout === 'page')) x = { ...x, layout: 'full', group: undefined, auto: { ...x.auto, layout: 'full' } };
    if (x.inPage) x = { ...x, inPage: undefined };
    shots.push(x);
  }
  return { ...p, alone: p.alone || true, shots };
}

/**
 * pages too small to be sharp are left out of the edit, as long as sharp ones remain. Left out once only: a page
 * the user puts back stays in. A page the script itself names is kept (the sentence is about it).
 * `enlarged`: Forge can draw the small pages twice as large afterwards, so only those still too small then are left out.
 * They must be the exception: when most of the comic is that size, that is simply its definition, and leaving it out
 * would tell the whole story on the one or two larger pages (a title spread).
 */
export function withoutBlurryPages(p: Project, enlarged = false): { project: Project; out: Page[]; kept: number } {
  const cited = new Set((p.scriptCues ?? []).map((c) => c.page.replace(/\.jpe?g$/i, '')));
  // a page that will be sharp once drawn twice as large (engine/upscale) is a page like the others
  const low = new Set(lowResPages(p, enlarged ? 750 : undefined).map((x) => x.id));
  const out = p.pages.filter((x) => low.has(x.id) && !x.blurSkip && !x.locked && !cited.has(x.name.replace(/\.jpe?g$/i, '')));
  const sharp = p.pages.some((x) => !x.skip && !low.has(x.id));
  const left = p.pages.filter((x) => !x.skip && !out.includes(x)).length;
  if (!out.length) return { project: p, out: [], kept: sharp ? 0 : low.size };
  if (!sharp || out.length > left) return { project: p, out: [], kept: low.size };
  return { project: { ...p, pages: p.pages.map((x) => (out.includes(x) ? { ...x, skip: true, blurSkip: true } : x)) }, out, kept: 0 };
}

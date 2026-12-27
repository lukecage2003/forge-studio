/**
 * THE PHOTO CAROUSEL — the story in eight pictures to swipe: the opening panel with its hook, then the strongest panel of each
 * part of the story with the sentence that was said on it, and a question to end on. Every word is the script's. Pure.
 */
import type { Project, Rect, Shot } from '../types';
import { comicNames } from './lexicon';
import { narration } from './narration';
import { pinnedComments } from './pinned';
import { hookOf } from './publish';
import { layoutShots } from './timeline';

export interface Slide { shot: string; pageId: string; rect: Rect; shape?: Shot['shape']; text: string; role: 'accroche' | 'histoire' | 'question' }
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'");
const STRONG = /\b(never|nobody|secrets?|truth|kill\w*|die[sd]?|dead|death|destroy\w*|betray\w*|jamais|personne|verites?|tuer?|tuee?s?|mort\w*|meur\w*|detrui\w*|dispar\w*|trahi\w*|explose\w*|seul\w*|dernier\w*|dernieres?)\b/;
/** a sentence short enough to be read in a glance: cut on a comma, otherwise on a word */
export function shorten(s: string, max = 110): string {
  const t = s.replace(/\s+/g, ' ').trim(); if (t.length <= max) return t;
  const cut = Math.max(...[', ', ' ; ', ' : ', ' — '].map((x) => t.lastIndexOf(x, max - 1))); if (cut > max * 0.45) return `${t.slice(0, cut).replace(/[\s,;:—]+$/, '')}…`;
  return `${t.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[\s,;:—]+$/, '')}…`;
}
const same = (a: { pageId: string; rect: Rect }, b: { pageId: string; rect: Rect }) => { if (a.pageId !== b.pageId) return false; const w = Math.min(a.rect.x + a.rect.w, b.rect.x + b.rect.w) - Math.max(a.rect.x, b.rect.x), h = Math.min(a.rect.y + a.rect.h, b.rect.y + b.rect.h) - Math.max(a.rect.y, b.rect.y); return w > 0 && h > 0 && w * h > 0.4 * Math.min(a.rect.w * a.rect.h, b.rect.w * b.rect.h); };

/** a strip as wide as the page would be a thin band on a photo: only the part around its main face, or its figure, is kept */
export function closeOn(p: Project, s: { pageId: string; rect: Rect }, widest: number): Rect | null {
  const r = s.rect, pg = p.pages.find((g) => g.id === s.pageId); if (!pg || r.w / r.h <= widest) return null;
  const inside = (l?: Rect[]) => (l ?? []).filter((f) => f.x + f.w / 2 > r.x && f.x + f.w / 2 < r.x + r.w && f.y + f.h / 2 > r.y && f.y + f.h / 2 < r.y + r.h).sort((a, b) => b.w * b.h - a.w * a.h)[0], f = inside(pg.faces) ?? inside(pg.bodies), w = r.h * widest, cx = f ? f.x + f.w / 2 : r.x + r.w / 2;
  let x = Math.min(r.x + r.w - w, Math.max(r.x, cx - w / 2));
  // no balloon cut in two when a small move keeps it whole, or leaves it out
  for (const b of (pg.letters ?? []).filter((q) => q.y < r.y + r.h && q.y + q.h > r.y)) for (const e of [x, x + w]) if (b.x < e && b.x + b.w > e) { const left = e - b.x - b.w, right = e - b.x, d = Math.abs(left) < Math.abs(right) ? -left : -right, nx = Math.min(r.x + r.w - w, Math.max(r.x, x + d)); if (Math.abs(nx - x) < w * 0.2 && (!f || (f.x > nx && f.x + f.w < nx + w))) x = nx; }
  return { x, y: r.y, w, h: r.h };
}
export function carouselOf(p: Project, n = 8): Slide[] {
  const S = narration(p).sentences, names = comicNames(p).filter((x) => x.strong).map((x) => plain(x.name)), timed = layoutShots(p).filter((t) => t.shot.pageId && !t.shot.diagram); if (!timed.length) return [];
  type C = Slide & { t: number; v: number };
  const all: C[] = timed.flatMap((t): C[] => {
    const s = t.shot, mid = t.start + s.duration / 2, q = S.find((x) => x.s <= mid && x.e + 0.4 > mid) ?? S.reduce<(typeof S)[number] | undefined>((b, x) => (!b || Math.abs((x.s + x.e) / 2 - mid) < Math.abs((b.s + b.e) / 2 - mid) ? x : b), undefined), pg = p.pages.find((g) => g.id === s.pageId); if (!pg) return [];
    // the panel as it is drawn, not the part of it a close shot films
    const own = (pg.panels ?? []).find((r) => same({ pageId: pg.id, rect: r }, { pageId: pg.id, rect: s.rect }) && r.w * r.h >= s.rect.w * s.rect.h * 0.9), rect = own ? { x: own.x, y: own.y, w: own.w, h: own.h } : s.rect;
    const text = q ? shorten(q.text) : '', k = plain(text), words = text.split(' ').length, faces = (pg.faces ?? []).filter((f) => f.x + f.w / 2 > rect.x && f.x + f.w / 2 < rect.x + rect.w && f.y + f.h / 2 > rect.y && f.y + f.h / 2 < rect.y + rect.h).length, big = (rect.w * rect.h) / (pg.width * pg.height), a = rect.w / rect.h;
    const v = (STRONG.test(k) ? 1.5 : 0) + (names.some((x) => k.includes(x)) ? 1 : 0) + (words >= 4 && words <= 16 ? 1 : 0) + (text.endsWith('…') ? -0.7 : 0) + (s.stage?.full ? 1 : 0) + (faces ? 0.8 : 0) + Math.min(1.5, big * 4) - (a > 3 || a < 0.3 ? 1.2 : 0);
    return [{ shot: s.id, pageId: pg.id, rect, ...(rect === s.rect && s.shape ? { shape: s.shape } : {}), text, role: 'histoire', t: mid, v }];
  });
  if (!all.length) return [];
  const out: C[] = [{ ...all[0], role: 'accroche', text: shorten(hookOf(p) || S[0]?.text || p.name, 90) }], T0 = all[0].t, T = Math.max(...all.map((c) => c.t)) + 0.01, beats = Math.max(1, Math.min(n - 2, all.length - 1));
  for (let k = 0; k < beats; k++) {
    const a = T0 + ((T - T0) * k) / beats, b = T0 + ((T - T0) * (k + 1)) / beats, best = all.filter((c) => c.t > a + 1e-6 && c.t <= b && !out.some((o) => same(o, c) || o.text === c.text)).sort((x, y) => y.v - x.v || x.t - y.t)[0];
    if (best && best.text) out.push(best);
  }
  const last = [...all].reverse().find((c) => !out.some((o) => same(o, c))) ?? all[all.length - 1], ask = pinnedComments(p)[0]?.text.replace(/\s*👇$/, '');
  if (ask && all.length > 1) out.push({ ...last, role: 'question', text: ask });
  return out.slice(0, n).map(({ t: _t, v: _v, ...s }) => { const near = closeOn(p, s, s.role === 'histoire' ? 1.9 : 1.15); if (!near) return s; const { shape: _s, ...rest } = s; return { ...rest, rect: near }; });
}
/** where the panel and its words stand on a picture: together in the part the buttons of the application leave free */
export function slideBoxes(a: number, W: number, H: number, textH: number, role: Slide['role']): { panel: Rect; text: number } {
  const tall = H / W > 1.5, top = H * (tall ? 0.075 : 0.05), floor = H * (tall ? 0.8 : 0.95), gap = H * 0.028, room = floor - top - gap - textH, wide = W * (role === 'accroche' ? 0.93 : 0.88);
  const w = Math.min(wide, room * a), h = w / a, y = top + (floor - top - (h + gap + textH)) / 2;
  return { panel: { x: (W - w) / 2, y, w, h }, text: y + h + gap };
}
export const SLIDE_SIZES = { tiktok: { w: 1080, h: 1920 }, instagram: { w: 1080, h: 1350 } } as const;

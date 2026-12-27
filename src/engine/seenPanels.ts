/**
 * PANELS ALREADY SHOWN IN AN EARLIER VIDEO — a picture is known by a print of 64 bits: its shape in light and shade, the same
 * on another scan of the same issue. A new video that shows a panel an old one has shown takes another one meant for the same
 * sentence, when there is one. A video remade on the same story is no repeat: its panels are left alone. Pure.
 */
import type { Project, Rect, Shot } from '../types';

export interface PastPanels { p: string; name: string; at: string; /** 16 hexadecimal digits, then the shape of the panel (w/h, in twentieths) */ h: string[] }
/** print of a picture reduced to 9 × 8 greys; null when it holds nothing to recognise */
export function printOf(grey: ArrayLike<number>, ratio: number): string | null {
  let lo = 255, hi = 0; for (let i = 0; i < 72; i++) { lo = Math.min(lo, grey[i]); hi = Math.max(hi, grey[i]); }
  if (hi - lo < 28) return null;
  let s = ''; for (let y = 0; y < 8; y++) for (let k = 0; k < 2; k++) { let n = 0; for (let b = 0; b < 4; b++) { const i = y * 9 + k * 4 + b; n = n * 2 + (grey[i] > grey[i + 1] ? 1 : 0); } s += n.toString(16); }
  return s + ':' + Math.round(Math.min(9, ratio) * 20);
}
const BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
export function alike(a: string, b: string): boolean {
  const [x, r] = a.split(':'), [y, q] = b.split(':'); if (Math.abs(+r - +q) > Math.max(+r, +q) * 0.12) return false;
  let n = 0; for (let i = 0; i < 16; i++) { n += BITS[parseInt(x[i], 16) ^ parseInt(y[i], 16)]; if (n > 7) return false; } return true;
}
export type PrintOf = (pageId: string, rect: Rect) => string | null;
export interface Repeat { shot: string; /** the earlier video */ name: string; at: string; /** what may be shown instead */ instead: { pageId: string; rect: Rect } | null }
const place = (page: string, r: Rect) => `${page}:${Math.round(r.x / 12)}:${Math.round(r.y / 12)}:${Math.round(r.w / 12)}`;

/** the panels of this edit that an earlier video has shown */
export function repeats(p: Project, print: PrintOf, past: PastPanels[]): Repeat[] {
  const mine = p.shots.filter((s) => s.pageId && !s.diagram && !s.id.startsWith('rcp_')).map((s) => ({ s, h: print(s.pageId!, s.rect) })).filter((q): q is { s: Shot; h: string } => !!q.h); if (!mine.length) return [];
  const all = new Set(mine.map((q) => q.h)), old = past.filter((v) => v.p !== p.id && v.p !== p.previous && v.p !== p.twin?.from).filter((v) => [...all].filter((h) => v.h.some((k) => alike(h, k))).length < Math.max(3, all.size * 0.4));
  const seen = (h: string) => old.find((v) => v.h.some((k) => alike(h, k))), used = new Set(p.shots.filter((s) => s.pageId).map((s) => place(s.pageId!, s.rect))), out: Repeat[] = [];
  for (const { s, h } of mine) {
    const v = seen(h); if (!v) continue;
    // what a character says in his balloon has no other picture; a panel put there by hand is meant
    const free = !!s.match && !s.match.quote && (!s.match.first || (s.match.first.pageId === s.pageId && Math.abs(s.match.first.rect.x - s.rect.x) < 3 && Math.abs(s.match.first.rect.y - s.rect.y) < 3));
    const instead = (free && (s.match!.altPanels ?? []).find((a) => { if (used.has(place(a.pageId, a.rect))) return false; const k = print(a.pageId, a.rect); return !!k && !seen(k); })) || null;
    if (instead) used.add(place(instead.pageId, instead.rect));
    out.push({ shot: s.id, name: v.name, at: v.at, instead: instead && { pageId: instead.pageId, rect: instead.rect } });
  }
  return out;
}
/** other panels in their place, where one was found */
export function renewed(p: Project, l: Repeat[]): Project {
  const by = new Map(l.filter((r) => r.instead).map((r) => [r.shot, r])); if (!by.size) return p;
  return { ...p, shots: p.shots.map((s) => { const r = by.get(s.id); return r ? { ...s, pageId: r.instead!.pageId, rect: { ...r.instead!.rect }, path: undefined, focus: undefined, zone: undefined, shape: undefined, balloons: undefined, group: undefined, relief: undefined, ...(s.stage ? { stage: undefined } : {}), match: s.match && { ...s.match, first: undefined, altPanels: [{ pageId: s.pageId!, rect: s.rect, why: `déjà dans « ${r.name} »` }, ...(s.match.altPanels ?? []).filter((a) => a.pageId !== r.instead!.pageId || a.rect !== r.instead!.rect)] }, why: `autre case : la première était déjà dans « ${r.name} »` } : s; }) };
}

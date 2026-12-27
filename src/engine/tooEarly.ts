import type { Project, Rect, Shot } from '../types';
import { layoutShots } from './timeline';
import { subjectOf } from './subject';

/**
 * A PANEL THAT TELLS WHAT COMES NEXT — the voice is on page 13 and, for want of a better match, the picture comes from
 * page 19: whoever watches sees the end before it is told. In a story, such a panel gives its place to its best rival
 * from the pages already reached. A panel Forge or the user is sure of stays (« plus tard, il… »), so do the opening
 * (it announces on purpose) and a balloon read aloud. Pure.
 */
export const EARLY = { /** seconds of opening left alone */ from: 8, /** pages ahead */ pages: 3, /** surer than this, it stays */ sure: 0.6, /** shots looked at after this one to know where the story is */ next: 12 };

export interface Early { id: string; start: number; /** 0-based pages: the one shown, and where the story is */ page: number; now: number; instead: { pageId: string; rect: Rect } | null }
export function tooEarly(p: Project): Early[] {
  if (subjectOf(p) !== 'recit') return [];
  const at = new Map(p.pages.map((g, i) => [g.id, i])), timed = layoutShots(p), page = (s: Shot) => (s.pageId && !s.diagram ? at.get(s.pageId) ?? null : null), out: Early[] = [];
  timed.forEach((t, i) => {
    const s = t.shot, here = page(s), m = s.match;
    if (here === null || !m || m.conf >= EARLY.sure || t.start < EARLY.from || s.stage?.asked || (m.heard && !m.heard.off) || !s.auto) return;
    const later = timed.slice(i + 1, i + 1 + EARLY.next).map((x) => page(x.shot)).filter((v): v is number => v !== null).sort((a, b) => a - b);
    // at the end there is nothing left to give away
    if (later.length < 5) return;
    const now = later[Math.floor(later.length / 2)];
    if (here - now < EARLY.pages) return;
    const instead = (m.altPanels ?? []).filter((a) => { const k = at.get(a.pageId); return k !== undefined && k <= now + 1 && now - k < 6 && !p.pages[k].skip; })[0] ?? null;
    out.push({ id: s.id, start: t.start, page: here, now, instead: instead && { pageId: instead.pageId, rect: instead.rect } });
  });
  return out;
}

/** the edit before its staging, those panels replaced where a rival is known; the one taken away stays among the choices */
export function notTooEarly(p: Project): { project: Project; n: number } {
  const swap = new Map(tooEarly(p).filter((e) => e.instead).map((e) => [e.id, e]));
  if (!swap.size) return { project: p, n: 0 };
  return { n: swap.size, project: { ...p, shots: p.shots.map((s) => {
    const e = swap.get(s.id); if (!e) return s;
    const a = e.instead!, m = s.match!, rest = (m.altPanels ?? []).filter((x) => x.pageId !== a.pageId || x.rect.x !== a.rect.x || x.rect.y !== a.rect.y);
    return { ...s, pageId: a.pageId, rect: { ...a.rect }, path: undefined, focus: undefined, zone: undefined, shape: undefined, balloons: undefined, group: undefined, match: { ...m, why: `la première choisie, page ${e.page + 1}, montrait trop tôt la suite`, altPanels: [{ pageId: s.pageId!, rect: { ...s.rect }, why: 'la première choisie' }, ...rest] } };
  }) } };
}

/**
 * WHAT THE USER'S OWN CLAUDE DECIDED (src/claude) — for each sentence, the panels it chose after looking at the pages, the
 * camera move, the style, and why. Kept in the project: an edit made again starts from it. What the user corrected
 * by hand (engine/corrections) always comes before it. Pure module.
 */
import type { Pointed, Project, Rect, Shot } from '../types';
import { overlap, panelOf, plain, settled } from './corrections';
import type { MixKind } from './mix';

/** the panels of a page, in reading order: the page's own list once an edit was made (its shots are then only the ones shown) */
export const panelsOf = (p: Project, pageId: string): Rect[] => {
  const g = p.pages.find((x) => x.id === pageId);
  return g?.panels?.length ? g.panels : p.shots.filter((s) => s.pageId === pageId && !s.diagram).map(panelOf);
};
/**
 * An edit made again starts from every panel of the pages, not from the few shown in the last edit. What was read in a
 * panel stays with it; a frame drawn by hand is offered too. A project never edited is given back as it is.
 */
export function panelsBack(p: Project): Project {
  if (!p.shots.some((s) => s.pageId && (s.match || s.stage))) return p;
  const pages = p.pages.filter((g) => g.panels?.length);
  const back = pages.flatMap((g) => {
    const mine = p.shots.filter((s) => s.pageId === g.id && !s.diagram), all = g.panels!, own = mine.filter((s) => !s.auto && !s.stage && !all.some((r) => overlap(r, s.rect) >= 0.5));
    return [...all, ...own.map((s) => s.rect)].map((rect, i): Shot => {
      const s = mine.find((x) => overlap(panelOf(x), rect) >= 0.7);
      return { id: `${g.id}_c${i}`, pageId: g.id, rect, layout: 'full', framing: 'fit', motion: 'auto', intensity: 0.6, duration: 2.5, transition: 'cut', transitionDur: 0.3, shake: 0, caption: s?.caption ?? { text: '', ...p.defaultCaption }, text: s?.text, desc: s?.desc, seen: s?.seen, chars: s?.chars };
    });
  });
  return { ...p, shots: [...p.shots.filter((s) => !s.pageId || !pages.some((g) => g.id === s.pageId)), ...back] };
}

/** who chose, written on the shot (Shot.match.by) */
export const CLAUDE = 'Claude';
export type CamMove = NonNullable<NonNullable<Shot['match']>['move']>;
export interface Spot { pageId: string; rect: Rect }
/** a detail of the first panel to draw on: its name in English for the finder, about where it is (page px), at which words */
export interface Show { thing?: string; box?: Rect; form?: Pointed['form']; words?: string }
export interface Directed { show?: Show; said: string; /** a sentence said several times: which one (0 = the first) */ n?: number; /** the first one is shown first, the others follow it when the sentence is long */ spots: Spot[]; sure: number; why?: string; move?: CamMove; /** the voice repeats what a balloon of this panel says */ quote?: true; /** … that line, as written in the balloon, and the words of the voice that repeat it (the whole sentence without them) */ balloon?: string; words?: string; /** a style of engine/mix, or the panel alone */ style?: MixKind | 'seule' }
const MAX = 400;

/** these decisions added to the project, each in place of the one its sentence had */
export function withDirected(p: Project, list: Directed[]): Project {
  const key = (d: Directed) => `${d.n ?? 0}|${plain(d.said)}`, keys = new Set(list.map(key));
  return { ...p, directed: [...(p.directed ?? []).filter((d) => !keys.has(key(d))), ...list].slice(-MAX) };
}

export interface Direction { panels: number[]; sure: number; why?: string; move?: CamMove; quote?: true; balloon?: string; words?: string }
/** sentence index → the panels decided for it (indexes in the list given); a panel that is no longer there is left out */
export function directedPlan(directed: Directed[] | undefined, sentences: string[], panels: { pageId?: string | null; rect: Rect }[]): Map<number, Direction> {
  const out = new Map<number, Direction>();
  if (!directed?.length) return out;
  const find = (s: Spot) => { const b = panels.map((q, j) => ({ j, v: q.pageId === s.pageId ? overlap(q.rect, s.rect) : 0 })).sort((a, c) => c.v - a.v)[0]; return b && b.v >= 0.5 ? b.j : -1; };
  const text = sentences.map(plain);
  for (const d of directed) {
    const list = d.spots.map(find).filter((j) => j >= 0);
    if (!list.length) continue;
    const same = text.flatMap((t, i) => (t === plain(d.said) ? [i] : []));
    // a new transcription changes a word or two: the sentence is then found as the user's own corrections are
    const at = same[d.n ?? 0] ?? [...settled([{ said: d.said, pageId: d.spots[0].pageId, rect: d.spots[0].rect }], sentences, panels).keys()][0];
    if (at !== undefined && !out.has(at)) out.set(at, { panels: [...new Set(list)], sure: d.sure, ...(d.why ? { why: d.why } : {}), ...(d.move ? { move: d.move } : {}), ...(d.quote ? { quote: d.quote } : {}), ...(d.balloon ? { balloon: d.balloon } : {}), ...(d.words ? { words: d.words } : {}) });
  }
  return out;
}

/** which time a sentence is said, for a list where some come back */
export function timesSaid(sentences: string[]): number[] {
  const seen = new Map<string, number>();
  return sentences.map((s) => { const k = plain(s), n = seen.get(k) ?? 0; seen.set(k, n + 1); return n; });
}
/** the shot each asked style goes on: the first one of its sentence */
export function styledShots(p: Project): { id: string; style: MixKind | 'seule' }[] {
  const by = new Map((p.directed ?? []).filter((d) => d.style).map((d) => [`${d.n ?? 0}|${plain(d.said)}`, d.style!]));
  const first = p.shots.filter((s, i) => s.match && p.shots[i - 1]?.match?.sentence !== s.match.sentence), n = timesSaid(first.map((s) => s.match!.sentence));
  return first.flatMap((s, i) => { const style = by.get(`${n[i]}|${plain(s.match!.sentence)}`); return style ? [{ id: s.id, style }] : []; });
}

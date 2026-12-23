import type { Project } from '../types';
import { overlap, panelOf } from './corrections';

/**
 * EACH AI JUDGED ON YOUR FINISHED VIDEOS. At each export: of the panels it chose, how many did you keep? With enough
 * of them, the AI you correct least goes first, and one that does worse than Forge's own match is only asked for
 * the sentences where that match hesitates. No evidence, no change. Counts only, in this browser.
 * (Idea of OpenJarvis' learned router: routes follow traces, past a number of samples; no code taken.)
 */
export const LOCAL = 'Forge';
/** p: project, by: name of the AI, n: panels it chose, kept: those still there at the export */
export interface Mark { p: string; by: string; n: number; kept: number }
export interface Rate { by: string; n: number; videos: number; rate: number }
const KEY = 'forge.trust', MAX = 600, MIN = 40, VIDEOS = 2, GAP = 0.08;

export function marksOf(p: Project): Mark[] {
  const m = new Map<string, Mark>();
  for (const s of p.shots) {
    const first = s.match?.first;
    if (!first || !s.pageId) continue;
    const by = s.match!.by ?? LOCAL, r = m.get(by) ?? { p: p.id, by, n: 0, kept: 0 };
    r.n++; if (first.pageId === s.pageId && overlap(first.rect, panelOf(s)) >= 0.5) r.kept++;
    m.set(by, r);
  }
  return [...m.values()];
}
export const marks = (): Mark[] => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
/** a new export of the same project replaces what was counted for it */
export function noteTrust(p: Project) {
  const add = marksOf(p);
  if (add.length) try { localStorage.setItem(KEY, JSON.stringify([...marks().filter((x) => x.p !== p.id), ...add].slice(-MAX))); } catch { /* storage blocked */ }
}
export function forgetTrust() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }

export function rates(list = marks()): Rate[] {
  return [...new Set(list.map((m) => m.by))].map((by) => {
    const mine = list.filter((m) => m.by === by), n = mine.reduce((a, m) => a + m.n, 0);
    return { by, n, videos: new Set(mine.map((m) => m.p)).size, rate: n ? mine.reduce((a, m) => a + m.kept, 0) / n : 0 };
  }).sort((a, b) => b.rate - a.rate || b.n - a.n);
}
const proven = (list: Rate[], by: string) => { const r = list.find((x) => x.by === by); return r && r.n >= MIN && r.videos >= VIDEOS ? r : null; };
/** the same services; one moves ahead of the one before it only when both are proven and the gap is clear */
export function byTrust<T>(services: T[], label: (s: T) => string, list = rates()): T[] {
  const out = [...services];
  for (let i = 1; i < out.length; i++) for (let j = i; j > 0; j--) {
    const a = proven(list, label(out[j - 1])), b = proven(list, label(out[j]));
    if (!a || !b || b.rate - a.rate < GAP) break;
    [out[j - 1], out[j]] = [out[j], out[j - 1]];
  }
  return out;
}
/** does worse than Forge's own match: only trusted where that one hesitates */
export function weakerThanLocal(by: string, list = rates()): boolean {
  const a = proven(list, by), l = proven(list, LOCAL);
  return !!a && !!l && l.rate - a.rate >= GAP;
}
/** did better than Forge's own match on the finished videos */
export function betterThanLocal(by: string, list = rates()): boolean {
  const a = proven(list, by), l = proven(list, LOCAL);
  return !!a && !!l && a.rate > l.rate;
}
export function trustText(list = rates()): string {
  if (!list.length) return 'Rien encore : à chaque vidéo exportée, Forge compte les cases que tu as gardées, IA par IA.';
  return list.map((r) => `${r.by === LOCAL ? 'IA locale de Forge' : r.by} : ${Math.round(r.rate * 100)} % de cases gardées (${r.n} en ${r.videos} vidéo${r.videos > 1 ? 's' : ''}${proven(list, r.by) ? '' : ', pas encore assez pour en tenir compte'})`).join(' · ');
}

import type { Project, Rect, Shot } from '../types';
import { overlap, panelOf } from './corrections';
import { layoutShots, videoDuration } from './timeline';

/**
 * THE EXAM — is Forge getting better at the one thing that counts, the picture on screen being the one the voice tells?
 * Two edits of the same voice are compared second by second; and each finished video says for how long the picture
 * Forge had chosen by itself was the one kept. Counted in seconds, not in shots: a wrong picture held for five seconds
 * is worse than one that passes. Nothing is sent, the last sixty videos stay in this browser.
 */
const inside = (a: Rect, b: Rect) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0; };
/** the same picture for the viewer: the same panel, framed closer or wider */
export const sameView = (pa: string | null | undefined, a: Rect, pb: string | null | undefined, b: Rect) => !!pa && pa === pb && (overlap(a, b) >= 0.5 || inside(a, b) >= 0.8);

const STEP = 0.1;
/** how long two edits show the same picture at the same second, and the longest passages where they don't */
export function compareEdits(a: Project, b: Project): { share: number; differs: { t: number; d: number }[] } {
  const end = Math.min(videoDuration(a), videoDuration(b)), ta = layoutShots(a), tb = layoutShots(b), at = (l: typeof ta, t: number): Shot | undefined => l.find((x) => t >= x.start && t < x.end)?.shot;
  let same = 0, n = 0; const differs: { t: number; d: number }[] = [];
  for (let t = STEP / 2; t < end; t += STEP) {
    const x = at(ta, t), y = at(tb, t); if (!x && !y) continue;
    n++;
    const ok = !!x && !!y && (x.pageId || y.pageId ? sameView(x.pageId, panelOf(x), y.pageId, panelOf(y)) : x.diagram?.kind === y.diagram?.kind);
    if (ok) { same++; continue; }
    const last = differs.at(-1); if (last && t - (last.t + last.d) < STEP * 1.5) last.d += STEP; else differs.push({ t: t - STEP / 2, d: STEP });
  }
  return { share: n ? same / n : 0, differs: differs.filter((x) => x.d >= 0.35).map((x) => ({ t: +x.t.toFixed(1), d: +x.d.toFixed(1) })) };
}

export interface Paper { p: string; name: string; at: string; /** seconds of pictures Forge chose, and those kept as they were */ all: number; kept: number; /** the sentences whose picture was changed, longest first */ missed: string[] }
/** the finished video marked: null when Forge chose too little of it to say anything */
export function paperOf(p: Project, at = new Date().toISOString()): Paper | null {
  let all = 0, kept = 0; const missed: { s: string; d: number }[] = [];
  for (const { shot: s, start, end } of layoutShots(p)) {
    const f = s.match?.first; if (!f || !s.pageId) continue;
    const d = end - start; all += d;
    if (sameView(f.pageId, f.rect, s.pageId, panelOf(s))) kept += d; else missed.push({ s: s.match!.sentence, d });
  }
  return all < 20 ? null : { p: p.id, name: p.name, at, all: +all.toFixed(1), kept: +kept.toFixed(1), missed: missed.sort((x, y) => y.d - x.d).slice(0, 6).map((x) => x.s.slice(0, 90)) };
}

const KEY = 'forge.exam', MAX = 60;
export const papers = (): Paper[] => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
/** at each export; the same project exported again replaces its mark */
export function notePaper(p: Project) { const x = paperOf(p); if (x) try { localStorage.setItem(KEY, JSON.stringify([...papers().filter((y) => y.p !== p.id), x].slice(-MAX))); } catch { /* storage blocked */ } }
export function forgetPapers() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }

const pc = (x: Paper) => Math.round((x.kept / x.all) * 100);
export function examText(list = papers()): string {
  if (!list.length) return 'Rien encore : à chaque vidéo exportée, Forge note pendant combien de temps sa case était la bonne.';
  const last = list.at(-1)!, before = list.slice(-6, -1), mean = before.length >= 2 ? before.reduce((a, x) => a + x.kept, 0) / before.reduce((a, x) => a + x.all, 0) * 100 : null, gap = mean === null ? 0 : pc(last) - mean;
  return `« ${last.name} » : la case choisie par Forge est restée ${pc(last)} % du temps${mean === null ? '' : `, ${Math.abs(gap) < 3 ? 'comme' : gap > 0 ? 'mieux que' : 'moins bien que'} les précédentes (${Math.round(mean)} %)`}.${last.missed.length ? ` Tu as changé l’image de : ${last.missed.slice(0, 3).map((s) => `« ${s.length > 60 ? `${s.slice(0, 58).trim()}…` : s} »`).join(', ')}.` : ''}`;
}

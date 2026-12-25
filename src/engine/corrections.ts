import type { Project, Rect, Shot } from '../types';

/**
 * WHAT THE USER CORRECTED IS NEVER TO BE CORRECTED AGAIN. The panel picked (or confirmed) by hand for a sentence is
 * kept in the project with that sentence; every later auto edit starts from it: the sentence is not asked to any AI
 * and the others are placed around it. Same text, or nearly (a new transcription changes a word or two).
 */
export interface Fix { said: string; pageId: string; rect: Rect }
const MAX = 400;

const wordsOf = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) ?? [];
export const plain = (t: string) => wordsOf(t).join(' ');
/** shared surface of two frames, 0..1 */
export function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h + b.w * b.h - w * h) : 0;
}
/** the panel a shot is about, whatever the staging did with its frame */
export const panelOf = (s: Shot): Rect => s.stage?.aim ?? s.rect;

/** the project with this choice remembered; only the first picture of a sentence speaks for it */
export function withFix(p: Project, shotId: string, pageId: string, rect: Rect): Project {
  const said = p.shots.find((s) => s.id === shotId)?.match?.sentence, key = said && plain(said);
  if (!key || p.shots.find((s) => s.match?.sentence === said)?.id !== shotId) return p;
  return { ...p, fixes: [...(p.fixes ?? []).filter((f) => plain(f.said) !== key), { said, pageId, rect: { ...rect } }].slice(-MAX) };
}

/** sentence index → panel index, for the sentences the user already settled */
export function settled(fixes: Fix[] | undefined, sentences: string[], panels: { pageId?: string | null; rect: Rect }[]): Map<number, number> {
  const out = new Map<number, number>();
  if (!fixes?.length) return out;
  const said = sentences.map((s) => new Set(wordsOf(s))), exact = sentences.map(plain);
  for (const f of fixes) {
    const key = plain(f.said), words = new Set(wordsOf(f.said));
    let at = exact.findIndex((s, i) => s === key && !out.has(i));
    if (at < 0 && words.size >= 5) {
      const near = said.map((s, i) => ({ i, v: out.has(i) ? 0 : [...words].filter((w) => s.has(w)).length / new Set([...words, ...s]).size })).sort((a, b) => b.v - a.v);
      // clearly this sentence, and only this one
      if (near[0]?.v >= 0.75 && near[0].v - (near[1]?.v ?? 0) > 0.2) at = near[0].i;
    }
    if (at < 0) continue;
    const best = panels.map((s, j) => ({ j, v: s.pageId === f.pageId ? overlap(s.rect, f.rect) : 0 })).sort((a, b) => b.v - a.v)[0];
    if (best && best.v >= 0.5) out.set(at, best.j);
  }
  return out;
}

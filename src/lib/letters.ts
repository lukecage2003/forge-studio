/**
 * Where each page of the edit has lettering (balloons, captions, sound effects), found once by the detector
 * that already runs on this computer and kept with the page: the subtitles stay off it (engine/capPlace).
 */
import type { Page, Project, Rect } from '../types';

export const lettersFrom = (d: { bubbles: (Rect & { s: number })[]; texts?: (Rect & { s: number })[] }): Rect[] =>
  [...d.bubbles.filter((b) => b.s >= 0.35), ...(d.texts ?? [])].map(({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }));

/** the same page with its lettering, and what of it is drawn outside the balloons */
export const lettered = (g: Page, d: Parameters<typeof lettersFrom>[0]): Page => { const l = lettersFrom(d), n = d.texts?.length ?? 0; return { ...g, letters: l, noises: n ? l.slice(-n) : [] }; };

/** the pages shown in the edit whose lettering is not known yet, read now; the same project when nothing is missing */
export async function withLetters(p: Project, step?: (i: number, n: number) => void): Promise<Project> {
  const used = new Set(p.shots.map((s) => s.pageId)), todo = p.pages.filter((g) => used.has(g.id) && !g.letters);
  if (!todo.length) return p;
  const { ensureMedia, getImage } = await import('../engine/media'), { detectWithAI } = await import('../engine/panelAI');
  const got = new Map<string, Page>();
  for (const [i, g] of todo.entries()) {
    step?.(i, todo.length);
    await ensureMedia(g.mediaId, 'image').catch(() => undefined);
    const a = getImage(g.mediaId), d = a && (await detectWithAI(g.mediaId, a.img, a.width, a.height).catch(() => null));
    if (d) got.set(g.id, lettered(g, d));
  }
  return got.size ? { ...p, pages: p.pages.map((g) => got.get(g.id) ?? g) } : p;
}

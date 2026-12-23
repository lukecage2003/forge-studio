/**
 * READING TIME of a panel: how long a viewer needs for the words drawn in it, compared with the time it
 * stays on screen. The words come from the local text reader; nothing is invented when a page was not read.
 */
import type { Project, Rect, Shot } from '../types';
import { filmedPanel } from './filmed';
import { cachedLines } from './paddleOcr';
import { layoutShots } from './timeline';
import { narrationWords } from './narration';

/** words a second read on a moving picture, and the time to find the first balloon */
const PACE = 3.2, START = 0.6;
export const secondsToRead = (words: number) => (words ? START + words / PACE : 0);
export function wordsIn(lines: { text: string; x: number; y: number; w: number; h: number }[], r: Rect): number {
  return lines.filter((l) => { const x = l.x + l.w / 2, y = l.y + l.h / 2; return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; }).reduce((n, l) => n + (l.text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0), 0);
}
export interface ReadTime { words: number; need: number; shown: number }
/** null when the page's text was not read */
export function readTime(p: Project, s: Shot): ReadTime | null {
  const pg = s.pageId ? p.pages.find((x) => x.id === s.pageId) : null, lines = pg && cachedLines(pg.mediaId);
  if (!lines) return null;
  const words = wordsIn(lines, filmedPanel(s));
  return { words, need: secondsToRead(words), shown: s.duration };
}
/** panels whose balloons go by too fast while nobody speaks: with a voice over them, the viewer listens instead of reading */
export function tooFastToRead(p: Project): { id: string; start: number; need: number }[] {
  const said = narrationWords(p);
  return layoutShots(p).flatMap((t) => {
    const r = readTime(p, t.shot), end = t.start + t.shot.duration;
    return r && r.words >= 4 && r.need > r.shown * 1.25 && !said.some((w) => w.e > t.start && w.s < end) ? [{ id: t.shot.id, start: t.start, need: r.need }] : [];
  });
}

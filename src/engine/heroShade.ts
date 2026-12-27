/**
 * ONE SHADE PER CHARACTER — the name of a character is written in the same shade of the channel's colour every time it
 * is said, a different one for each of the most named: whoever watches follows who is who without reading twice. Always
 * light enough to be read on its dark edge. Pure.
 */
import type { Project } from '../types';
import { heroesSaid, type Heard } from './heroes';
import { isPlace } from './scriptIntel';
import { fromHsl, hsl } from './shades';

/** turns of the colour, for the most named character first: itself, towards the next colour, towards the one before… */
const TURNS = [0, -30, 22, -14], LIGHT = [0, 0.68, 0.77, 0.86];
/** named once, a character is a passer-by: the channel's colour is enough */
const OFTEN = 2;
export function shadeOfRank(accent: string, k: number): string {
  const [h, s, l] = hsl(accent); if (!k) return accent;
  return fromHsl(h + TURNS[k % TURNS.length], s, Math.max(LIGHT[k % LIGHT.length], Math.min(l, 0.86)));
}
/** the most named characters and their shade, in order */
export function heroShades(heard: Heard[], accent: string): Map<string, string> {
  const n = new Map<string, number>(); for (const h of heard) n.set(h.name, (n.get(h.name) ?? 0) + 1);
  const top = [...n].filter(([, c]) => c >= OFTEN).sort((a, b) => b[1] - a[1]).slice(0, TURNS.length);
  // a single character has nobody to be told from
  return top.length < 2 ? new Map() : new Map(top.map(([name], k) => [name, shadeOfRank(accent, k)]));
}
/** « sur Terre », « dans Gotham »: where it happens, not who */
const WHERE = /^(au|aux|en|sur|dans|vers|in|on|at|to)$/i;
export function peopleOnly(heard: Heard[], words: { w: string }[]): Heard[] {
  const at = new Map<string, number>(); for (const h of heard) if (WHERE.test(words[h.i - 1]?.w ?? '')) at.set(h.name, (at.get(h.name) ?? 0) + 1);
  return heard.filter((h) => !isPlace(h.name) && (at.get(h.name) ?? 0) * 4 < heard.filter((x) => x.name === h.name).length);
}
const memo = new WeakMap<Project['subtitles'], { accent: string; heard: Heard[]; by: Map<string, string> }>();
/** the shade of the character named between two instants of the video, else null */
export function shadeAtName(p: Project, from: number, to: number): string | null {
  let m = memo.get(p.subtitles);
  if (!m || m.accent !== p.accent) { const words = p.subtitles.flatMap((s) => s.words), heard = peopleOnly(heroesSaid(p, words), words); memo.set(p.subtitles, m = { accent: p.accent, heard, by: heroShades(heard, p.accent) }); }
  if (!m.by.size) return null;
  const h = m.heard.find((x) => x.e > from + 0.01 && x.s < to - 0.01);
  return h ? m.by.get(h.name) ?? null : null;
}
